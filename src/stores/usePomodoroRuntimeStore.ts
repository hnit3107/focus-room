import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { PomodoroDurations, PomodoroMode, PomodoroStatus } from '../types';
import { ambientAudioEngine } from '../audio/engine';
import { usePomodoroStore, MODE_LABELS } from './usePomodoroStore';
import { useHistoryStore } from './useHistoryStore';
import { useNotesStore } from './useNotesStore';

const RUNTIME_STORAGE_KEY = 'focus-room:pomodoro-runtime';
const FALLBACK_FOCUS_MS = 25 * 60_000;

function modeMs(durations: PomodoroDurations, mode: PomodoroMode): number {
  return Math.max(1, durations[mode]) * 60_000;
}

function trySendBrowserNotification(title: string, body: string) {
  try {
    if (
      typeof window !== 'undefined' &&
      'Notification' in window &&
      Notification.permission === 'granted'
    ) {
      new Notification(title, { body });
    }
  } catch {
    // Ignore notification restrictions
  }
}

interface PomodoroRuntimeState {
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
  start: () => void;
  pause: () => void;
  reset: () => void;
  finishEarly: () => void;
  syncTick: () => void;
  recoverFromReload: () => void;
  stopAlarm: () => void;
  setZenOpen: (open: boolean) => void;
  toggleZen: () => void;
  clearNotice: () => void;
  getElapsedFocusMs: () => number;
  applyRoomTimerSync: (payload: {
    action: 'start' | 'pause' | 'reset';
    mode: PomodoroMode;
    endTime: number | null;
    remainingMs: number;
  }) => void;
}

function completeCurrentSession(
  current: PomodoroRuntimeState,
  now: number,
  set: (partial: Partial<PomodoroRuntimeState>) => void,
) {
  const config = usePomodoroStore.getState();
  ambientAudioEngine.startCompletionAlarm(config.chimeStyle);

  if (current.mode === 'focus') {
    const endRef = current.endTime ?? now;
    const elapsedMs =
      current.accumulatedFocusMs +
      (current.runStartedAt ? Math.max(0, Math.min(now, endRef) - current.runStartedAt) : 0);
    const recordedMinutes = Math.max(
      1,
      Math.round(elapsedMs / 60_000) || config.durations.focus,
    );
    useHistoryStore.getState().recordSession(recordedMinutes);

    let completedGoalNotice = '';
    let nextPinnedId = config.pinnedNoteId;
    if (config.pinnedNoteId) {
      const noteRes = useNotesStore.getState().incrementNoteSession(config.pinnedNoteId);
      if (noteRes.completedGoal) {
        nextPinnedId = null;
        completedGoalNotice = ` Đã xong & gỡ ghim "${noteRes.content}" (${noteRes.total}/${noteRes.total} phiên).`;
      }
    }

    const cycleLen = Math.max(1, config.cyclesBeforeLongBreak);
    const nextCount = config.completedFocusCount + 1;
    const nextBreakMode: PomodoroMode = nextCount % cycleLen === 0 ? 'longBreak' : 'shortBreak';
    const wrappedCount = nextCount % cycleLen;

    usePomodoroStore.setState({
      pinnedNoteId: nextPinnedId,
      completedFocusCount: wrappedCount,
      updatedAt: now,
    });

    const notice = `Hoàn thành phiên tập trung (${recordedMinutes} phút)!${completedGoalNotice}`;
    trySendBrowserNotification('Phòng Học Nhỏ • Hết giờ!', notice);

    if (config.autoAdvance) {
      const nextMs = modeMs(config.durations, nextBreakMode);
      set({
        mode: nextBreakMode,
        status: 'running',
        remainingMs: nextMs,
        endTime: now + nextMs,
        accumulatedFocusMs: 0,
        runStartedAt: null,
        lastNotice: `${notice} Tự chuyển sang ${MODE_LABELS[nextBreakMode].toLowerCase()}.`,
        alarmRinging: true,
        alarmMessage: `Hoàn thành phiên tập trung (${recordedMinutes} phút)!`,
      });
    } else {
      set({
        status: 'idle',
        remainingMs: modeMs(config.durations, current.mode),
        endTime: null,
        accumulatedFocusMs: 0,
        runStartedAt: null,
        lastNotice: `${notice} Đã ghi vào nhật ký.`,
        alarmRinging: true,
        alarmMessage: `Hoàn thành phiên tập trung (${recordedMinutes} phút)!`,
      });
    }
  } else {
    const notice = `Hết giờ ${MODE_LABELS[current.mode].toLowerCase()}!`;
    trySendBrowserNotification('Phòng Học Nhỏ • Hết giờ!', notice);

    if (config.autoAdvance) {
      const nextMs = modeMs(config.durations, 'focus');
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
        remainingMs: modeMs(config.durations, current.mode),
        endTime: null,
        accumulatedFocusMs: 0,
        runStartedAt: null,
        lastNotice: `${notice} Sẵn sàng quay lại tập trung.`,
        alarmRinging: true,
        alarmMessage: notice,
      });
    }
  }
}

/**
 * Runtime-only Pomodoro store.
 * Persists `endTime` + `status` locally in `localStorage` so F5 / reload never
 * loses an active session, and is NEVER subscribed to cloud sync (eliminating
 * full-store JSON serialization on every countdown tick).
 */
export const usePomodoroRuntimeStore = create<PomodoroRuntimeState>()(
  persist(
    (set, get) => ({
      mode: 'focus',
      status: 'idle',
      remainingMs: FALLBACK_FOCUS_MS,
      endTime: null,
      accumulatedFocusMs: 0,
      runStartedAt: null,
      lastNotice: null,
      zenOpen: false,
      alarmRinging: false,
      alarmMessage: null,

      setMode: (mode) => {
        ambientAudioEngine.cancelScheduledCompletionChime();
        if (get().alarmRinging) {
          ambientAudioEngine.stopCompletionAlarm();
        }
        const { durations } = usePomodoroStore.getState();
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

      start: () => {
        ambientAudioEngine.unlock();
        const current = get();
        const config = usePomodoroStore.getState();
        if (current.alarmRinging) {
          ambientAudioEngine.stopCompletionAlarm();
        }
        if (current.status === 'running' && current.endTime && current.endTime > Date.now()) {
          if (current.alarmRinging) {
            set({ alarmRinging: false, alarmMessage: null });
          }
          return;
        }
        const now = Date.now();
        const baseRemaining =
          current.remainingMs > 0 ? current.remainingMs : modeMs(config.durations, current.mode);
        const endTime = now + baseRemaining;

        ambientAudioEngine.scheduleCompletionChimeAt(baseRemaining / 1000, config.chimeStyle);

        set({
          status: 'running',
          remainingMs: baseRemaining,
          endTime,
          runStartedAt: current.mode === 'focus' ? now : null,
          lastNotice: null,
          alarmRinging: false,
          alarmMessage: null,
        });
      },

      pause: () => {
        ambientAudioEngine.cancelScheduledCompletionChime();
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
        ambientAudioEngine.cancelScheduledCompletionChime();
        if (get().alarmRinging) {
          ambientAudioEngine.stopCompletionAlarm();
        }
        const { durations } = usePomodoroStore.getState();
        const { mode } = get();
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

        ambientAudioEngine.cancelScheduledCompletionChime();
        if (current.alarmRinging) {
          ambientAudioEngine.stopCompletionAlarm();
        }

        const config = usePomodoroStore.getState();
        const recordedMinutes = Math.max(1, Math.floor(elapsedMs / 60_000));
        useHistoryStore.getState().recordSession(recordedMinutes);

        let completedGoalNotice = '';
        let nextPinnedId = config.pinnedNoteId;
        if (config.pinnedNoteId) {
          const noteRes = useNotesStore.getState().incrementNoteSession(config.pinnedNoteId);
          if (noteRes.completedGoal) {
            nextPinnedId = null;
            completedGoalNotice = ` Đã xong & gỡ ghim "${noteRes.content}" (${noteRes.total}/${noteRes.total} phiên).`;
          }
        }
        ambientAudioEngine.playCompletionChime(config.chimeStyle);

        const cycleLen = Math.max(1, config.cyclesBeforeLongBreak);
        usePomodoroStore.setState({
          pinnedNoteId: nextPinnedId,
          completedFocusCount: (config.completedFocusCount + 1) % cycleLen,
          updatedAt: Date.now(),
        });

        set({
          status: 'idle',
          remainingMs: modeMs(config.durations, 'focus'),
          endTime: null,
          accumulatedFocusMs: 0,
          runStartedAt: null,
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
        completeCurrentSession(current, now, set);
      },

      recoverFromReload: () => {
        const current = get();
        const config = usePomodoroStore.getState();

        if (current.status === 'running' && current.endTime !== null) {
          const now = Date.now();
          const remaining = current.endTime - now;
          if (remaining > 0) {
            set({ remainingMs: remaining });
            ambientAudioEngine.scheduleCompletionChimeAt(remaining / 1000, config.chimeStyle);
          } else {
            completeCurrentSession(current, now, set);
          }
          return;
        }

        if (current.status === 'idle') {
          set({ remainingMs: modeMs(config.durations, current.mode) });
        }
      },

      stopAlarm: () => {
        ambientAudioEngine.stopCompletionAlarm();
        set({ alarmRinging: false, alarmMessage: null });
      },

      setZenOpen: (open) => set({ zenOpen: open }),

      toggleZen: () => set((state) => ({ zenOpen: !state.zenOpen })),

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

      applyRoomTimerSync: ({ action, mode, endTime, remainingMs }) => {
        const config = usePomodoroStore.getState();
        ambientAudioEngine.cancelScheduledCompletionChime();
        if (get().alarmRinging) {
          ambientAudioEngine.stopCompletionAlarm();
        }
        const now = Date.now();

        if (action === 'start' && endTime && endTime > now) {
          const left = Math.max(1000, endTime - now);
          ambientAudioEngine.unlock();
          ambientAudioEngine.scheduleCompletionChimeAt(left / 1000, config.chimeStyle);
          set({
            mode,
            status: 'running',
            endTime,
            remainingMs: left,
            accumulatedFocusMs: 0,
            runStartedAt: mode === 'focus' ? now : null,
            alarmRinging: false,
            alarmMessage: null,
          });
        } else if (action === 'pause') {
          set({
            mode,
            status: 'paused',
            endTime: null,
            remainingMs: Math.max(0, remainingMs),
            runStartedAt: null,
            alarmRinging: false,
            alarmMessage: null,
          });
        } else if (action === 'reset') {
          set({
            mode,
            status: 'idle',
            endTime: null,
            remainingMs: modeMs(config.durations, mode),
            accumulatedFocusMs: 0,
            runStartedAt: null,
            alarmRinging: false,
            alarmMessage: null,
          });
        }
      },
    }),
    {
      name: RUNTIME_STORAGE_KEY,
      storage: createJSONStorage(() => localStorage),
      version: 1,
      migrate: (persisted) => persisted as Partial<PomodoroRuntimeState>,
      partialize: (state) => ({
        mode: state.mode,
        status: state.status,
        remainingMs: state.remainingMs,
        endTime: state.endTime,
        accumulatedFocusMs: state.accumulatedFocusMs,
        runStartedAt: state.runStartedAt,
      }),
      merge: (persisted, current) => {
        const saved = (persisted ?? {}) as Partial<PomodoroRuntimeState>;
        return {
          ...current,
          mode:
            saved.mode === 'focus' || saved.mode === 'shortBreak' || saved.mode === 'longBreak'
              ? saved.mode
              : 'focus',
          status:
            saved.status === 'running' || saved.status === 'paused' || saved.status === 'idle'
              ? saved.status
              : 'idle',
          remainingMs:
            typeof saved.remainingMs === 'number' && saved.remainingMs >= 0
              ? saved.remainingMs
              : current.remainingMs,
          endTime: typeof saved.endTime === 'number' ? saved.endTime : null,
          accumulatedFocusMs:
            typeof saved.accumulatedFocusMs === 'number' && saved.accumulatedFocusMs >= 0
              ? saved.accumulatedFocusMs
              : 0,
          runStartedAt: typeof saved.runStartedAt === 'number' ? saved.runStartedAt : null,
          zenOpen: false,
          alarmRinging: false,
          alarmMessage: null,
          lastNotice: null,
        };
      },
    },
  ),
);
