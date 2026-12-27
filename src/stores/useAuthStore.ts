import { create } from 'zustand';
import type { User } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { useThemeStore } from './useThemeStore';
import { onAudioPrefsDirty } from './useAudioStore';
import { usePomodoroStore } from './usePomodoroStore';
import { onNotesDirty } from './useNotesStore';
import { onHistoryDirty } from './useHistoryStore';
import { useStudyRoomStore } from './useStudyRoomStore';
import { resetLocalStoresForSignOut } from '../utils/syncSnapshot';
import {
  clearDirtyQueue,
  hasPendingDirty,
  performPerRecordSync,
  pushDirtyRecordsOnly,
  readDirtyQueue,
  writeDirtyQueue,
} from '../utils/recordSync';

export type SyncStatus = 'idle' | 'syncing' | 'synced' | 'offline' | 'error';

const OFFLINE_PENDING_MSG =
  'Đang ngoại tuyến • Đã lưu trên máy, sẽ tự đồng bộ từng bản ghi khi có mạng.';
const OFFLINE_READONLY_MSG = 'Đang ngoại tuyến • Đang dùng bản lưu trên máy.';
const SYNC_ERROR_MSG =
  'Đồng bộ thất bại • Thay đổi vẫn lưu trên máy, sẽ tự thử lại khi có mạng.';

function isOnline(): boolean {
  if (typeof navigator === 'undefined') return true;
  return navigator.onLine !== false;
}

interface AuthResult {
  ok: boolean;
  error?: string;
  needsEmailConfirmation?: boolean;
}

function extractDisplayName(user: User | null): string {
  const raw = user?.user_metadata?.display_name;
  return typeof raw === 'string' ? raw.trim().slice(0, 24) : '';
}

function getPasswordResetRedirectUrl(): string {
  if (typeof window === 'undefined') {
    return 'https://phong-hoc-nho-3107.vercel.app/';
  }
  if (window.location.protocol === 'app:') {
    return 'https://phong-hoc-nho-3107.vercel.app/';
  }
  return `${window.location.origin}${window.location.pathname}`;
}

interface AuthStoreState {
  user: User | null;
  initialized: boolean;
  syncStatus: SyncStatus;
  hasPendingOfflineChanges: boolean;
  lastSyncedAt: number | null;
  syncError: string | null;
  modalOpen: boolean;
  passwordRecoveryOpen: boolean;

  setModalOpen: (open: boolean) => void;
  setPasswordRecoveryOpen: (open: boolean) => void;
  initAuth: () => () => void;
  signIn: (email: string, password: string) => Promise<AuthResult>;
  signUp: (email: string, password: string, displayName?: string) => Promise<AuthResult>;
  signOut: () => Promise<void>;
  requestPasswordReset: (email: string) => Promise<AuthResult>;
  updatePassword: (newPassword: string) => Promise<AuthResult>;
  updateDisplayName: (rawName: string) => Promise<AuthResult>;
  pullFromCloud: (userId: string) => Promise<void>;
  pushToCloud: () => Promise<boolean>;
  markDirty: (patch: {
    prefs?: boolean;
    noteIds?: string[];
    dateKeys?: string[];
  }) => void;
}

let isApplyingCloud = false;
let syncTimer: number | null = null;

function mapAuthErrorVi(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes('invalid login credentials')) {
    return 'Email hoặc mật khẩu chưa đúng.';
  }
  if (lower.includes('email not confirmed')) {
    return 'Email chưa được xác nhận. Hãy kiểm tra hộp thư của bạn.';
  }
  if (lower.includes('user already registered') || lower.includes('already been registered')) {
    return 'Email này đã được đăng ký. Hãy chuyển sang tab Đăng nhập.';
  }
  if (lower.includes('password should be at least')) {
    return 'Mật khẩu cần tối thiểu 6 ký tự.';
  }
  if (
    lower.includes('invalid email') ||
    lower.includes('unable to validate email') ||
    lower.includes('is invalid')
  ) {
    return 'Địa chỉ email không hợp lệ.';
  }
  if (lower.includes('for security purposes') || lower.includes('email rate limit')) {
    return 'Bạn vừa yêu cầu gửi email. Vui lòng đợi khoảng 1 phút rồi thử lại.';
  }
  if (lower.includes('different from the old password') || lower.includes('same_password')) {
    return 'Mật khẩu mới phải khác mật khẩu hiện tại.';
  }
  if (lower.includes('auth session missing') || lower.includes('expired')) {
    return 'Link đặt lại mật khẩu đã hết hạn. Vui lòng yêu cầu gửi lại email mới.';
  }
  if (lower.includes('rate limit') || lower.includes('too many requests')) {
    return 'Bạn thao tác hơi nhanh. Vui lòng thử lại sau ít phút.';
  }
  if (lower.includes('network') || lower.includes('fetch')) {
    return 'Không thể kết nối máy chủ. Vui lòng kiểm tra mạng.';
  }
  return message;
}

export const useAuthStore = create<AuthStoreState>()((set, get) => ({
  user: null,
  initialized: false,
  syncStatus: 'idle',
  hasPendingOfflineChanges: false,
  lastSyncedAt: null,
  syncError: null,
  modalOpen: false,
  passwordRecoveryOpen: false,

  setModalOpen: (open) => set({ modalOpen: open }),
  setPasswordRecoveryOpen: (open) => set({ passwordRecoveryOpen: open }),

  initAuth: () => {
    if (!isSupabaseConfigured || !supabase) {
      set({ initialized: true });
      return () => {};
    }

    let cancelled = false;

    const flushOrRecover = () => {
      if (cancelled) return;
      const currentUser = get().user;
      if (!currentUser || !isOnline()) return;
      if (get().syncStatus === 'syncing') return;

      const pending = hasPendingDirty(readDirtyQueue(), currentUser.id);
      if (pending) {
        void get().pushToCloud();
      } else if (get().syncStatus === 'offline' || get().syncStatus === 'error') {
        void get().pullFromCloud(currentUser.id);
      }
    };

    const handleOnline = () => flushOrRecover();

    const handleOffline = () => {
      if (cancelled) return;
      const currentUser = get().user;
      if (!currentUser) return;
      if (syncTimer !== null) {
        window.clearTimeout(syncTimer);
        syncTimer = null;
      }
      const pending = hasPendingDirty(readDirtyQueue(), currentUser.id);
      set({
        syncStatus: 'offline',
        hasPendingOfflineChanges: pending,
        syncError: pending ? OFFLINE_PENDING_MSG : OFFLINE_READONLY_MSG,
      });
    };

    const handleResume = () => {
      if (document.visibilityState === 'visible') {
        flushOrRecover();
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('focus', handleResume);
    document.addEventListener('visibilitychange', handleResume);

    const hasRecoveryHash =
      typeof window !== 'undefined' && window.location.hash.includes('type=recovery');
    if (hasRecoveryHash) {
      set({ passwordRecoveryOpen: true, modalOpen: true });
    }

    void supabase.auth.getSession().then(({ data }) => {
      if (cancelled) return;
      const sessionUser = data.session?.user ?? null;
      const hasPending = sessionUser ? hasPendingDirty(readDirtyQueue(), sessionUser.id) : false;
      set({
        user: sessionUser,
        initialized: true,
        hasPendingOfflineChanges: hasPending,
      });
      const metaName = extractDisplayName(sessionUser);
      if (metaName) {
        useStudyRoomStore.getState().setDisplayName(metaName);
      }
      if (sessionUser) {
        void get().pullFromCloud(sessionUser.id);
      }
    });

    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (cancelled) return;
      const nextUser = session?.user ?? null;
      const prevUserId = get().user?.id;
      set({ user: nextUser, initialized: true });

      if (event === 'PASSWORD_RECOVERY') {
        set({ passwordRecoveryOpen: true, modalOpen: true });
        return;
      }

      if (event === 'SIGNED_OUT' || !nextUser) {
        if (syncTimer !== null) {
          window.clearTimeout(syncTimer);
          syncTimer = null;
        }
        set({
          syncStatus: 'idle',
          hasPendingOfflineChanges: false,
          syncError: null,
          lastSyncedAt: null,
          passwordRecoveryOpen: false,
        });
        return;
      }

      const metaName = extractDisplayName(nextUser);
      if (metaName && (event === 'SIGNED_IN' || event === 'USER_UPDATED')) {
        useStudyRoomStore.getState().setDisplayName(metaName);
      }

      if (event === 'SIGNED_IN' && nextUser.id !== prevUserId) {
        window.setTimeout(() => {
          if (!cancelled && get().user?.id === nextUser.id) {
            void get().pullFromCloud(nextUser.id);
          }
        }, 0);
      }
    });

    return () => {
      cancelled = true;
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('focus', handleResume);
      document.removeEventListener('visibilitychange', handleResume);
      listener.subscription.unsubscribe();
      if (syncTimer !== null) {
        window.clearTimeout(syncTimer);
        syncTimer = null;
      }
    };
  },

  signIn: async (email, password) => {
    if (!supabase) {
      return { ok: false, error: 'Chưa cấu hình kết nối Supabase.' };
    }
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error || !data.user) {
      return { ok: false, error: mapAuthErrorVi(error?.message ?? 'Đăng nhập thất bại.') };
    }
    set({ user: data.user, syncError: null });
    const metaName = extractDisplayName(data.user);
    if (metaName) {
      useStudyRoomStore.getState().setDisplayName(metaName);
    }
    await get().pullFromCloud(data.user.id);
    return { ok: true };
  },

  signUp: async (email, password, displayName) => {
    if (!supabase) {
      return { ok: false, error: 'Chưa cấu hình kết nối Supabase.' };
    }
    const cleanEmail = email.trim().toLowerCase();

    const { data: fnData, error: fnError } = await supabase.functions.invoke<{
      ok?: boolean;
      error?: string;
    }>('instant-signup', {
      body: { email: cleanEmail, password },
    });

    if (fnError) {
      return { ok: false, error: mapAuthErrorVi(fnError.message) };
    }

    if (!fnData?.ok) {
      return { ok: false, error: fnData?.error ?? 'Đăng ký thất bại.' };
    }

    const { data: signInData, error: signInError } = await supabase.auth.signInWithPassword({
      email: cleanEmail,
      password,
    });

    if (signInError || !signInData.user) {
      return {
        ok: false,
        error: mapAuthErrorVi(signInError?.message ?? 'Tạo xong tài khoản nhưng đăng nhập lỗi.'),
      };
    }

    set({ user: signInData.user, syncError: null });
    if (displayName && displayName.trim()) {
      await get().updateDisplayName(displayName);
    }
    await get().pullFromCloud(signInData.user.id);
    return { ok: true };
  },

  requestPasswordReset: async (email) => {
    if (!supabase) {
      return { ok: false, error: 'Chưa cấu hình kết nối Supabase.' };
    }
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) {
      return { ok: false, error: 'Vui lòng nhập email đã đăng ký.' };
    }
    const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
      redirectTo: getPasswordResetRedirectUrl(),
    });
    if (error) {
      return { ok: false, error: mapAuthErrorVi(error.message) };
    }
    return { ok: true };
  },

  updatePassword: async (newPassword) => {
    if (!supabase) {
      return { ok: false, error: 'Chưa cấu hình kết nối Supabase.' };
    }
    if (!newPassword || newPassword.length < 6) {
      return { ok: false, error: 'Mật khẩu mới cần tối thiểu 6 ký tự.' };
    }
    const { data, error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) {
      return { ok: false, error: mapAuthErrorVi(error.message) };
    }
    set({
      user: data.user ?? get().user,
      passwordRecoveryOpen: false,
    });
    if (
      typeof window !== 'undefined' &&
      (window.location.hash.includes('type=recovery') ||
        window.location.hash.includes('access_token='))
    ) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
    return { ok: true };
  },

  updateDisplayName: async (rawName) => {
    const cleanName = rawName.trim().slice(0, 24);
    if (!cleanName) {
      return { ok: false, error: 'Vui lòng nhập tên hiển thị.' };
    }

    // Immediately update localStorage + live Study Room Presence/Broadcast (0ms)
    useStudyRoomStore.getState().setDisplayName(cleanName);

    const currentUser = get().user;
    if (!supabase || !currentUser || !isOnline()) {
      return { ok: true };
    }

    const { data, error } = await supabase.auth.updateUser({
      data: { display_name: cleanName },
    });
    if (error) {
      return { ok: false, error: mapAuthErrorVi(error.message) };
    }
    if (data.user) {
      set({ user: data.user });
    }
    return { ok: true };
  },

  signOut: async () => {
    if (syncTimer !== null) {
      window.clearTimeout(syncTimer);
      syncTimer = null;
    }

    if (get().user && isOnline()) {
      await get().pushToCloud();
    }

    if (supabase) {
      try {
        await supabase.auth.signOut();
      } catch {
        // Ignore network errors during offline sign-out
      }
    }

    clearDirtyQueue();

    isApplyingCloud = true;
    try {
      resetLocalStoresForSignOut();
    } finally {
      isApplyingCloud = false;
    }

    set({
      user: null,
      syncStatus: 'idle',
      hasPendingOfflineChanges: false,
      lastSyncedAt: null,
      syncError: null,
      modalOpen: false,
    });
  },

  pullFromCloud: async (userId) => {
    if (!supabase) return;

    const pending = hasPendingDirty(readDirtyQueue(), userId);
    if (!isOnline()) {
      set({
        syncStatus: 'offline',
        hasPendingOfflineChanges: pending,
        syncError: pending ? OFFLINE_PENDING_MSG : OFFLINE_READONLY_MSG,
      });
      return;
    }

    set({ syncStatus: 'syncing', syncError: null });
    isApplyingCloud = true;
    try {
      const { syncedAt } = await performPerRecordSync(userId);
      set({
        syncStatus: 'synced',
        hasPendingOfflineChanges: false,
        lastSyncedAt: syncedAt,
        syncError: null,
      });
    } catch {
      const online = isOnline();
      set({
        syncStatus: online ? 'error' : 'offline',
        hasPendingOfflineChanges: hasPendingDirty(readDirtyQueue(), userId),
        syncError: online ? SYNC_ERROR_MSG : pending ? OFFLINE_PENDING_MSG : OFFLINE_READONLY_MSG,
      });
    } finally {
      isApplyingCloud = false;
    }
  },

  pushToCloud: async () => {
    const user = get().user;
    if (!supabase || !user) return false;

    if (!isOnline()) {
      set({
        syncStatus: 'offline',
        hasPendingOfflineChanges: hasPendingDirty(readDirtyQueue(), user.id),
        syncError: OFFLINE_PENDING_MSG,
      });
      return false;
    }

    set({ syncStatus: 'syncing', syncError: null });
    isApplyingCloud = true;
    try {
      const pending = hasPendingDirty(readDirtyQueue(), user.id);
      const { syncedAt } = pending
        ? await pushDirtyRecordsOnly(user.id)
        : await performPerRecordSync(user.id, { forceFullMerge: true });
      set({
        syncStatus: 'synced',
        hasPendingOfflineChanges: false,
        lastSyncedAt: syncedAt,
        syncError: null,
      });
      return true;
    } catch {
      const online = isOnline();
      set({
        syncStatus: online ? 'error' : 'offline',
        hasPendingOfflineChanges: true,
        syncError: online ? SYNC_ERROR_MSG : OFFLINE_PENDING_MSG,
      });
      return false;
    } finally {
      isApplyingCloud = false;
    }
  },

  markDirty: (patch) => {
    if (isApplyingCloud) return;
    const user = get().user;
    if (!supabase || !user) return;

    const prev = readDirtyQueue();
    const base =
      prev && prev.userId === user.id
        ? prev
        : { userId: user.id, prefsDirty: false, dirtyNoteIds: [], dirtyRecordKeys: [] };

    const noteSet = new Set(base.dirtyNoteIds);
    (patch.noteIds ?? []).forEach((id) => noteSet.add(id));

    const recordSet = new Set(base.dirtyRecordKeys);
    (patch.dateKeys ?? []).forEach((k) => recordSet.add(k));

    writeDirtyQueue({
      userId: user.id,
      prefsDirty: base.prefsDirty || Boolean(patch.prefs),
      dirtyNoteIds: Array.from(noteSet),
      dirtyRecordKeys: Array.from(recordSet),
    });

    if (!isOnline()) {
      if (syncTimer !== null) {
        window.clearTimeout(syncTimer);
        syncTimer = null;
      }
      set({
        syncStatus: 'offline',
        hasPendingOfflineChanges: true,
        syncError: OFFLINE_PENDING_MSG,
      });
      return;
    }

    if (syncTimer !== null) {
      window.clearTimeout(syncTimer);
    }

    set({ syncStatus: 'syncing', hasPendingOfflineChanges: true });
    syncTimer = window.setTimeout(() => {
      syncTimer = null;
      void get().pushToCloud();
    }, 1000);
  },
}));

/**
 * Granular subscriptions for cloud sync — tracks ONLY real persisted records
 * and config updates. ZERO JSON serialization and NEVER subscribes to
 * `usePomodoroRuntimeStore` (250ms timer ticks never trigger sync work!).
 */
export function subscribeStoresForCloudSync(): () => void {
  const unsubTheme = useThemeStore.subscribe((state, prev) => {
    if (state.theme !== prev.theme && state.updatedAt !== prev.updatedAt) {
      useAuthStore.getState().markDirty({ prefs: true });
    }
  });

  const unsubPomo = usePomodoroStore.subscribe((state, prev) => {
    if (state.updatedAt !== prev.updatedAt) {
      useAuthStore.getState().markDirty({ prefs: true });
    }
  });

  const unsubAudio = onAudioPrefsDirty(() => {
    useAuthStore.getState().markDirty({ prefs: true });
  });

  const unsubNotes = onNotesDirty((event) => {
    useAuthStore.getState().markDirty({
      noteIds: event.noteIds,
      prefs: event.scratchpad,
    });
  });

  const unsubHistory = onHistoryDirty((event) => {
    useAuthStore.getState().markDirty({
      dateKeys: event.dateKeys,
      prefs: event.prefs,
    });
  });

  return () => {
    unsubTheme();
    unsubPomo();
    unsubAudio();
    unsubNotes();
    unsubHistory();
  };
}
