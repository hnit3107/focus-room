import { create } from 'zustand';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { usePomodoroRuntimeStore } from './usePomodoroRuntimeStore';
import { usePomodoroStore } from './usePomodoroStore';
import { useNotesStore } from './useNotesStore';
import type { PomodoroMode, PomodoroStatus } from '../types';

export interface RoomMemberPresence {
  clientId: string;
  name: string;
  mode: PomodoroMode;
  status: PomodoroStatus;
  endTime: number | null;
  remainingMs: number;
  pinnedTask: string | null;
  joinedAt: number;
}

export interface RoomCheerEvent {
  id: string;
  from: string;
  text: string;
  at: number;
}

export type RoomConnectionStatus = 'idle' | 'connecting' | 'connected' | 'error';

const DISPLAY_NAME_KEY = 'focus-room:display-name';
const CLIENT_ID_KEY = 'focus-room:client-id';

function getOrCreateClientId(): string {
  try {
    const existing = window.sessionStorage.getItem(CLIENT_ID_KEY);
    if (existing) return existing;
    const id =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID().slice(0, 12)
        : `u-${Math.random().toString(36).slice(2, 10)}`;
    window.sessionStorage.setItem(CLIENT_ID_KEY, id);
    return id;
  } catch {
    return `u-${Math.random().toString(36).slice(2, 10)}`;
  }
}

function loadDisplayName(): string {
  try {
    return window.localStorage.getItem(DISPLAY_NAME_KEY) || '';
  } catch {
    return '';
  }
}

function saveDisplayName(name: string) {
  try {
    window.localStorage.setItem(DISPLAY_NAME_KEY, name);
  } catch {
    // Ignore
  }
}

export function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 4; i += 1) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `3107-${suffix}`;
}

export function normalizeRoomCode(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .slice(0, 20);
}

interface StudyRoomState {
  clientId: string;
  displayName: string;
  roomCode: string | null;
  connectionStatus: RoomConnectionStatus;
  errorMsg: string | null;
  members: RoomMemberPresence[];
  cheers: RoomCheerEvent[];
  shareTask: boolean;
  syncTimerWithRoom: boolean;

  setDisplayName: (name: string) => void;
  setShareTask: (enabled: boolean) => void;
  setSyncTimerWithRoom: (enabled: boolean) => void;
  joinRoom: (code: string, name?: string) => void;
  leaveRoom: () => void;
  sendCheer: (text: string) => void;
  broadcastRoomTimer: (action: 'start' | 'pause' | 'reset') => void;
  trackCurrentPresence: () => void;
}

let activeChannel: RealtimeChannel | null = null;
let joinedAtTs = Date.now();
let presenceUnsubRuntime: (() => void) | null = null;
let presenceUnsubConfig: (() => void) | null = null;

function buildPresencePayload(state: StudyRoomState): RoomMemberPresence {
  const runtime = usePomodoroRuntimeStore.getState();
  const config = usePomodoroStore.getState();
  const notes = useNotesStore.getState().notes;
  const pinnedNote = config.pinnedNoteId
    ? notes.find((n) => n.id === config.pinnedNoteId)
    : undefined;

  return {
    clientId: state.clientId,
    name: state.displayName.trim() || 'Học viên ẩn danh',
    mode: runtime.mode,
    status: runtime.status,
    endTime: runtime.endTime,
    remainingMs: runtime.remainingMs,
    pinnedTask: state.shareTask && pinnedNote ? pinnedNote.content.slice(0, 60) : null,
    joinedAt: joinedAtTs,
  };
}

function teardownChannel() {
  if (presenceUnsubRuntime) {
    presenceUnsubRuntime();
    presenceUnsubRuntime = null;
  }
  if (presenceUnsubConfig) {
    presenceUnsubConfig();
    presenceUnsubConfig = null;
  }
  if (activeChannel && supabase) {
    const ch = activeChannel;
    activeChannel = null;
    void supabase.removeChannel(ch);
  }
}

export const useStudyRoomStore = create<StudyRoomState>()((set, get) => ({
  clientId: typeof window !== 'undefined' ? getOrCreateClientId() : 'server',
  displayName: typeof window !== 'undefined' ? loadDisplayName() : '',
  roomCode: null,
  connectionStatus: 'idle',
  errorMsg: null,
  members: [],
  cheers: [],
  shareTask: true,
  syncTimerWithRoom: false,

  setDisplayName: (name) => {
    saveDisplayName(name);
    set({ displayName: name });
    if (get().connectionStatus === 'connected') {
      get().trackCurrentPresence();
    }
  },

  setShareTask: (enabled) => {
    set({ shareTask: enabled });
    if (get().connectionStatus === 'connected') {
      get().trackCurrentPresence();
    }
  },

  setSyncTimerWithRoom: (enabled) => set({ syncTimerWithRoom: enabled }),

  joinRoom: (rawCode, optionalName) => {
    const code = normalizeRoomCode(rawCode);
    if (!code) {
      set({ errorMsg: 'Mã phòng chưa hợp lệ.' });
      return;
    }
    if (!isSupabaseConfigured || !supabase) {
      set({
        connectionStatus: 'error',
        errorMsg: 'Chưa cấu hình kết nối Supabase Realtime.',
      });
      return;
    }

    if (optionalName !== undefined) {
      saveDisplayName(optionalName);
      set({ displayName: optionalName });
    }

    teardownChannel();
    joinedAtTs = Date.now();

    const clientId = get().clientId;
    set({
      roomCode: code,
      connectionStatus: 'connecting',
      errorMsg: null,
      members: [],
      cheers: [],
    });

    const channel = supabase.channel(`study-room:${code}`, {
      config: {
        presence: { key: clientId },
        broadcast: { self: false },
      },
    });
    activeChannel = channel;

    const refreshMembers = () => {
      if (activeChannel !== channel) return;
      const presenceMap = channel.presenceState<RoomMemberPresence>();
      const list: RoomMemberPresence[] = [];
      Object.values(presenceMap).forEach((entries) => {
        if (entries && entries.length > 0) {
          list.push(entries[entries.length - 1]);
        }
      });
      list.sort((a, b) => a.joinedAt - b.joinedAt);
      set({ members: list });
    };

    channel
      .on('presence', { event: 'sync' }, refreshMembers)
      .on('presence', { event: 'join' }, refreshMembers)
      .on('presence', { event: 'leave' }, refreshMembers)
      .on('broadcast', { event: 'cheer' }, ({ payload }) => {
        const data = payload as Partial<RoomCheerEvent>;
        if (!data || typeof data.text !== 'string') return;
        const entry: RoomCheerEvent = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          from: typeof data.from === 'string' && data.from.trim() ? data.from : 'Bạn cùng phòng',
          text: data.text.slice(0, 80),
          at: typeof data.at === 'number' ? data.at : Date.now(),
        };
        set((state) => ({ cheers: [entry, ...state.cheers].slice(0, 8) }));
      })
      .on('broadcast', { event: 'timer_sync' }, ({ payload }) => {
        if (!get().syncTimerWithRoom) return;
        const data = payload as {
          action?: 'start' | 'pause' | 'reset';
          mode?: PomodoroMode;
          endTime?: number | null;
          remainingMs?: number;
        };
        if (
          data?.action &&
          (data.mode === 'focus' || data.mode === 'shortBreak' || data.mode === 'longBreak')
        ) {
          usePomodoroRuntimeStore.getState().applyRoomTimerSync({
            action: data.action,
            mode: data.mode,
            endTime: typeof data.endTime === 'number' ? data.endTime : null,
            remainingMs: typeof data.remainingMs === 'number' ? data.remainingMs : 0,
          });
        }
      })
      .subscribe(async (status) => {
        if (activeChannel !== channel) return;
        if (status === 'SUBSCRIBED') {
          set({ connectionStatus: 'connected', errorMsg: null });
          await channel.track(buildPresencePayload(get()));

          // Subscribe ONLY to discrete state transitions (NEVER 250ms ticks!)
          presenceUnsubRuntime = usePomodoroRuntimeStore.subscribe((curr, prev) => {
            if (
              curr.status !== prev.status ||
              curr.mode !== prev.mode ||
              curr.endTime !== prev.endTime
            ) {
              get().trackCurrentPresence();
            }
          });
          presenceUnsubConfig = usePomodoroStore.subscribe((curr, prev) => {
            if (curr.pinnedNoteId !== prev.pinnedNoteId) {
              get().trackCurrentPresence();
            }
          });
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          set({
            connectionStatus: 'error',
            errorMsg: 'Không kết nối được phòng học chung. Vui lòng thử lại.',
          });
        }
      });
  },

  leaveRoom: () => {
    teardownChannel();
    set({
      roomCode: null,
      connectionStatus: 'idle',
      errorMsg: null,
      members: [],
      cheers: [],
    });
  },

  trackCurrentPresence: () => {
    if (!activeChannel || get().connectionStatus !== 'connected') return;
    void activeChannel.track(buildPresencePayload(get()));
  },

  sendCheer: (text) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    const from = get().displayName.trim() || 'Bạn cùng phòng';
    const at = Date.now();
    const localEntry: RoomCheerEvent = {
      id: `self-${at}-${Math.random().toString(36).slice(2, 5)}`,
      from: `${from} (bạn)`,
      text: trimmed,
      at,
    };
    set((state) => ({ cheers: [localEntry, ...state.cheers].slice(0, 8) }));

    if (activeChannel && get().connectionStatus === 'connected') {
      void activeChannel.send({
        type: 'broadcast',
        event: 'cheer',
        payload: { from, text: trimmed, at },
      });
    }
  },

  broadcastRoomTimer: (action) => {
    const runtime = usePomodoroRuntimeStore.getState();
    if (action === 'start') {
      runtime.start();
    } else if (action === 'pause') {
      runtime.pause();
    } else {
      runtime.reset();
    }
    const updated = usePomodoroRuntimeStore.getState();
    if (activeChannel && get().connectionStatus === 'connected') {
      void activeChannel.send({
        type: 'broadcast',
        event: 'timer_sync',
        payload: {
          action,
          mode: updated.mode,
          endTime: updated.endTime,
          remainingMs: updated.remainingMs,
        },
      });
    }
  },
}));
