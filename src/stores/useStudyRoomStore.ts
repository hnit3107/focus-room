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
  updatedAt: number;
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
const BROADCAST_COALESCE_MS = 120;
const PRESENCE_THROTTLE_MS = 2000;
const MAX_PRESENCE_RETRIES = 4;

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
  trackCurrentPresence: (opts?: { immediateTrack?: boolean }) => void;
}

let activeChannel: RealtimeChannel | null = null;
let joinedAtTs = Date.now();
let presenceUnsubRuntime: (() => void) | null = null;
let presenceUnsubConfig: (() => void) | null = null;
let presenceUnsubNotes: (() => void) | null = null;
let presenceUnsubHistory: (() => void) | null = null;

const latestPeerStates = new Map<string, RoomMemberPresence>();
let broadcastTimer: number | null = null;
let presenceTrackTimer: number | null = null;
let presenceRetryTimer: number | null = null;
let lastPresenceTrackAt = 0;
let presenceRetryCount = 0;

function clearPresenceSubscriptions() {
  if (presenceUnsubRuntime) {
    presenceUnsubRuntime();
    presenceUnsubRuntime = null;
  }
  if (presenceUnsubConfig) {
    presenceUnsubConfig();
    presenceUnsubConfig = null;
  }
  if (presenceUnsubNotes) {
    presenceUnsubNotes();
    presenceUnsubNotes = null;
  }
  if (presenceUnsubHistory) {
    presenceUnsubHistory();
    presenceUnsubHistory = null;
  }
}

function clearSyncTimers() {
  if (broadcastTimer !== null) {
    window.clearTimeout(broadcastTimer);
    broadcastTimer = null;
  }
  if (presenceTrackTimer !== null) {
    window.clearTimeout(presenceTrackTimer);
    presenceTrackTimer = null;
  }
  if (presenceRetryTimer !== null) {
    window.clearTimeout(presenceRetryTimer);
    presenceRetryTimer = null;
  }
}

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
    updatedAt: Date.now(),
  };
}

function normalizeIncomingMemberState(raw: unknown): RoomMemberPresence | null {
  if (!raw || typeof raw !== 'object') return null;
  const d = raw as Partial<RoomMemberPresence>;
  if (typeof d.clientId !== 'string' || !d.clientId) return null;
  const mode: PomodoroMode =
    d.mode === 'shortBreak' || d.mode === 'longBreak' ? d.mode : 'focus';
  const status: PomodoroStatus =
    d.status === 'running' || d.status === 'paused' ? d.status : 'idle';
  return {
    clientId: d.clientId,
    name: typeof d.name === 'string' && d.name.trim() ? d.name.trim().slice(0, 32) : 'Học viên ẩn danh',
    mode,
    status,
    endTime: typeof d.endTime === 'number' ? d.endTime : null,
    remainingMs: typeof d.remainingMs === 'number' ? Math.max(0, d.remainingMs) : 0,
    todayFocusMinutes:
      typeof d.todayFocusMinutes === 'number' ? Math.max(0, d.todayFocusMinutes) : 0,
    pinnedTask: typeof d.pinnedTask === 'string' && d.pinnedTask.trim() ? d.pinnedTask.slice(0, 60) : null,
    joinedAt: typeof d.joinedAt === 'number' ? d.joinedAt : Date.now(),
    updatedAt: typeof d.updatedAt === 'number' ? d.updatedAt : 0,
  };
}

function mergePresenceAndOverrides(
  channel: RealtimeChannel,
  selfClientId: string,
  includeSelfIfMissing: boolean,
): RoomMemberPresence[] {
  const presenceMap = channel.presenceState<Partial<RoomMemberPresence>>();
  const presentKeys = new Set<string>();
  const merged = new Map<string, RoomMemberPresence>();

  Object.entries(presenceMap).forEach(([key, entries]) => {
    if (!entries || entries.length === 0) return;
    presentKeys.add(key);

    let best: RoomMemberPresence | null = null;
    for (const raw of entries) {
      const normalized = normalizeIncomingMemberState({ ...raw, clientId: raw?.clientId || key });
      if (!normalized) continue;
      if (!best || normalized.updatedAt >= best.updatedAt) {
        best = normalized;
      }
    }

    if (!best) return;
    const override = latestPeerStates.get(best.clientId);
    if (override && override.updatedAt >= best.updatedAt) {
      merged.set(best.clientId, override);
    } else {
      merged.set(best.clientId, best);
      latestPeerStates.set(best.clientId, best);
    }
  });

  // Prune departed peers so leaving users disappear cleanly
  Array.from(latestPeerStates.keys()).forEach((id) => {
    if (id !== selfClientId && !presentKeys.has(id)) {
      latestPeerStates.delete(id);
    }
  });

  // Keep self visible optimistically before Presence echoes back
  if (includeSelfIfMissing && !merged.has(selfClientId)) {
    const selfState = latestPeerStates.get(selfClientId);
    if (selfState) {
      merged.set(selfClientId, selfState);
    }
  }

  const list = Array.from(merged.values());
  list.sort((a, b) => a.joinedAt - b.joinedAt);
  return list;
}

function appendMessageDeduped(list: RoomChatMessage[], entry: RoomChatMessage): RoomChatMessage[] {
  if (list.some((m) => m.id === entry.id)) return list;
  const next = [...list, entry];
  return next.length > MAX_MESSAGES ? next.slice(next.length - MAX_MESSAGES) : next;
}

function teardownChannel() {
  clearPresenceSubscriptions();
  clearSyncTimers();
  latestPeerStates.clear();
  lastPresenceTrackAt = 0;
  presenceRetryCount = 0;

  if (activeChannel && supabase) {
    const ch = activeChannel;
    activeChannel = null;
    void supabase.removeChannel(ch);
  }
}

export const useStudyRoomStore = create<StudyRoomState>()((set, get) => {
  const refreshMembers = (channel: RealtimeChannel) => {
    if (activeChannel !== channel) return;
    const includeSelf = get().connectionStatus === 'connected';
    const list = mergePresenceAndOverrides(channel, get().clientId, includeSelf);
    set({ members: list });
  };

  const schedulePresenceRetry = (channel: RealtimeChannel) => {
    if (presenceRetryTimer !== null) {
      window.clearTimeout(presenceRetryTimer);
      presenceRetryTimer = null;
    }
    if (presenceRetryCount >= MAX_PRESENCE_RETRIES) return;
    const delay = 2500 * (presenceRetryCount + 1);
    presenceRetryCount += 1;

    presenceRetryTimer = window.setTimeout(() => {
      presenceRetryTimer = null;
      if (activeChannel === channel && get().connectionStatus === 'connected') {
        void executePresenceTrack(channel);
      }
    }, delay);
  };

  const executePresenceTrack = async (channel: RealtimeChannel) => {
    if (activeChannel !== channel || get().connectionStatus !== 'connected') return;
    const selfId = get().clientId;
    const payload = latestPeerStates.get(selfId) ?? buildPresencePayload(get());
    latestPeerStates.set(selfId, payload);
    lastPresenceTrackAt = Date.now();

    try {
      const res = await channel.track(payload);
      if (activeChannel !== channel) return;
      if (res === 'ok') {
        presenceRetryCount = 0;
        if (presenceRetryTimer !== null) {
          window.clearTimeout(presenceRetryTimer);
          presenceRetryTimer = null;
        }
      } else {
        schedulePresenceRetry(channel);
      }
    } catch {
      if (activeChannel === channel) {
        schedulePresenceRetry(channel);
      }
    }
  };

  const schedulePresenceTrack = (channel: RealtimeChannel, immediateTrack?: boolean) => {
    const now = Date.now();
    const elapsed = now - lastPresenceTrackAt;

    if (immediateTrack || lastPresenceTrackAt === 0 || elapsed >= PRESENCE_THROTTLE_MS) {
      if (presenceTrackTimer !== null) {
        window.clearTimeout(presenceTrackTimer);
        presenceTrackTimer = null;
      }
      void executePresenceTrack(channel);
      return;
    }

    // Trailing coalesce so the final state after rapid clicks is always tracked
    if (presenceTrackTimer !== null) {
      window.clearTimeout(presenceTrackTimer);
    }
    const waitMs = Math.max(200, PRESENCE_THROTTLE_MS - elapsed);
    presenceTrackTimer = window.setTimeout(() => {
      presenceTrackTimer = null;
      if (activeChannel === channel && get().connectionStatus === 'connected') {
        void executePresenceTrack(channel);
      }
    }, waitMs);
  };

  const scheduleBroadcastState = (channel: RealtimeChannel) => {
    if (broadcastTimer !== null) {
      window.clearTimeout(broadcastTimer);
    }
    broadcastTimer = window.setTimeout(() => {
      broadcastTimer = null;
      if (activeChannel !== channel || get().connectionStatus !== 'connected') return;
      const payload = latestPeerStates.get(get().clientId);
      if (!payload) return;
      void channel.send({
        type: 'broadcast',
        event: 'member_state',
        payload,
      });
    }, BROADCAST_COALESCE_MS);
  };

  return {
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

      const handleIncomingMessage = (payload: unknown, fallbackKind: 'chat' | 'cheer') => {
        const data = payload as Partial<RoomChatMessage>;
        if (!data || typeof data.text !== 'string') return;
        const text = data.text.trim().slice(0, 300);
        if (!text) return;
        const at = typeof data.at === 'number' ? data.at : Date.now();
        const senderId =
          typeof data.clientId === 'string' && data.clientId ? data.clientId : 'peer';
        const entry: RoomChatMessage = {
          id:
            typeof data.id === 'string' && data.id
              ? data.id
              : `${at}-${senderId}-${Math.random().toString(36).slice(2, 6)}`,
          clientId: senderId,
          from:
            typeof data.from === 'string' && data.from.trim()
              ? data.from.trim()
              : 'Bạn cùng phòng',
          text,
          at,
          kind: data.kind === 'cheer' || data.kind === 'chat' ? data.kind : fallbackKind,
        };
        set((state) => ({ messages: appendMessageDeduped(state.messages, entry) }));
      };

      const handleIncomingMemberState = (payload: unknown) => {
        if (activeChannel !== channel) return;
        const incoming = normalizeIncomingMemberState(payload);
        if (!incoming || incoming.clientId === get().clientId) return;
        const existing = latestPeerStates.get(incoming.clientId);
        if (!existing || incoming.updatedAt >= existing.updatedAt) {
          latestPeerStates.set(incoming.clientId, incoming);
          refreshMembers(channel);
        }
      };

      channel
        .on('presence', { event: 'sync' }, () => refreshMembers(channel))
        .on('presence', { event: 'join' }, () => refreshMembers(channel))
        .on('presence', { event: 'leave' }, () => refreshMembers(channel))
        .on('broadcast', { event: 'member_state' }, ({ payload }) =>
          handleIncomingMemberState(payload),
        )
        .on('broadcast', { event: 'chat' }, ({ payload }) =>
          handleIncomingMessage(payload, 'chat'),
        )
        .on('broadcast', { event: 'cheer' }, ({ payload }) =>
          handleIncomingMessage(payload, 'cheer'),
        )
        .subscribe((status) => {
          if (activeChannel !== channel) return;
          if (status === 'SUBSCRIBED') {
            // Re-register cleanly to prevent duplicate listeners on WebSocket reconnect
            clearPresenceSubscriptions();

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

            presenceUnsubNotes = useNotesStore.subscribe((curr, prev) => {
              const pinnedId = usePomodoroStore.getState().pinnedNoteId;
              if (!pinnedId) return;
              const currNote = curr.notes.find((n) => n.id === pinnedId);
              const prevNote = prev.notes.find((n) => n.id === pinnedId);
              if ((currNote?.content ?? '') !== (prevNote?.content ?? '')) {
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

            set({ connectionStatus: 'connected', errorMsg: null });
            get().trackCurrentPresence({ immediateTrack: true });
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

    trackCurrentPresence: (opts) => {
      const channel = activeChannel;
      if (!channel || get().connectionStatus !== 'connected') return;

      // Layer 1: Instant optimistic local self-update (0ms, never lags or sticks)
      const payload = buildPresencePayload(get());
      latestPeerStates.set(payload.clientId, payload);
      refreshMembers(channel);

      // Layer 2: Fast coalesced Broadcast for peers already in the room (120ms)
      scheduleBroadcastState(channel);

      // Layer 3: Throttled + retrying Presence track for late joiners & online state (2000ms)
      schedulePresenceTrack(channel, opts?.immediateTrack);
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
  };
});
