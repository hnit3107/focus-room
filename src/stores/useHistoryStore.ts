import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { DailyFocusRecord } from '../types';
import { calculateStreak, getLocalDateKey } from '../utils/date';
import { generateSampleHistory } from '../utils/sampleData';

interface HistoryState {
  realRecords: Record<string, DailyFocusRecord>;
  recordUpdatedAt: Record<string, number>;
  dailyNotes: Record<string, string>;
  dailyGoalMinutes: number;
  prefsUpdatedAt: number;
  demoMode: boolean;
  demoDismissed: boolean;

  recordSession: (minutes: number) => void;
  setDemoMode: (enabled: boolean) => void;
  setDailyGoalMinutes: (minutes: number) => void;
  setDailyNote: (dateKey: string, text: string) => void;
}

const STORAGE_KEY = 'focus-room:history';

type HistoryDirtyListener = (event: { dateKeys?: string[]; prefs?: boolean }) => void;
const dirtyListeners = new Set<HistoryDirtyListener>();

export function onHistoryDirty(listener: HistoryDirtyListener): () => void {
  dirtyListeners.add(listener);
  return () => {
    dirtyListeners.delete(listener);
  };
}

function emitDirty(event: { dateKeys?: string[]; prefs?: boolean }) {
  dirtyListeners.forEach((fn) => fn(event));
}

function hasPersistedHistory(): boolean {
  try {
    return typeof window !== 'undefined' && window.localStorage.getItem(STORAGE_KEY) !== null;
  } catch {
    return false;
  }
}

let cachedDemoRecords: Record<string, DailyFocusRecord> | null = null;
export function getDemoRecords(): Record<string, DailyFocusRecord> {
  if (!cachedDemoRecords) {
    cachedDemoRecords = generateSampleHistory();
  }
  return cachedDemoRecords;
}

/**
 * Computes REAL stats strictly from `realRecords`.
 * Demo data is NEVER counted in todayMinutes, streak, or totalSessions!
 */
export function computeHistorySummary(
  realRecords: Record<string, DailyFocusRecord>,
  demoMode: boolean,
) {
  const todayKey = getLocalDateKey();
  const todayMinutes = realRecords[todayKey]?.minutes ?? 0;
  const streak = calculateStreak(realRecords);
  const totalSessions = Object.values(realRecords).reduce(
    (sum, item) => sum + (item.sessions || 0),
    0,
  );
  const chartRecords = demoMode ? getDemoRecords() : realRecords;
  return {
    chartRecords,
    realRecords,
    todayMinutes,
    streak,
    totalSessions,
    demoMode,
  };
}

export const useHistoryStore = create<HistoryState>()(
  persist(
    (set) => ({
      realRecords: {},
      recordUpdatedAt: {},
      dailyNotes: {},
      dailyGoalMinutes: 120,
      prefsUpdatedAt: 0,
      demoMode: !hasPersistedHistory(),
      demoDismissed: false,

      recordSession: (minutes) => {
        const safeMinutes = Math.max(1, Math.round(minutes));
        const todayKey = getLocalDateKey();
        const now = Date.now();
        set((state) => {
          const prev = state.realRecords[todayKey] ?? { minutes: 0, sessions: 0 };
          return {
            realRecords: {
              ...state.realRecords,
              [todayKey]: {
                minutes: prev.minutes + safeMinutes,
                sessions: prev.sessions + 1,
              },
            },
            recordUpdatedAt: {
              ...state.recordUpdatedAt,
              [todayKey]: now,
            },
            // Auto-exit Demo Mode as soon as the user records real study time
            demoMode: false,
            demoDismissed: true,
          };
        });
        emitDirty({ dateKeys: [todayKey] });
      },

      setDemoMode: (enabled) =>
        set({
          demoMode: enabled,
          demoDismissed: !enabled,
        }),

      setDailyGoalMinutes: (minutes) => {
        const now = Date.now();
        set({
          dailyGoalMinutes: Math.max(15, Math.min(600, Math.round(minutes))),
          prefsUpdatedAt: now,
        });
        emitDirty({ prefs: true });
      },

      setDailyNote: (dateKey, text) => {
        const now = Date.now();
        set((state) => {
          const next = { ...state.dailyNotes };
          if (text.trim().length === 0) {
            delete next[dateKey];
          } else {
            next[dateKey] = text;
          }
          return {
            dailyNotes: next,
            recordUpdatedAt: {
              ...state.recordUpdatedAt,
              [dateKey]: now,
            },
          };
        });
        emitDirty({ dateKeys: [dateKey] });
      },
    }),
    {
      name: STORAGE_KEY,
      storage: createJSONStorage(() => localStorage),
      version: 3,
      migrate: (persistedState) => {
        const saved = (persistedState ?? {}) as Partial<HistoryState> & {
          sampleRecords?: Record<string, DailyFocusRecord>;
          sampleDismissed?: boolean;
        };
        const realRecords = saved.realRecords ?? {};
        const hasReal = Object.keys(realRecords).length > 0;
        const demoDismissed = Boolean(saved.demoDismissed ?? saved.sampleDismissed);
        return {
          realRecords,
          recordUpdatedAt: saved.recordUpdatedAt ?? {},
          dailyNotes: saved.dailyNotes ?? {},
          dailyGoalMinutes: saved.dailyGoalMinutes ?? 120,
          prefsUpdatedAt: saved.prefsUpdatedAt ?? 0,
          demoMode:
            typeof saved.demoMode === 'boolean'
              ? saved.demoMode
              : !hasReal && !demoDismissed,
          demoDismissed,
        };
      },
      partialize: (state) => ({
        realRecords: state.realRecords,
        recordUpdatedAt: state.recordUpdatedAt,
        dailyNotes: state.dailyNotes,
        dailyGoalMinutes: state.dailyGoalMinutes,
        prefsUpdatedAt: state.prefsUpdatedAt,
        demoMode: state.demoMode,
        demoDismissed: state.demoDismissed,
      }),
      merge: (persisted, current) => {
        const saved = (persisted ?? {}) as Partial<HistoryState>;
        const realRecords =
          saved.realRecords && typeof saved.realRecords === 'object' ? saved.realRecords : {};
        const hasReal = Object.keys(realRecords).length > 0;
        const demoDismissed = Boolean(saved.demoDismissed);
        return {
          ...current,
          ...saved,
          realRecords,
          recordUpdatedAt:
            saved.recordUpdatedAt && typeof saved.recordUpdatedAt === 'object'
              ? saved.recordUpdatedAt
              : {},
          dailyGoalMinutes:
            typeof saved.dailyGoalMinutes === 'number' && saved.dailyGoalMinutes >= 15
              ? saved.dailyGoalMinutes
              : 120,
          dailyNotes:
            saved.dailyNotes && typeof saved.dailyNotes === 'object' ? saved.dailyNotes : {},
          prefsUpdatedAt: typeof saved.prefsUpdatedAt === 'number' ? saved.prefsUpdatedAt : 0,
          demoMode:
            typeof saved.demoMode === 'boolean' ? saved.demoMode : !hasReal && !demoDismissed,
          demoDismissed,
        };
      },
    },
  ),
);
