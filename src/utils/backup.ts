import { useThemeStore } from '../stores/useThemeStore';
import { DEFAULT_CHANNELS, DEFAULT_YOUTUBE_TRACKS, useAudioStore } from '../stores/useAudioStore';
import { DEFAULT_DURATIONS, usePomodoroStore } from '../stores/usePomodoroStore';
import { usePomodoroRuntimeStore } from '../stores/usePomodoroRuntimeStore';
import { useNotesStore } from '../stores/useNotesStore';
import { useHistoryStore } from '../stores/useHistoryStore';
import { getLocalDateKey } from './date';
import type {
  ChimeStyle,
  CustomSoundPreset,
  DailyFocusRecord,
  PomodoroDurations,
  SoundChannelId,
  SoundChannelState,
  StickyNote,
  ThemeMode,
  YoutubeTrack,
} from '../types';

interface FocusRoomBackup {
  app: 'focus-room';
  version: 3;
  exportedAt: string;
  theme?: ThemeMode;
  audio?: {
    channels?: Partial<Record<SoundChannelId, SoundChannelState>>;
    masterVolume?: number;
    customPresets?: CustomSoundPreset[];
    rainVisualEnabled?: boolean;
    youtubeTracks?: YoutubeTrack[];
  };
  pomodoro?: {
    durations?: Partial<PomodoroDurations>;
    autoAdvance?: boolean;
    chimeStyle?: ChimeStyle;
    pinnedNoteId?: string | null;
    completedFocusCount?: number;
    cyclesBeforeLongBreak?: number;
  };
  notes?: {
    items?: StickyNote[];
    scratchpad?: string;
  };
  history?: {
    realRecords?: Record<string, DailyFocusRecord>;
    dailyGoalMinutes?: number;
    dailyNotes?: Record<string, string>;
  };
}

export function exportBackupJson(): string {
  const themeState = useThemeStore.getState();
  const audioState = useAudioStore.getState();
  const pomoState = usePomodoroStore.getState();
  const notesState = useNotesStore.getState();
  const historyState = useHistoryStore.getState();

  const backup: FocusRoomBackup = {
    app: 'focus-room',
    version: 3,
    exportedAt: new Date().toISOString(),
    theme: themeState.theme,
    audio: {
      channels: audioState.channels,
      masterVolume: audioState.masterVolume,
      customPresets: audioState.customPresets,
      rainVisualEnabled: audioState.rainVisualEnabled,
      youtubeTracks: audioState.youtubeTracks,
    },
    pomodoro: {
      durations: pomoState.durations,
      autoAdvance: pomoState.autoAdvance,
      chimeStyle: pomoState.chimeStyle,
      pinnedNoteId: pomoState.pinnedNoteId,
      completedFocusCount: pomoState.completedFocusCount,
      cyclesBeforeLongBreak: pomoState.cyclesBeforeLongBreak,
    },
    notes: {
      items: notesState.notes,
      scratchpad: notesState.scratchpad,
    },
    history: {
      // Never export demo records as real progress
      realRecords: historyState.realRecords,
      dailyGoalMinutes: historyState.dailyGoalMinutes,
      dailyNotes: historyState.dailyNotes,
    },
  };

  const json = JSON.stringify(backup, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const fileName = `phong-hoc-nho-backup-${getLocalDateKey()}.json`;

  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);

  return fileName;
}

export function importBackupJson(rawText: string): { ok: true } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, error: 'File JSON không hợp lệ.' };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, error: 'Cấu trúc dữ liệu không hợp lệ.' };
  }

  const data = parsed as Partial<FocusRoomBackup>;
  if (data.app !== 'focus-room') {
    return { ok: false, error: 'File này không phải bản sao lưu của Phòng Học Nhỏ.' };
  }

  const now = Date.now();
  try {
    if (data.theme === 'dark' || data.theme === 'light') {
      useThemeStore.getState().setTheme(data.theme);
    }

    if (data.audio) {
      const mergedChannels = { ...DEFAULT_CHANNELS };
      if (data.audio.channels) {
        (Object.keys(DEFAULT_CHANNELS) as SoundChannelId[]).forEach((id) => {
          const ch = data.audio!.channels![id];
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
          typeof data.audio.masterVolume === 'number'
            ? Math.max(0, Math.min(1, data.audio.masterVolume))
            : 0.65,
        customPresets: Array.isArray(data.audio.customPresets) ? data.audio.customPresets : [],
        rainVisualEnabled:
          typeof data.audio.rainVisualEnabled === 'boolean' ? data.audio.rainVisualEnabled : true,
        youtubeTracks: Array.isArray(data.audio.youtubeTracks)
          ? data.audio.youtubeTracks
          : DEFAULT_YOUTUBE_TRACKS,
        isEngineActive: false,
        playingYoutubeId: null,
      });
    }

    if (data.pomodoro) {
      const durations: PomodoroDurations = {
        ...DEFAULT_DURATIONS,
        ...(data.pomodoro.durations ?? {}),
      };
      usePomodoroStore.setState({
        durations,
        autoAdvance: Boolean(data.pomodoro.autoAdvance),
        chimeStyle: data.pomodoro.chimeStyle ?? 'bowl',
        pinnedNoteId: data.pomodoro.pinnedNoteId ?? null,
        completedFocusCount:
          typeof data.pomodoro.completedFocusCount === 'number'
            ? data.pomodoro.completedFocusCount
            : 0,
        cyclesBeforeLongBreak:
          typeof data.pomodoro.cyclesBeforeLongBreak === 'number' &&
          data.pomodoro.cyclesBeforeLongBreak >= 1
            ? Math.min(8, Math.round(data.pomodoro.cyclesBeforeLongBreak))
            : 4,
        updatedAt: now,
      });
      usePomodoroRuntimeStore.getState().reset();
    }

    if (data.notes) {
      useNotesStore.setState({
        notes: Array.isArray(data.notes.items)
          ? data.notes.items.map((n, idx) => ({
              ...n,
              orderIndex: typeof n.orderIndex === 'number' ? n.orderIndex : idx,
              updatedAt: typeof n.updatedAt === 'number' ? n.updatedAt : now,
            }))
          : [],
        scratchpad: typeof data.notes.scratchpad === 'string' ? data.notes.scratchpad : '',
        scratchpadUpdatedAt: now,
      });
    }

    if (data.history) {
      const realRecords = data.history.realRecords ?? {};
      const recordUpdatedAt: Record<string, number> = {};
      Object.keys(realRecords).forEach((k) => {
        recordUpdatedAt[k] = now;
      });
      const dailyNotes =
        data.history.dailyNotes && typeof data.history.dailyNotes === 'object'
          ? data.history.dailyNotes
          : {};
      Object.keys(dailyNotes).forEach((k) => {
        recordUpdatedAt[k] = now;
      });

      useHistoryStore.setState({
        realRecords,
        recordUpdatedAt,
        dailyGoalMinutes:
          typeof data.history.dailyGoalMinutes === 'number' && data.history.dailyGoalMinutes >= 15
            ? data.history.dailyGoalMinutes
            : 120,
        dailyNotes,
        prefsUpdatedAt: now,
        demoMode: Object.keys(realRecords).length === 0,
      });
    }

    return { ok: true };
  } catch {
    return { ok: false, error: 'Không thể khôi phục dữ liệu từ file này.' };
  }
}
