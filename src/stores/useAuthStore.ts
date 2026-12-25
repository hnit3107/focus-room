import { create } from 'zustand';
import type { User } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { useThemeStore } from './useThemeStore';
import { useAudioStore } from './useAudioStore';
import { usePomodoroStore } from './usePomodoroStore';
import { useNotesStore } from './useNotesStore';
import { useHistoryStore } from './useHistoryStore';
import {
  applyCloudSnapshot,
  collectCloudSnapshot,
  resetLocalStoresForSignOut,
} from '../utils/syncSnapshot';

export type SyncStatus = 'idle' | 'syncing' | 'synced' | 'offline' | 'error';

interface SyncMeta {
  userId: string;
  pendingUpload: boolean;
  localUpdatedAt: number;
  lastCloudUpdatedAt: number | null;
}

const SYNC_META_KEY = 'focus-room-sync-meta-v1';

const OFFLINE_PENDING_MSG =
  'Đang ngoại tuyến • Đã lưu trên máy, sẽ tự đồng bộ khi có mạng.';
const OFFLINE_READONLY_MSG =
  'Đang ngoại tuyến • Đang dùng bản lưu trên máy.';
const SYNC_ERROR_MSG =
  'Đồng bộ thất bại • Đã lưu trên máy, sẽ tự thử lại khi có mạng.';

function isOnline(): boolean {
  if (typeof navigator === 'undefined') return true;
  return navigator.onLine !== false;
}

function readSyncMeta(): SyncMeta | null {
  try {
    const raw = window.localStorage.getItem(SYNC_META_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SyncMeta>;
    if (
      typeof parsed.userId === 'string' &&
      typeof parsed.pendingUpload === 'boolean' &&
      typeof parsed.localUpdatedAt === 'number'
    ) {
      return {
        userId: parsed.userId,
        pendingUpload: parsed.pendingUpload,
        localUpdatedAt: parsed.localUpdatedAt,
        lastCloudUpdatedAt:
          typeof parsed.lastCloudUpdatedAt === 'number'
            ? parsed.lastCloudUpdatedAt
            : null,
      };
    }
    return null;
  } catch {
    return null;
  }
}

function writeSyncMeta(meta: SyncMeta): void {
  try {
    window.localStorage.setItem(SYNC_META_KEY, JSON.stringify(meta));
  } catch {
    // Ignore storage quota or privacy-mode errors
  }
}

function clearSyncMeta(): void {
  try {
    window.localStorage.removeItem(SYNC_META_KEY);
  } catch {
    // Ignore storage errors
  }
}

interface AuthResult {
  ok: boolean;
  error?: string;
  needsEmailConfirmation?: boolean;
}

interface AuthStoreState {
  user: User | null;
  initialized: boolean;
  syncStatus: SyncStatus;
  hasPendingOfflineChanges: boolean;
  lastSyncedAt: number | null;
  syncError: string | null;
  modalOpen: boolean;

  setModalOpen: (open: boolean) => void;
  initAuth: () => () => void;
  signIn: (email: string, password: string) => Promise<AuthResult>;
  signUp: (email: string, password: string) => Promise<AuthResult>;
  signOut: () => Promise<void>;
  pullFromCloud: (userId: string) => Promise<void>;
  pushToCloud: () => Promise<boolean>;
  scheduleSync: () => void;
}

let isApplyingCloud = false;
let syncTimer: number | null = null;
let lastSyncedSerialized: string | null = null;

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

  setModalOpen: (open) => set({ modalOpen: open }),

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

      const meta = readSyncMeta();
      const pending =
        get().hasPendingOfflineChanges ||
        Boolean(meta && meta.userId === currentUser.id && meta.pendingUpload);

      if (pending) {
        void get().pushToCloud();
      } else if (get().syncStatus === 'offline' || get().syncStatus === 'error') {
        void get().pullFromCloud(currentUser.id);
      }
    };

    const handleOnline = () => {
      flushOrRecover();
    };

    const handleOffline = () => {
      if (cancelled) return;
      const currentUser = get().user;
      if (!currentUser) return;
      if (syncTimer !== null) {
        window.clearTimeout(syncTimer);
        syncTimer = null;
      }
      const meta = readSyncMeta();
      const pending =
        get().hasPendingOfflineChanges ||
        Boolean(meta && meta.userId === currentUser.id && meta.pendingUpload);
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

    void supabase.auth.getSession().then(({ data }) => {
      if (cancelled) return;
      const sessionUser = data.session?.user ?? null;
      const meta = readSyncMeta();
      const hasPending = Boolean(
        sessionUser && meta && meta.userId === sessionUser.id && meta.pendingUpload,
      );
      set({
        user: sessionUser,
        initialized: true,
        hasPendingOfflineChanges: hasPending,
        lastSyncedAt:
          sessionUser && meta && meta.userId === sessionUser.id
            ? meta.lastCloudUpdatedAt
            : null,
      });
      if (sessionUser) {
        void get().pullFromCloud(sessionUser.id);
      }
    });

    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (cancelled) return;
      const nextUser = session?.user ?? null;
      const prevUserId = get().user?.id;
      set({ user: nextUser, initialized: true });

      if (event === 'SIGNED_OUT' || !nextUser) {
        lastSyncedSerialized = null;
        if (syncTimer !== null) {
          window.clearTimeout(syncTimer);
          syncTimer = null;
        }
        set({
          syncStatus: 'idle',
          hasPendingOfflineChanges: false,
          syncError: null,
          lastSyncedAt: null,
        });
        return;
      }

      if (event === 'SIGNED_IN' && nextUser.id !== prevUserId) {
        // Defer cloud pull out of the auth callback lock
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
    await get().pullFromCloud(data.user.id);
    return { ok: true };
  },

  signUp: async (email, password) => {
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
    await get().pullFromCloud(signInData.user.id);
    return { ok: true };
  },

  signOut: async () => {
    if (syncTimer !== null) {
      window.clearTimeout(syncTimer);
      syncTimer = null;
    }

    // Flush latest changes only when online before leaving the account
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

    clearSyncMeta();

    isApplyingCloud = true;
    try {
      resetLocalStoresForSignOut();
    } finally {
      isApplyingCloud = false;
    }

    lastSyncedSerialized = null;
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

    const meta = readSyncMeta();
    const hasLocalPending = Boolean(meta && meta.userId === userId && meta.pendingUpload);

    if (!isOnline()) {
      set({
        syncStatus: 'offline',
        hasPendingOfflineChanges: hasLocalPending,
        syncError: hasLocalPending ? OFFLINE_PENDING_MSG : OFFLINE_READONLY_MSG,
      });
      return;
    }

    set({ syncStatus: 'syncing', syncError: null });

    let data: { data: unknown; updated_at: string | null } | null = null;
    let error: unknown = null;

    try {
      const res = await supabase
        .from('user_focus_data')
        .select('data, updated_at')
        .eq('user_id', userId)
        .maybeSingle();
      data = res.data;
      error = res.error;
    } catch (err) {
      error = err;
    }

    if (error) {
      const online = isOnline();
      set({
        syncStatus: online ? 'error' : 'offline',
        hasPendingOfflineChanges: hasLocalPending,
        syncError: online
          ? 'Không tải được dữ liệu cloud. Vẫn giữ bản cục bộ.'
          : hasLocalPending
            ? OFFLINE_PENDING_MSG
            : OFFLINE_READONLY_MSG,
      });
      return;
    }

    if (data && data.data && typeof data.data === 'object' && Object.keys(data.data).length > 0) {
      const cloudTs = data.updated_at ? new Date(data.updated_at).getTime() : 0;

      // Offline-first protection: never let an older cloud snapshot overwrite newer local offline progress
      if (
        hasLocalPending &&
        meta &&
        (meta.localUpdatedAt >= cloudTs || cloudTs <= (meta.lastCloudUpdatedAt ?? 0))
      ) {
        await get().pushToCloud();
        return;
      }

      isApplyingCloud = true;
      try {
        applyCloudSnapshot(data.data);
      } finally {
        isApplyingCloud = false;
      }

      const resolvedTs = cloudTs || Date.now();
      lastSyncedSerialized = JSON.stringify(collectCloudSnapshot());
      writeSyncMeta({
        userId,
        pendingUpload: false,
        localUpdatedAt: resolvedTs,
        lastCloudUpdatedAt: resolvedTs,
      });
      set({
        syncStatus: 'synced',
        hasPendingOfflineChanges: false,
        lastSyncedAt: resolvedTs,
        syncError: null,
      });
    } else {
      // Brand-new account: seed cloud row with current local progress
      await get().pushToCloud();
    }
  },

  pushToCloud: async () => {
    const user = get().user;
    if (!supabase || !user) return false;

    const prevMeta = readSyncMeta();
    const lastCloudUpdatedAt =
      prevMeta && prevMeta.userId === user.id ? prevMeta.lastCloudUpdatedAt : null;

    if (!isOnline()) {
      writeSyncMeta({
        userId: user.id,
        pendingUpload: true,
        localUpdatedAt: Date.now(),
        lastCloudUpdatedAt,
      });
      set({
        syncStatus: 'offline',
        hasPendingOfflineChanges: true,
        syncError: OFFLINE_PENDING_MSG,
      });
      return false;
    }

    const snapshot = collectCloudSnapshot();
    const serialized = JSON.stringify(snapshot);
    set({ syncStatus: 'syncing', syncError: null });

    let data: { updated_at: string | null } | null = null;
    let error: unknown = null;

    try {
      const res = await supabase
        .from('user_focus_data')
        .upsert(
          {
            user_id: user.id,
            data: snapshot,
          },
          { onConflict: 'user_id' },
        )
        .select('updated_at')
        .single();
      data = res.data;
      error = res.error;
    } catch (err) {
      error = err;
    }

    if (error) {
      const online = isOnline();
      writeSyncMeta({
        userId: user.id,
        pendingUpload: true,
        localUpdatedAt: Date.now(),
        lastCloudUpdatedAt,
      });
      set({
        syncStatus: online ? 'error' : 'offline',
        hasPendingOfflineChanges: true,
        syncError: online ? SYNC_ERROR_MSG : OFFLINE_PENDING_MSG,
      });
      return false;
    }

    const cloudTs = data?.updated_at ? new Date(data.updated_at).getTime() : Date.now();
    lastSyncedSerialized = serialized;
    writeSyncMeta({
      userId: user.id,
      pendingUpload: false,
      localUpdatedAt: cloudTs,
      lastCloudUpdatedAt: cloudTs,
    });
    set({
      syncStatus: 'synced',
      hasPendingOfflineChanges: false,
      lastSyncedAt: cloudTs,
      syncError: null,
    });
    return true;
  },

  scheduleSync: () => {
    if (isApplyingCloud) return;
    const user = get().user;
    if (!supabase || !user) return;

    const currentSerialized = JSON.stringify(collectCloudSnapshot());
    if (currentSerialized === lastSyncedSerialized) return;

    const prevMeta = readSyncMeta();
    writeSyncMeta({
      userId: user.id,
      pendingUpload: true,
      localUpdatedAt: Date.now(),
      lastCloudUpdatedAt:
        prevMeta && prevMeta.userId === user.id ? prevMeta.lastCloudUpdatedAt : null,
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
    }, 1200);
  },
}));

/**
 * Subscribes all 5 persisted stores to debounced cloud sync.
 * Ignores runtime-only changes (250ms Pomodoro ticks, live VU meter) because
 * `scheduleSync()` compares only the serialized persisted snapshot!
 */
export function subscribeStoresForCloudSync(): () => void {
  const notify = () => {
    useAuthStore.getState().scheduleSync();
  };

  const unsubs = [
    useThemeStore.subscribe(notify),
    useAudioStore.subscribe(notify),
    usePomodoroStore.subscribe(notify),
    useNotesStore.subscribe(notify),
    useHistoryStore.subscribe(notify),
  ];

  return () => {
    unsubs.forEach((u) => u());
  };
}
