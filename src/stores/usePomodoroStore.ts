import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { ChimeStyle, PomodoroDurations, PomodoroMode, PomodoroStatus } from '../types';
import { ambientAudioEngine } from '../audio/engine';
import { useHistoryStore } from './useHistoryStore';
import { useNotesStore } from './useNotesStore';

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

interface PomodoroState {
  durations: PomodoroDurations;
  pinnedNoteId: string | null;
  autoAdvance: boolean;
  chimeStyle: ChimeStyle;
  completedFocusCount: number;
  cyclesBeforeLongBreak: number;

  // Runtime state
  mode: PomodoroMode;
  status: PomodoroStatus;
  remainingMs: number;
  endTime: number | null;
  accumulatedFocusMs: number;
  runStartedAt: number | null;
  lastNotice: string | null;
  zenOpen: boolean;
  alarmRinging: boolean;
  alarmMessage: string | null;

  setMode: (mode: PomodoroMode) => void;
  setDuration: (mode: PomodoroMode, minutes: number) => void;
  setCyclesBeforeLongBreak: (count: number) => void;
  setCompletedFocusCount: (count: number) => void;
  setAutoAdvance: (value: boolean) => void;
  setChimeStyle: (style: ChimeStyle) => void;
  previewChime: (style: ChimeStyle) => void;
  stopAlarm: () => void;
  setZenOpen: (open: boolean) => void;
  toggleZen: () => void;
  start: () => void;
  pause: () => void;
  reset: () => void;
  finishEarly: () => void;
  syncTick: () => void;
  setPinnedNoteId: (id: string | null) => void;
  togglePinNote: (id: string) => void;
  clearNotice: () => void;
  getElapsedFocusMs: () => number;
}

const STORAGE_KEY = 'focus-room:pomodoro';

function modeMs(durations: PomodoroDurations, mode: PomodoroMode): number {
  return Math.max(1, durations[mode]) * 60_000;
}

function trySendBrowserNotification(title: string, body: string) {
  try {
    if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
      new Notification(title, { body });
    }
  } catch {
    // Ignore notification restrictions
  }
}

export const usePomodoroStore = create<PomodoroState>()(
  persist(
    (set, get) => ({
      durations: DEFAULT_DURATIONS,
      pinnedNoteId: null,
      autoAdvance: false,
      chimeStyle: 'bowl',
      completedFocusCount: 0,
      cyclesBeforeLongBreak: 4,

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

      setMode: (mode) => {
        if (get().alarmRinging) {
          ambientAudioEngine.stopCompletionAlarm();
        }
        const { durations } = get();
        set({
          mode,
          status: 'idle',
          remainingMs: modeMs(durations, mode),
          endTime: null,
          accumulatedFocusMs: 0,
          runStartedAt: null,
          lastNotice: null,
          alarmRinging: false,
          alarmMessage: null,
        });
      },

      setDuration: (mode, minutes) => {
        const clamped = Math.max(1, Math.min(120, Math.round(minutes)));
        const current = get();
        const nextDurations: PomodoroDurations = {
          ...current.durations,
          [mode]: clamped,
        };
        const shouldUpdateRemaining = current.mode === mode && current.status === 'idle';
        set({
          durations: nextDurations,
          remainingMs: shouldUpdateRemaining ? clamped * 60_000 : current.remainingMs,
        });
      },

      setCyclesBeforeLongBreak: (count) => {
        const clamped = Math.max(1, Math.min(8, Math.round(count)));
        set((state) => ({
          cyclesBeforeLongBreak: clamped,
          completedFocusCount: Math.min(state.completedFocusCount, clamped - 1),
        }));
      },

      setCompletedFocusCount: (count) => {
        const max = get().cyclesBeforeLongBreak;
        const clamped = Math.max(0, Math.min(max, Math.round(count)));
        set({ completedFocusCount: clamped });
      },

      setAutoAdvance: (value) => set({ autoAdvance: value }),

      setChimeStyle: (style) => set({ chimeStyle: style }),

      previewChime: (style) => {
        if (get().alarmRinging) {
          ambientAudioEngine.stopCompletionAlarm();
          set({ alarmRinging: false, alarmMessage: null });
        }
        ambientAudioEngine.playCompletionChime(style);
      },

      stopAlarm: () => {
        ambientAudioEngine.stopCompletionAlarm();
        set({ alarmRinging: false, alarmMessage: null });
      },

      setZenOpen: (open) => set({ zenOpen: open }),

      toggleZen: () => set((state) => ({ zenOpen: !state.zenOpen })),

      start: () => {
        ambientAudioEngine.unlock();
        const current = get();
        if (current.alarmRinging) {
          ambientAudioEngine.stopCompletionAlarm();
        }
        if (current.status === 'running') {
          if (current.alarmRinging) {
            set({ alarmRinging: false, alarmMessage: null });
          }
          return;
        }
        const now = Date.now();
        const baseRemaining =
          current.remainingMs > 0 ? current.remainingMs : modeMs(current.durations, current.mode);
        set({
          status: 'running',
          remainingMs: baseRemaining,
          endTime: now + baseRemaining,
          runStartedAt: current.mode === 'focus' ? now : null,
          lastNotice: null,
          alarmRinging: false,
          alarmMessage: null,
        });
      },

      pause: () => {
        const current = get();
        if (current.status !== 'running') return;
        const now = Date.now();
        const remaining = current.endTime ? Math.max(0, current.endTime - now) : current.remainingMs;
        const addedFocus =
          current.mode === 'focus' && current.runStartedAt
            ? Math.max(0, now - current.runStartedAt)
            : 0;
        set({
          status: 'paused',
          remainingMs: remaining,
          endTime: null,
          accumulatedFocusMs: current.accumulatedFocusMs + addedFocus,
          runStartedAt: null,
        });
      },

      reset: () => {
        if (get().alarmRinging) {
          ambientAudioEngine.stopCompletionAlarm();
        }
        const { durations, mode } = get();
        set({
          status: 'idle',
          remainingMs: modeMs(durations, mode),
          endTime: null,
          accumulatedFocusMs: 0,
          runStartedAt: null,
          alarmRinging: false,
          alarmMessage: null,
        });
      },

      finishEarly: () => {
        const current = get();
        if (current.mode !== 'focus') return;
        const elapsedMs = current.getElapsedFocusMs();
        if (elapsedMs < 60_000) return;
        if (current.alarmRinging) {
          ambientAudioEngine.stopCompletionAlarm();
        }

        const recordedMinutes = Math.max(1, Math.floor(elapsedMs / 60_000));
        useHistoryStore.getState().recordSession(recordedMinutes);
        let completedGoalNotice = '';
        let nextPinnedId = current.pinnedNoteId;
        if (current.pinnedNoteId) {
          const noteRes = useNotesStore.getState().incrementNoteSession(current.pinnedNoteId);
          if (noteRes.completedGoal) {
            nextPinnedId = null;
            completedGoalNotice = ` Đã xong & gỡ ghim "${noteRes.content}" (${noteRes.total}/${noteRes.total} phiên).`;
          }
        }
        ambientAudioEngine.playCompletionChime(current.chimeStyle);

        const cycleLen = Math.max(1, current.cyclesBeforeLongBreak);
        set({
          status: 'idle',
          remainingMs: modeMs(current.durations, 'focus'),
          endTime: null,
          accumulatedFocusMs: 0,
          runStartedAt: null,
          pinnedNoteId: nextPinnedId,
          completedFocusCount: (current.completedFocusCount + 1) % cycleLen,
          lastNotice: `Đã lưu ${recordedMinutes} phút tập trung vào nhật ký.${completedGoalNotice}`,
          alarmRinging: false,
          alarmMessage: null,
        });
      },

      syncTick: () => {
        const current = get();
        if (current.status !== 'running' || current.endTime === null) return;
        const now = Date.now();
        const remaining = Math.max(0, current.endTime - now);

        if (remaining > 0) {
          set({ remainingMs: remaining });
          return;
        }

        ambientAudioEngine.startCompletionAlarm(current.chimeStyle);

        if (current.mode === 'focus') {
          const elapsedMs =
            current.accumulatedFocusMs +
            (current.runStartedAt ? Math.max(0, Math.min(now, current.endTime) - current.runStartedAt) : 0);
          const recordedMinutes = Math.max(1, Math.round(elapsedMs / 60_000) || current.durations.focus);
          useHistoryStore.getState().recordSession(recordedMinutes);
          let completedGoalNotice = '';
          let nextPinnedId = current.pinnedNoteId;
          if (current.pinnedNoteId) {
            const noteRes = useNotesStore.getState().incrementNoteSession(current.pinnedNoteId);
            if (noteRes.completedGoal) {
              nextPinnedId = null;
              completedGoalNotice = ` Đã xong & gỡ ghim "${noteRes.content}" (${noteRes.total}/${noteRes.total} phiên).`;
            }
          }

          const cycleLen = Math.max(1, current.cyclesBeforeLongBreak);
          const nextCount = current.completedFocusCount + 1;
          const nextBreakMode: PomodoroMode = nextCount % cycleLen === 0 ? 'longBreak' : 'shortBreak';
          const wrappedCount = nextCount % cycleLen;
          const notice = `Hoàn thành phiên tập trung (${recordedMinutes} phút)!${completedGoalNotice}`;
          trySendBrowserNotification('Phòng Học Nhỏ • Hết giờ!', notice);

          if (current.autoAdvance) {
            const nextMs = modeMs(current.durations, nextBreakMode);
            set({
              mode: nextBreakMode,
              status: 'running',
              remainingMs: nextMs,
              endTime: now + nextMs,
              accumulatedFocusMs: 0,
              runStartedAt: null,
              pinnedNoteId: nextPinnedId,
              completedFocusCount: wrappedCount,
              lastNotice: `${notice} Tự chuyển sang ${MODE_LABELS[nextBreakMode].toLowerCase()}.`,
              alarmRinging: true,
              alarmMessage: `Hoàn thành phiên tập trung (${recordedMinutes} phút)!`,
            });
          } else {
            set({
              status: 'idle',
              remainingMs: modeMs(current.durations, current.mode),
              endTime: null,
              accumulatedFocusMs: 0,
              runStartedAt: null,
              pinnedNoteId: nextPinnedId,
              completedFocusCount: wrappedCount,
              lastNotice: `${notice} Đã ghi vào nhật ký.`,
              alarmRinging: true,
              alarmMessage: `Hoàn thành phiên tập trung (${recordedMinutes} phút)!`,
            });
          }
        } else {
          const notice = `Hết giờ ${MODE_LABELS[current.mode].toLowerCase()}!`;
          trySendBrowserNotification('Phòng Học Nhỏ • Hết giờ!', notice);

          if (current.autoAdvance) {
            const nextMs = modeMs(current.durations, 'focus');
            set({
              mode: 'focus',
              status: 'running',
              remainingMs: nextMs,
              endTime: now + nextMs,
              accumulatedFocusMs: 0,
              runStartedAt: now,
              lastNotice: `${notice} Tự bắt đầu phiên tập trung mới.`,
              alarmRinging: true,
              alarmMessage: notice,
            });
          } else {
            set({
              status: 'idle',
              remainingMs: modeMs(current.durations, current.mode),
              endTime: null,
              accumulatedFocusMs: 0,
              runStartedAt: null,
              lastNotice: `${notice} Sẵn sàng quay lại tập trung.`,
              alarmRinging: true,
              alarmMessage: notice,
            });
          }
        }
      },

      setPinnedNoteId: (id) => set({ pinnedNoteId: id }),

      togglePinNote: (id) =>
        set((state) => ({
          pinnedNoteId: state.pinnedNoteId === id ? null : id,
        })),

      clearNotice: () => set({ lastNotice: null }),

      getElapsedFocusMs: () => {
        const current = get();
        if (current.mode !== 'focus') return 0;
        const active =
          current.status === 'running' && current.runStartedAt
            ? Math.max(0, Date.now() - current.runStartedAt)
            : 0;
        return current.accumulatedFocusMs + active;
      },
    }),
    {
      name: STORAGE_KEY,
      storage: createJSONStorage(() => localStorage),
      version: 2,
      migrate: (persistedState) => persistedState as Partial<PomodoroState>,
      partialize: (state) => ({
        durations: state.durations,
        pinnedNoteId: state.pinnedNoteId,
        autoAdvance: state.autoAdvance,
        chimeStyle: state.chimeStyle,
        completedFocusCount: state.completedFocusCount,
        cyclesBeforeLongBreak: state.cyclesBeforeLongBreak,
      }),
      merge: (persisted, current) => {
        const saved = (persisted ?? {}) as Partial<PomodoroState>;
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
          remainingMs: modeMs(durations, current.mode),
          zenOpen: false,
          alarmRinging: false,
          alarmMessage: null,
        };
      },
    },
  ),
);
