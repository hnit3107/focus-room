import { supabase } from '../lib/supabase';
import { useThemeStore } from '../stores/useThemeStore';
import {
  ALL_CHANNEL_IDS,
  DEFAULT_CHANNELS,
  DEFAULT_YOUTUBE_TRACKS,
  useAudioStore,
} from '../stores/useAudioStore';
import { DEFAULT_DURATIONS, usePomodoroStore } from '../stores/usePomodoroStore';
import { useNotesStore } from '../stores/useNotesStore';
import { useHistoryStore } from '../stores/useHistoryStore';
import { applyCloudSnapshot } from './syncSnapshot';
import type {
  ChimeStyle,
  CustomSoundPreset,
  DailyFocusRecord,
  NoteColor,
  NoteTag,
  PomodoroDurations,
  SoundChannelId,
  SoundChannelState,
  StickyNote,
  ThemeMode,
  YoutubeTrack,
} from '../types';

export interface DirtyQueue {
  userId: string;
  prefsDirty: boolean;
  dirtyNoteIds: string[];
  dirtyRecordKeys: string[];
}

const DIRTY_KEY = 'focus-room-dirty-v2';

export function readDirtyQueue(): DirtyQueue | null {
  try {
    const raw = window.localStorage.getItem(DIRTY_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DirtyQueue>;
    if (typeof parsed.userId !== 'string') return null;
    return {
      userId: parsed.userId,
      prefsDirty: Boolean(parsed.prefsDirty),
      dirtyNoteIds: Array.isArray(parsed.dirtyNoteIds) ? parsed.dirtyNoteIds : [],
      dirtyRecordKeys: Array.isArray(parsed.dirtyRecordKeys) ? parsed.dirtyRecordKeys : [],
    };
  } catch {
    return null;
  }
}

export function writeDirtyQueue(queue: DirtyQueue): void {
  try {
    window.localStorage.setItem(DIRTY_KEY, JSON.stringify(queue));
  } catch {
    // Ignore quota errors
  }
}

export function clearDirtyQueue(): void {
  try {
    window.localStorage.removeItem(DIRTY_KEY);
  } catch {
    // Ignore
  }
}

export function hasPendingDirty(queue: DirtyQueue | null, userId: string): boolean {
  if (!queue || queue.userId !== userId) return false;
  return (
    queue.prefsDirty ||
    queue.dirtyNoteIds.length > 0 ||
    queue.dirtyRecordKeys.length > 0
  );
}

interface RemotePreferencesRow {
  user_id: string;
  theme: string;
  audio_config: Record<string, unknown> | null;
  pomodoro_config: Record<string, unknown> | null;
  daily_goal_minutes: number;
  scratchpad: string;
  scratchpad_updated_at: string;
  updated_at: string;
}

interface RemoteNoteRow {
  user_id: string;
  id: string;
  content: string;
  color: string;
  completed: boolean;
  rotation: number;
  order_index: number;
  tag: string | null;
  estimated_sessions: number | null;
  completed_sessions: number | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

interface RemoteRecordRow {
  user_id: string;
  date_key: string;
  minutes: number;
  sessions: number;
  daily_note: string | null;
  updated_at: string;
}

function toIso(ms: number | undefined | null): string {
  const safe = typeof ms === 'number' && Number.isFinite(ms) && ms > 0 ? ms : Date.now();
  return new Date(safe).toISOString();
}

function toMs(iso: string | undefined | null): number {
  if (!iso) return 0;
  const t = new Date(iso).getTime();
  return Number.isFinite(t) ? t : 0;
}

function buildLocalPrefsRow(userId: string) {
  const theme = useThemeStore.getState();
  const audio = useAudioStore.getState();
  const pomo = usePomodoroStore.getState();
  const notes = useNotesStore.getState();
  const history = useHistoryStore.getState();

  const updatedAt = Math.max(
    theme.updatedAt,
    audio.updatedAt,
    pomo.updatedAt,
    history.prefsUpdatedAt,
    notes.scratchpadUpdatedAt,
    Date.now(),
  );

  return {
    user_id: userId,
    theme: theme.theme,
    audio_config: {
      channels: audio.channels,
      masterVolume: audio.masterVolume,
      customPresets: audio.customPresets,
      rainVisualEnabled: audio.rainVisualEnabled,
      youtubeTracks: audio.youtubeTracks,
    },
    pomodoro_config: {
      durations: pomo.durations,
      autoAdvance: pomo.autoAdvance,
      chimeStyle: pomo.chimeStyle,
      pinnedNoteId: pomo.pinnedNoteId,
      completedFocusCount: pomo.completedFocusCount,
      cyclesBeforeLongBreak: pomo.cyclesBeforeLongBreak,
    },
    daily_goal_minutes: Math.max(15, Math.min(600, Math.round(history.dailyGoalMinutes))),
    scratchpad: notes.scratchpad,
    scratchpad_updated_at: toIso(notes.scratchpadUpdatedAt || updatedAt),
    updated_at: toIso(updatedAt),
  };
}

function applyRemotePrefs(row: RemotePreferencesRow) {
  const remoteTs = toMs(row.updated_at);
  const remoteScratchTs = toMs(row.scratchpad_updated_at) || remoteTs;

  const themeState = useThemeStore.getState();
  const audioState = useAudioStore.getState();
  const pomoState = usePomodoroStore.getState();
  const historyState = useHistoryStore.getState();
  const notesState = useNotesStore.getState();

  const localPrefsMax = Math.max(
    themeState.updatedAt,
    audioState.updatedAt,
    pomoState.updatedAt,
    historyState.prefsUpdatedAt,
  );

  if (remoteTs > localPrefsMax) {
    if (row.theme === 'dark' || row.theme === 'light') {
      useThemeStore.setState({ theme: row.theme as ThemeMode, updatedAt: remoteTs });
    }

    if (row.audio_config && typeof row.audio_config === 'object') {
      const cfg = row.audio_config as {
        channels?: Partial<Record<SoundChannelId, SoundChannelState>>;
        masterVolume?: number;
        customPresets?: CustomSoundPreset[];
        rainVisualEnabled?: boolean;
        youtubeTracks?: YoutubeTrack[];
      };
      const mergedChannels: Record<SoundChannelId, SoundChannelState> = { ...DEFAULT_CHANNELS };
      if (cfg.channels) {
        ALL_CHANNEL_IDS.forEach((id) => {
          const ch = cfg.channels?.[id];
          if (ch && typeof ch.volume === 'number') {
            mergedChannels[id] = {
              enabled: Boolean(ch.enabled),
              volume: Math.max(0, Math.min(1, ch.volume)),
            };
          }
        });
      }
      useAudioStore.setState({
        channels: mergedChannels,
        masterVolume:
          typeof cfg.masterVolume === 'number'
            ? Math.max(0, Math.min(1, cfg.masterVolume))
            : audioState.masterVolume,
        customPresets: Array.isArray(cfg.customPresets) ? cfg.customPresets : [],
        rainVisualEnabled:
          typeof cfg.rainVisualEnabled === 'boolean' ? cfg.rainVisualEnabled : true,
        youtubeTracks: Array.isArray(cfg.youtubeTracks)
          ? cfg.youtubeTracks
          : DEFAULT_YOUTUBE_TRACKS,
        updatedAt: remoteTs,
      });
    }

    if (row.pomodoro_config && typeof row.pomodoro_config === 'object') {
      const pc = row.pomodoro_config as {
        durations?: Partial<PomodoroDurations>;
        autoAdvance?: boolean;
        chimeStyle?: ChimeStyle;
        pinnedNoteId?: string | null;
        completedFocusCount?: number;
        cyclesBeforeLongBreak?: number;
      };
      const durations: PomodoroDurations = {
        ...DEFAULT_DURATIONS,
        ...(pc.durations ?? {}),
      };
      usePomodoroStore.setState({
        durations,
        autoAdvance: Boolean(pc.autoAdvance),
        chimeStyle: pc.chimeStyle ?? 'bowl',
        pinnedNoteId: pc.pinnedNoteId ?? null,
        completedFocusCount:
          typeof pc.completedFocusCount === 'number' ? pc.completedFocusCount : 0,
        cyclesBeforeLongBreak:
          typeof pc.cyclesBeforeLongBreak === 'number' && pc.cyclesBeforeLongBreak >= 1
            ? Math.min(8, Math.round(pc.cyclesBeforeLongBreak))
            : 4,
        updatedAt: remoteTs,
      });
    }

    if (typeof row.daily_goal_minutes === 'number' && row.daily_goal_minutes >= 15) {
      useHistoryStore.setState({
        dailyGoalMinutes: Math.min(600, Math.round(row.daily_goal_minutes)),
        prefsUpdatedAt: remoteTs,
      });
    }
  }

  if (remoteScratchTs > notesState.scratchpadUpdatedAt) {
    useNotesStore.setState({
      scratchpad: typeof row.scratchpad === 'string' ? row.scratchpad : '',
      scratchpadUpdatedAt: remoteScratchTs,
    });
  }
}

function noteToRow(userId: string, note: StickyNote, orderIndex: number): RemoteNoteRow {
  return {
    user_id: userId,
    id: note.id,
    content: note.content,
    color: note.color,
    completed: Boolean(note.completed),
    rotation: note.rotation ?? 0,
    order_index: orderIndex,
    tag: note.tag ?? null,
    estimated_sessions: note.estimatedSessions ?? null,
    completed_sessions: note.completedSessions ?? null,
    created_at: toIso(note.createdAt),
    updated_at: toIso(note.updatedAt),
    deleted_at: null,
  };
}

function rowToNote(row: RemoteNoteRow): StickyNote {
  const validColor: NoteColor =
    row.color === 'sage' || row.color === 'blush' || row.color === 'mist'
      ? row.color
      : 'butter';
  const validTag: NoteTag | undefined =
    row.tag === 'study' ||
    row.tag === 'reading' ||
    row.tag === 'project' ||
    row.tag === 'personal'
      ? row.tag
      : undefined;

  return {
    id: row.id,
    content: row.content,
    color: validColor,
    completed: Boolean(row.completed),
    rotation: typeof row.rotation === 'number' ? row.rotation : 0,
    orderIndex: typeof row.order_index === 'number' ? row.order_index : 0,
    createdAt: toMs(row.created_at) || Date.now(),
    updatedAt: toMs(row.updated_at) || Date.now(),
    deletedAt: null,
    ...(validTag ? { tag: validTag } : {}),
    ...(typeof row.estimated_sessions === 'number'
      ? { estimatedSessions: row.estimated_sessions }
      : {}),
    ...(typeof row.completed_sessions === 'number'
      ? { completedSessions: row.completed_sessions }
      : {}),
  };
}

/**
 * Performs a true per-record LWW merge & incremental push against Supabase:
 *  - `user_preferences`: theme, audio config, pomodoro config, daily goal, scratchpad
 *  - `user_notes`: individual sticky notes merged by `updated_at` (with `deleted_at` tombstones)
 *  - `user_focus_records`: individual REAL daily focus records merged by `updated_at` (DEMO NEVER SYNCED)
 */
export async function performPerRecordSync(
  userId: string,
  options?: { forceFullMerge?: boolean },
): Promise<{ syncedAt: number }> {
  if (!supabase) throw new Error('Supabase chưa được cấu hình.');

  const queue = readDirtyQueue();
  const isUserQueue = queue?.userId === userId;
  const forceFull = Boolean(options?.forceFullMerge);

  // 1. Fetch remote rows in parallel
  const [prefsRes, notesRes, recordsRes] = await Promise.all([
    supabase
      .from('user_preferences')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle(),
    supabase
      .from('user_notes')
      .select('*')
      .eq('user_id', userId),
    supabase
      .from('user_focus_records')
      .select('*')
      .eq('user_id', userId),
  ]);

  if (prefsRes.error) throw prefsRes.error;
  if (notesRes.error) throw notesRes.error;
  if (recordsRes.error) throw recordsRes.error;

  const remotePrefs = prefsRes.data as RemotePreferencesRow | null;
  const remoteNotes = (notesRes.data ?? []) as RemoteNoteRow[];
  const remoteRecords = (recordsRes.data ?? []) as RemoteRecordRow[];

  // One-time automatic migration from legacy `user_focus_data` if new tables are completely empty
  if (!remotePrefs && remoteNotes.length === 0 && remoteRecords.length === 0) {
    const legacy = await supabase
      .from('user_focus_data')
      .select('data, updated_at')
      .eq('user_id', userId)
      .maybeSingle();

    if (!legacy.error && legacy.data?.data && typeof legacy.data.data === 'object') {
      applyCloudSnapshot(legacy.data.data);
    }
  }

  // 2. Merge Preferences (LWW by updated_at)
  const localPrefsTs = Math.max(
    useThemeStore.getState().updatedAt,
    useAudioStore.getState().updatedAt,
    usePomodoroStore.getState().updatedAt,
    useHistoryStore.getState().prefsUpdatedAt,
    useNotesStore.getState().scratchpadUpdatedAt,
  );
  const remotePrefsTs = remotePrefs ? toMs(remotePrefs.updated_at) : 0;

  let shouldPushPrefs = false;
  if (remotePrefs) {
    if (remotePrefsTs > localPrefsMaxWithoutZero(localPrefsTs)) {
      applyRemotePrefs(remotePrefs);
    }
    if (
      (isUserQueue && queue!.prefsDirty) ||
      localPrefsTs > remotePrefsTs ||
      forceFull
    ) {
      shouldPushPrefs = true;
    }
  } else {
    shouldPushPrefs = true;
  }

  // 3. Merge Notes (per note ID by updated_at + deleted_at tombstones)
  const localNotesState = useNotesStore.getState();
  const localNoteMap = new Map<string, StickyNote>();
  localNotesState.notes.forEach((n, idx) => {
    localNoteMap.set(n.id, { ...n, orderIndex: typeof n.orderIndex === 'number' ? n.orderIndex : idx });
  });
  const localDeletedMap = new Map<string, number>(
    Object.entries(localNotesState.deletedNotes ?? {}),
  );
  const remoteNoteMap = new Map<string, RemoteNoteRow>();
  remoteNotes.forEach((r) => remoteNoteMap.set(r.id, r));

  const allNoteIds = new Set<string>([
    ...localNoteMap.keys(),
    ...localDeletedMap.keys(),
    ...remoteNoteMap.keys(),
  ]);

  const mergedNotes: StickyNote[] = [];
  const mergedDeleted: Record<string, number> = {};
  const notesToPush: RemoteNoteRow[] = [];

  allNoteIds.forEach((id) => {
    const ln = localNoteMap.get(id);
    const lDel = localDeletedMap.get(id) ?? 0;
    const rn = remoteNoteMap.get(id);

    const localTs = Math.max(ln?.updatedAt ?? 0, lDel);
    const localIsDeleted = lDel >= (ln?.updatedAt ?? 0) && lDel > 0;
    const remoteTs = rn ? toMs(rn.updated_at) : 0;
    const remoteIsDeleted = Boolean(rn?.deleted_at);

    if (rn && (!ln && lDel === 0 ? true : remoteTs > localTs)) {
      // Remote wins
      if (remoteIsDeleted) {
        mergedDeleted[id] = toMs(rn.deleted_at) || remoteTs;
      } else {
        mergedNotes.push(rowToNote(rn));
      }
    } else {
      // Local wins (or remote doesn't have this note yet)
      if (localIsDeleted) {
        mergedDeleted[id] = lDel;
        if (!rn || localTs > remoteTs || (isUserQueue && queue!.dirtyNoteIds.includes(id))) {
          notesToPush.push({
            user_id: userId,
            id,
            content: '',
            color: 'butter',
            completed: false,
            rotation: 0,
            order_index: 0,
            tag: null,
            estimated_sessions: null,
            completed_sessions: null,
            created_at: toIso(lDel),
            updated_at: toIso(lDel),
            deleted_at: toIso(lDel),
          });
        }
      } else if (ln) {
        mergedNotes.push(ln);
        if (
          !rn ||
          localTs > remoteTs ||
          forceFull ||
          (isUserQueue && queue!.dirtyNoteIds.includes(id))
        ) {
          notesToPush.push(noteToRow(userId, ln, ln.orderIndex ?? 0));
        }
      }
    }
  });

  mergedNotes.sort((a, b) => (a.orderIndex ?? 0) - (b.orderIndex ?? 0));

  useNotesStore.setState({
    notes: mergedNotes,
    deletedNotes: mergedDeleted,
  });

  // 4. Merge Focus Records (per date_key by updated_at — REAL records only, NEVER Demo Mode!)
  const historyState = useHistoryStore.getState();
  const remoteRecordMap = new Map<string, RemoteRecordRow>();
  remoteRecords.forEach((r) => remoteRecordMap.set(r.date_key, r));

  const allDateKeys = new Set<string>([
    ...Object.keys(historyState.realRecords),
    ...Object.keys(historyState.dailyNotes),
    ...remoteRecordMap.keys(),
  ]);

  const mergedRealRecords: Record<string, DailyFocusRecord> = {};
  const mergedDailyNotes: Record<string, string> = {};
  const mergedRecordUpdatedAt: Record<string, number> = {};
  const recordsToPush: RemoteRecordRow[] = [];

  allDateKeys.forEach((dateKey) => {
    const localRec = historyState.realRecords[dateKey];
    const localNote = historyState.dailyNotes[dateKey];
    const localTs = historyState.recordUpdatedAt[dateKey] ?? 0;
    const remote = remoteRecordMap.get(dateKey);
    const remoteTs = remote ? toMs(remote.updated_at) : 0;

    if (remote && ((!localRec && !localNote) || remoteTs > localTs)) {
      // Remote wins
      if (remote.minutes > 0 || remote.sessions > 0) {
        mergedRealRecords[dateKey] = {
          minutes: remote.minutes,
          sessions: remote.sessions,
        };
      }
      if (remote.daily_note && remote.daily_note.trim()) {
        mergedDailyNotes[dateKey] = remote.daily_note;
      }
      mergedRecordUpdatedAt[dateKey] = remoteTs;
    } else if (localRec || localNote) {
      // Local wins
      if (localRec && (localRec.minutes > 0 || localRec.sessions > 0)) {
        mergedRealRecords[dateKey] = localRec;
      }
      if (localNote && localNote.trim()) {
        mergedDailyNotes[dateKey] = localNote;
      }
      const effectiveTs = localTs || Date.now();
      mergedRecordUpdatedAt[dateKey] = effectiveTs;

      if (
        !remote ||
        effectiveTs > remoteTs ||
        forceFull ||
        (isUserQueue && queue!.dirtyRecordKeys.includes(dateKey))
      ) {
        recordsToPush.push({
          user_id: userId,
          date_key: dateKey,
          minutes: localRec?.minutes ?? 0,
          sessions: localRec?.sessions ?? 0,
          daily_note: localNote ?? null,
          updated_at: toIso(effectiveTs),
        });
      }
    }
  });

  const hasMergedReal = Object.keys(mergedRealRecords).length > 0;
  useHistoryStore.setState({
    realRecords: mergedRealRecords,
    dailyNotes: mergedDailyNotes,
    recordUpdatedAt: mergedRecordUpdatedAt,
    ...(hasMergedReal ? { demoMode: false, demoDismissed: true } : {}),
  });

  // 5. Push only dirty/newer records in parallel
  const pushTasks: Promise<void>[] = [];

  if (shouldPushPrefs) {
    const prefsPayload = buildLocalPrefsRow(userId);
    pushTasks.push(
      Promise.resolve(
        supabase.from('user_preferences').upsert(prefsPayload, { onConflict: 'user_id' }),
      ).then(({ error }) => {
        if (error) throw error;
      }),
    );
  }

  if (notesToPush.length > 0) {
    pushTasks.push(
      Promise.resolve(
        supabase.from('user_notes').upsert(notesToPush, { onConflict: 'user_id,id' }),
      ).then(({ error }) => {
        if (error) throw error;
      }),
    );
  }

  if (recordsToPush.length > 0) {
    pushTasks.push(
      Promise.resolve(
        supabase
          .from('user_focus_records')
          .upsert(recordsToPush, { onConflict: 'user_id,date_key' }),
      ).then(({ error }) => {
        if (error) throw error;
      }),
    );
  }

  if (pushTasks.length > 0) {
    await Promise.all(pushTasks);
  }

  clearDirtyQueue();
  return { syncedAt: Date.now() };
}

function localPrefsMaxWithoutZero(ts: number): number {
  return ts > 0 ? ts : 0;
}

/**
 * Fast incremental push for only the dirty records currently queued in `localStorage`.
 * Avoids downloading unchanged records during normal editing/study sessions.
 */
export async function pushDirtyRecordsOnly(userId: string): Promise<{ syncedAt: number }> {
  if (!supabase) throw new Error('Supabase chưa được cấu hình.');
  const queue = readDirtyQueue();
  if (!hasPendingDirty(queue, userId) || !queue) {
    return { syncedAt: Date.now() };
  }

  const pushTasks: Promise<void>[] = [];

  if (queue.prefsDirty) {
    pushTasks.push(
      Promise.resolve(
        supabase
          .from('user_preferences')
          .upsert(buildLocalPrefsRow(userId), { onConflict: 'user_id' }),
      ).then(({ error }) => {
        if (error) throw error;
      }),
    );
  }

  if (queue.dirtyNoteIds.length > 0) {
    const notesState = useNotesStore.getState();
    const noteMap = new Map(notesState.notes.map((n, idx) => [n.id, { note: n, idx }]));
    const rows: RemoteNoteRow[] = [];

    queue.dirtyNoteIds.forEach((id) => {
      const live = noteMap.get(id);
      const deletedAt = notesState.deletedNotes[id];
      if (live) {
        rows.push(noteToRow(userId, live.note, live.note.orderIndex ?? live.idx));
      } else if (deletedAt) {
        rows.push({
          user_id: userId,
          id,
          content: '',
          color: 'butter',
          completed: false,
          rotation: 0,
          order_index: 0,
          tag: null,
          estimated_sessions: null,
          completed_sessions: null,
          created_at: toIso(deletedAt),
          updated_at: toIso(deletedAt),
          deleted_at: toIso(deletedAt),
        });
      }
    });

    if (rows.length > 0) {
      pushTasks.push(
        Promise.resolve(
          supabase.from('user_notes').upsert(rows, { onConflict: 'user_id,id' }),
        ).then(({ error }) => {
          if (error) throw error;
        }),
      );
    }
  }

  if (queue.dirtyRecordKeys.length > 0) {
    const historyState = useHistoryStore.getState();
    const rows: RemoteRecordRow[] = queue.dirtyRecordKeys.map((dateKey) => {
      const rec = historyState.realRecords[dateKey];
      const note = historyState.dailyNotes[dateKey] ?? null;
      const ts = historyState.recordUpdatedAt[dateKey] || Date.now();
      return {
        user_id: userId,
        date_key: dateKey,
        minutes: rec?.minutes ?? 0,
        sessions: rec?.sessions ?? 0,
        daily_note: note,
        updated_at: toIso(ts),
      };
    });

    if (rows.length > 0) {
      pushTasks.push(
        Promise.resolve(
          supabase
            .from('user_focus_records')
            .upsert(rows, { onConflict: 'user_id,date_key' }),
        ).then(({ error }) => {
          if (error) throw error;
        }),
      );
    }
  }

  if (pushTasks.length > 0) {
    await Promise.all(pushTasks);
  }

  clearDirtyQueue();
  return { syncedAt: Date.now() };
}
