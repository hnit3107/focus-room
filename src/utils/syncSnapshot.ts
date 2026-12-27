import { useThemeStore } from '../stores/useThemeStore';
import { DEFAULT_CHANNELS, DEFAULT_YOUTUBE_TRACKS, useAudioStore } from '../stores/useAudioStore';
import { DEFAULT_DURATIONS, usePomodoroStore } from '../stores/usePomodoroStore';
import { usePomodoroRuntimeStore } from '../stores/usePomodoroRuntimeStore';
import { useNotesStore } from '../stores/useNotesStore';
import { useHistoryStore } from '../stores/useHistoryStore';
import { ambientAudioEngine } from '../audio/engine';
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

export interface FocusRoomCloudSnapshot {
  version: 2;
  theme: ThemeMode;
  audio: {
    channels: Record<SoundChannelId, SoundChannelState>;
    masterVolume: number;
    customPresets: CustomSoundPreset[];
    rainVisualEnabled: boolean;
    youtubeTracks?: YoutubeTrack[];
  };
  pomodoro: {
    durations: PomodoroDurations;
    autoAdvance: boolean;
    chimeStyle: ChimeStyle;
    pinnedNoteId: string | null;
    completedFocusCount: number;
    cyclesBeforeLongBreak?: number;
  };
  notes: {
    items: StickyNote[];
    scratchpad: string;
  };
  history: {
    realRecords: Record<string, DailyFocusRecord>;
    dailyGoalMinutes: number;
    dailyNotes: Record<string, string>;
  };
}

/**
 * Applies legacy `user_focus_data` JSON snapshot (used only for one-time migration
 * into the new normalized per-record Supabase tables). Demo data is never migrated.
 */
export function applyCloudSnapshot(raw: unknown): boolean {
  if (!raw || typeof raw !== 'object') return false;
  const data = raw as Partial<FocusRoomCloudSnapshot>;
  const now = Date.now();

  const hasKnownSection = Boolean(
    data.theme || data.audio || data.pomodoro || data.notes || data.history,
  );
  if (!hasKnownSection) return false;

  if (data.theme === 'dark' || data.theme === 'light') {
    useThemeStore.setState({ theme: data.theme, updatedAt: now });
  }

  if (data.audio) {
    const mergedChannels: Record<SoundChannelId, SoundChannelState> = { ...DEFAULT_CHANNELS };
    if (data.audio.channels) {
      (Object.keys(DEFAULT_CHANNELS) as SoundChannelId[]).forEach((id) => {
        const ch = data.audio!.channels?.[id];
        if (ch && typeof ch.volume === 'number') {
          mergedChannels[id] = {
            enabled: Boolean(ch.enabled),
            volume: Math.max(0, Math.min(1, ch.volume)),
          };
        }
      });
    }
    const nextAudio = {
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
      isMuted: false,
      activePreset: null,
      sleepEndTime: null,
      sleepMinutes: null,
      playingYoutubeId: null,
      quickPlayTrack: null,
    };
    useAudioStore.setState(nextAudio);
    ambientAudioEngine.sync({
      channels: nextAudio.channels,
      masterVolume: nextAudio.masterVolume,
      isMuted: true,
      engineActive: false,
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
  }

  if (data.notes) {
    const items = Array.isArray(data.notes.items)
      ? data.notes.items.map((n, idx) => ({
          ...n,
          orderIndex: typeof n.orderIndex === 'number' ? n.orderIndex : idx,
        }))
      : [];
    useNotesStore.setState({
      notes: items,
      scratchpad: typeof data.notes.scratchpad === 'string' ? data.notes.scratchpad : '',
      scratchpadUpdatedAt: now,
    });
  }

  if (data.history) {
    const realRecords =
      data.history.realRecords && typeof data.history.realRecords === 'object'
        ? data.history.realRecords
        : {};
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

  return true;
}

/**
 * Resets local stores on sign-out so two accounts on the same browser never see or merge each other's data.
 */
export function resetLocalStoresForSignOut(): void {
  const cleanAudio = {
    channels: { ...DEFAULT_CHANNELS },
    masterVolume: 0.65,
    isMuted: false,
    activePreset: null,
    customPresets: [] as CustomSoundPreset[],
    rainVisualEnabled: true,
    youtubeTracks: DEFAULT_YOUTUBE_TRACKS,
    isEngineActive: false,
    sleepEndTime: null,
    sleepMinutes: null,
    playingYoutubeId: null,
    quickPlayTrack: null,
  };
  useAudioStore.setState(cleanAudio);
  ambientAudioEngine.sync({
    channels: cleanAudio.channels,
    masterVolume: cleanAudio.masterVolume,
    isMuted: true,
    engineActive: false,
  });

  usePomodoroStore.setState({
    durations: { ...DEFAULT_DURATIONS },
    pinnedNoteId: null,
    autoAdvance: false,
    chimeStyle: 'bowl',
    completedFocusCount: 0,
    cyclesBeforeLongBreak: 4,
    updatedAt: 0,
  });

  ambientAudioEngine.cancelScheduledCompletionChime();
  ambientAudioEngine.stopCompletionAlarm();
  usePomodoroRuntimeStore.setState({
    mode: 'focus',
    status: 'idle',
    remainingMs: DEFAULT_DURATIONS.focus * 60_000,
    endTime: null,
    accumulatedFocusMs: 0,
    runStartedAt: null,
    lastNotice: null,
    zenOpen: false,
    alarmRinging: false,
    alarmMessage: null,
  });

  useNotesStore.setState({
    notes: [],
    deletedNotes: {},
    scratchpad: '',
    scratchpadUpdatedAt: 0,
  });

  useHistoryStore.setState({
    realRecords: {},
    recordUpdatedAt: {},
    dailyGoalMinutes: 120,
    dailyNotes: {},
    prefsUpdatedAt: 0,
    demoMode: true,
    demoDismissed: false,
  });
}
