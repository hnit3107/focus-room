import { create } from 'zustand';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { usePomodoroRuntimeStore } from './usePomodoroRuntimeStore';
import { usePomodoroStore } from './usePomodoroStore';
import { useNotesStore } from './useNotesStore';
import { useHistoryStore } from './useHistoryStore';
import { getLocalDateKey } from '../utils/date';
import type { PomodoroMode, PomodoroStatus } from '../types';

export interface RoomMemberPresence {
  clientId: string;
  name: string;
  mode: PomodoroMode;
  status: PomodoroStatus;
  endTime: number | null;
  remainingMs: number;
  todayFocusMinutes: number;
  pinnedTask: string | null;
  joinedAt: number;
}

export interface RoomChatMessage {
  id: string;
  clientId: string;
  from: string;
  text: string;
  at: number;
  kind: 'chat' | 'cheer';
}

export type RoomConnectionStatus = 'idle' | 'connecting' | 'connected' | 'error';

const DISPLAY_NAME_KEY = 'focus-room:display-name';
const CLIENT_ID_KEY = 'focus-room:client-id';
const MAX_MESSAGES = 100;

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
  messages: RoomChatMessage[];
  shareTask: boolean;

  setDisplayName: (name: string) => void;
  setShareTask: (enabled: boolean) => void;
  joinRoom: (code: string, name?: string) => void;
  leaveRoom: () => void;
  sendMessage: (text: string, kind?: 'chat' | 'cheer') => void;
  sendCheer: (text: string) => void;
  trackCurrentPresence: () => void;
}

let activeChannel: RealtimeChannel | null = null;
let joinedAtTs = Date.now();
let presenceUnsubRuntime: (() => void) | null = null;
let presenceUnsubConfig: (() => void) | null = null;
let presenceUnsubHistory: (() => void) | null = null;

function buildPresencePayload(state: StudyRoomState): RoomMemberPresence {
  const runtime = usePomodoroRuntimeStore.getState();
  const config = usePomodoroStore.getState();
  const notes = useNotesStore.getState().notes;
  const pinnedNote = config.pinnedNoteId
    ? notes.find((n) => n.id === config.pinnedNoteId)
    : undefined;

  const isFocusMode = runtime.mode === 'focus';
  const isFocusingNow = isFocusMode && runtime.status === 'running';
  const todayKey = getLocalDateKey();
  const todayFocusMinutes = useHistoryStore.getState().realRecords[todayKey]?.minutes ?? 0;

  return {
    clientId: state.clientId,
    name: state.displayName.trim() || 'Học viên ẩn danh',
    mode: runtime.mode,
    status: runtime.status,
    endTime: isFocusingNow ? runtime.endTime : null,
    remainingMs: isFocusMode ? runtime.remainingMs : 0,
    todayFocusMinutes,
    pinnedTask: state.shareTask && pinnedNote ? pinnedNote.content.slice(0, 60) : null,
    joinedAt: joinedAtTs,
  };
}

function appendMessageDeduped(list: RoomChatMessage[], entry: RoomChatMessage): RoomChatMessage[] {
  if (list.some((m) => m.id === entry.id)) return list;
  const next = [...list, entry];
  return next.length > MAX_MESSAGES ? next.slice(next.length - MAX_MESSAGES) : next;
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
  if (presenceUnsubHistory) {
    presenceUnsubHistory();
    presenceUnsubHistory = null;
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
  messages: [],
  shareTask: true,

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
      messages: [],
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

    const handleIncomingMessage = (payload: unknown, fallbackKind: 'chat' | 'cheer') => {
      const data = payload as Partial<RoomChatMessage>;
      if (!data || typeof data.text !== 'string') return;
      const text = data.text.trim().slice(0, 300);
      if (!text) return;
      const at = typeof data.at === 'number' ? data.at : Date.now();
      const senderId = typeof data.clientId === 'string' && data.clientId ? data.clientId : 'peer';
      const entry: RoomChatMessage = {
        id:
          typeof data.id === 'string' && data.id
            ? data.id
            : `${at}-${senderId}-${Math.random().toString(36).slice(2, 6)}`,
        clientId: senderId,
        from:
          typeof data.from === 'string' && data.from.trim() ? data.from.trim() : 'Bạn cùng phòng',
        text,
        at,
        kind: data.kind === 'cheer' || data.kind === 'chat' ? data.kind : fallbackKind,
      };
      set((state) => ({ messages: appendMessageDeduped(state.messages, entry) }));
    };

    channel
      .on('presence', { event: 'sync' }, refreshMembers)
      .on('presence', { event: 'join' }, refreshMembers)
      .on('presence', { event: 'leave' }, refreshMembers)
      .on('broadcast', { event: 'chat' }, ({ payload }) => handleIncomingMessage(payload, 'chat'))
      .on('broadcast', { event: 'cheer' }, ({ payload }) => handleIncomingMessage(payload, 'cheer'))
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
          presenceUnsubHistory = useHistoryStore.subscribe((curr, prev) => {
            const todayKey = getLocalDateKey();
            const currMin = curr.realRecords[todayKey]?.minutes ?? 0;
            const prevMin = prev.realRecords[todayKey]?.minutes ?? 0;
            if (currMin !== prevMin) {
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
      messages: [],
    });
  },

  trackCurrentPresence: () => {
    if (!activeChannel || get().connectionStatus !== 'connected') return;
    void activeChannel.track(buildPresencePayload(get()));
  },

  sendMessage: (rawText, kind = 'chat') => {
    const trimmed = rawText.trim().slice(0, 300);
    if (!trimmed) return;
    if (get().connectionStatus !== 'connected' || !activeChannel) return;

    const clientId = get().clientId;
    const from = get().displayName.trim() || 'Học viên ẩn danh';
    const at = Date.now();
    const id = `${at}-${clientId}-${Math.random().toString(36).slice(2, 6)}`;

    const entry: RoomChatMessage = {
      id,
      clientId,
      from,
      text: trimmed,
      at,
      kind,
    };

    set((state) => ({ messages: appendMessageDeduped(state.messages, entry) }));

    void activeChannel.send({
      type: 'broadcast',
      event: kind === 'cheer' ? 'cheer' : 'chat',
      payload: entry,
    });
  },

  sendCheer: (text) => {
    get().sendMessage(text, 'cheer');
  },
}));
