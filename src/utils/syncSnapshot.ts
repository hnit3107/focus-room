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
import { ambientAudioEngine } from '../audio/engine';
import { generateSampleHistory } from './sampleData';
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
    sampleRecords: Record<string, DailyFocusRecord>;
    sampleDismissed: boolean;
    dailyGoalMinutes: number;
    dailyNotes: Record<string, string>;
  };
}

/**
 * Collects ONLY persisted user progress & preferences (never runtime timer ticks or VU meter state).
 */
export function collectCloudSnapshot(): FocusRoomCloudSnapshot {
  const themeState = useThemeStore.getState();
  const audioState = useAudioStore.getState();
  const pomoState = usePomodoroStore.getState();
  const notesState = useNotesStore.getState();
  const historyState = useHistoryStore.getState();

  return {
    version: 2,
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
      realRecords: historyState.realRecords,
      sampleRecords: historyState.sampleRecords,
      sampleDismissed: historyState.sampleDismissed,
      dailyGoalMinutes: historyState.dailyGoalMinutes,
      dailyNotes: historyState.dailyNotes,
    },
  };
}

/**
 * Safely hydrates all 5 client stores from a cloud JSON snapshot.
 * Keeps runtime flags safe (`isEngineActive: false`, timer `idle`).
 */
export function applyCloudSnapshot(raw: unknown): boolean {
  if (!raw || typeof raw !== 'object') return false;
  const data = raw as Partial<FocusRoomCloudSnapshot>;

  const hasKnownSection = Boolean(
    data.theme || data.audio || data.pomodoro || data.notes || data.history,
  );
  if (!hasKnownSection) return false;

  if (data.theme === 'dark' || data.theme === 'light') {
    useThemeStore.setState({ theme: data.theme });
  }

  if (data.audio) {
    const mergedChannels: Record<SoundChannelId, SoundChannelState> = { ...DEFAULT_CHANNELS };
    if (data.audio.channels) {
      ALL_CHANNEL_IDS.forEach((id) => {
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
      mode: 'focus',
      status: 'idle',
      remainingMs: durations.focus * 60_000,
      endTime: null,
      accumulatedFocusMs: 0,
      runStartedAt: null,
      lastNotice: null,
      zenOpen: false,
    });
  }

  if (data.notes) {
    useNotesStore.setState({
      notes: Array.isArray(data.notes.items) ? data.notes.items : [],
      scratchpad: typeof data.notes.scratchpad === 'string' ? data.notes.scratchpad : '',
    });
  }

  if (data.history) {
    useHistoryStore.setState({
      realRecords:
        data.history.realRecords && typeof data.history.realRecords === 'object'
          ? data.history.realRecords
          : {},
      sampleRecords:
        data.history.sampleRecords && typeof data.history.sampleRecords === 'object'
          ? data.history.sampleRecords
          : {},
      sampleDismissed: Boolean(data.history.sampleDismissed),
      dailyGoalMinutes:
        typeof data.history.dailyGoalMinutes === 'number' && data.history.dailyGoalMinutes >= 15
          ? data.history.dailyGoalMinutes
          : 120,
      dailyNotes:
        data.history.dailyNotes && typeof data.history.dailyNotes === 'object'
          ? data.history.dailyNotes
          : {},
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
    mode: 'focus',
    status: 'idle',
    remainingMs: DEFAULT_DURATIONS.focus * 60_000,
    endTime: null,
    accumulatedFocusMs: 0,
    runStartedAt: null,
    lastNotice: null,
    zenOpen: false,
  });

  useNotesStore.setState({
    notes: [],
    scratchpad: '',
  });

  useHistoryStore.setState({
    realRecords: {},
    sampleRecords: generateSampleHistory(),
    sampleDismissed: false,
    dailyGoalMinutes: 120,
    dailyNotes: {},
  });
}
