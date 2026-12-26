import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { ChimeStyle, PomodoroDurations, PomodoroMode } from '../types';
import { ambientAudioEngine } from '../audio/engine';
import { usePomodoroRuntimeStore } from './usePomodoroRuntimeStore';

export const DEFAULT_DURATIONS: PomodoroDurations = {
  focus: 25,
  shortBreak: 5,
  longBreak: 15,
};

export const MODE_LABELS: Record<PomodoroMode, string> = {
  focus: 'Tập trung',
  shortBreak: 'Nghỉ ngắn',
  longBreak: 'Nghỉ dài',
};

export const CHIME_LABELS: Record<ChimeStyle, string> = {
  bowl: 'Bát đồng',
  piano: 'Piano êm',
  wood: 'Gỗ ấm',
};

interface PomodoroConfigState {
  durations: PomodoroDurations;
  pinnedNoteId: string | null;
  autoAdvance: boolean;
  chimeStyle: ChimeStyle;
  completedFocusCount: number;
  cyclesBeforeLongBreak: number;
  updatedAt: number;

  setDuration: (mode: PomodoroMode, minutes: number) => void;
  setCyclesBeforeLongBreak: (count: number) => void;
  setCompletedFocusCount: (count: number) => void;
  setAutoAdvance: (value: boolean) => void;
  setChimeStyle: (style: ChimeStyle) => void;
  previewChime: (style: ChimeStyle) => void;
  setPinnedNoteId: (id: string | null) => void;
  togglePinNote: (id: string) => void;
  resetDefaults: () => void;
}

const STORAGE_KEY = 'focus-room:pomodoro';

export const usePomodoroStore = create<PomodoroConfigState>()(
  persist(
    (set, get) => ({
      durations: DEFAULT_DURATIONS,
      pinnedNoteId: null,
      autoAdvance: false,
      chimeStyle: 'bowl',
      completedFocusCount: 0,
      cyclesBeforeLongBreak: 4,
      updatedAt: 0,

      setDuration: (mode, minutes) => {
        const clamped = Math.max(1, Math.min(120, Math.round(minutes)));
        const current = get();
        const nextDurations: PomodoroDurations = {
          ...current.durations,
          [mode]: clamped,
        };
        set({
          durations: nextDurations,
          updatedAt: Date.now(),
        });

        const runtime = usePomodoroRuntimeStore.getState();
        if (runtime.mode === mode && runtime.status === 'idle') {
          usePomodoroRuntimeStore.setState({ remainingMs: clamped * 60_000 });
        }
      },

      setCyclesBeforeLongBreak: (count) => {
        const clamped = Math.max(1, Math.min(8, Math.round(count)));
        set((state) => ({
          cyclesBeforeLongBreak: clamped,
          completedFocusCount: Math.min(state.completedFocusCount, clamped - 1),
          updatedAt: Date.now(),
        }));
      },

      setCompletedFocusCount: (count) => {
        const max = get().cyclesBeforeLongBreak;
        const clamped = Math.max(0, Math.min(max, Math.round(count)));
        set({ completedFocusCount: clamped, updatedAt: Date.now() });
      },

      setAutoAdvance: (value) => set({ autoAdvance: value, updatedAt: Date.now() }),

      setChimeStyle: (style) => set({ chimeStyle: style, updatedAt: Date.now() }),

      previewChime: (style) => {
        const runtime = usePomodoroRuntimeStore.getState();
        if (runtime.alarmRinging) {
          runtime.stopAlarm();
        }
        ambientAudioEngine.playCompletionChime(style);
      },

      setPinnedNoteId: (id) => set({ pinnedNoteId: id, updatedAt: Date.now() }),

      togglePinNote: (id) =>
        set((state) => ({
          pinnedNoteId: state.pinnedNoteId === id ? null : id,
          updatedAt: Date.now(),
        })),

      resetDefaults: () => {
        set({
          durations: { ...DEFAULT_DURATIONS },
          cyclesBeforeLongBreak: 4,
          completedFocusCount: 0,
          updatedAt: Date.now(),
        });
        const runtime = usePomodoroRuntimeStore.getState();
        if (runtime.status === 'idle') {
          usePomodoroRuntimeStore.setState({
            remainingMs: DEFAULT_DURATIONS[runtime.mode] * 60_000,
          });
        }
      },
    }),
    {
      name: STORAGE_KEY,
      storage: createJSONStorage(() => localStorage),
      version: 3,
      migrate: (persistedState) => persistedState as Partial<PomodoroConfigState>,
      partialize: (state) => ({
        durations: state.durations,
        pinnedNoteId: state.pinnedNoteId,
        autoAdvance: state.autoAdvance,
        chimeStyle: state.chimeStyle,
        completedFocusCount: state.completedFocusCount,
        cyclesBeforeLongBreak: state.cyclesBeforeLongBreak,
        updatedAt: state.updatedAt,
      }),
      merge: (persisted, current) => {
        const saved = (persisted ?? {}) as Partial<PomodoroConfigState>;
        const durations = {
          ...DEFAULT_DURATIONS,
          ...(saved.durations ?? {}),
        };
        const cyclesBeforeLongBreak =
          typeof saved.cyclesBeforeLongBreak === 'number' && saved.cyclesBeforeLongBreak >= 1
            ? Math.min(8, Math.round(saved.cyclesBeforeLongBreak))
            : 4;
        return {
          ...current,
          ...saved,
          durations,
          autoAdvance: Boolean(saved.autoAdvance),
          chimeStyle: saved.chimeStyle ?? 'bowl',
          cyclesBeforeLongBreak,
          completedFocusCount:
            typeof saved.completedFocusCount === 'number'
              ? Math.min(cyclesBeforeLongBreak, Math.max(0, saved.completedFocusCount))
              : 0,
          updatedAt: typeof saved.updatedAt === 'number' ? saved.updatedAt : 0,
        };
      },
    },
  ),
);
