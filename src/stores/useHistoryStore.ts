import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { DailyFocusRecord } from '../types';
import { calculateStreak, getLocalDateKey } from '../utils/date';
import { generateSampleHistory } from '../utils/sampleData';

interface HistoryState {
  realRecords: Record<string, DailyFocusRecord>;
  sampleRecords: Record<string, DailyFocusRecord>;
  sampleDismissed: boolean;
  dailyGoalMinutes: number;
  dailyNotes: Record<string, string>;

  recordSession: (minutes: number) => void;
  clearSampleData: () => void;
  restoreSampleData: () => void;
  setDailyGoalMinutes: (minutes: number) => void;
  setDailyNote: (dateKey: string, text: string) => void;
}

const STORAGE_KEY = 'focus-room:history';

function hasPersistedHistory(): boolean {
  try {
    return typeof window !== 'undefined' && window.localStorage.getItem(STORAGE_KEY) !== null;
  } catch {
    return false;
  }
}

export function mergeFocusRecords(
  realRecords: Record<string, DailyFocusRecord>,
  sampleRecords: Record<string, DailyFocusRecord>,
): Record<string, DailyFocusRecord> {
  const merged: Record<string, DailyFocusRecord> = {};
  const keys = new Set([...Object.keys(sampleRecords), ...Object.keys(realRecords)]);
  keys.forEach((key) => {
    const r = realRecords[key];
    const s = sampleRecords[key];
    merged[key] = {
      minutes: (r?.minutes ?? 0) + (s?.minutes ?? 0),
      sessions: (r?.sessions ?? 0) + (s?.sessions ?? 0),
    };
  });
  return merged;
}

export function computeHistorySummary(
  realRecords: Record<string, DailyFocusRecord>,
  sampleRecords: Record<string, DailyFocusRecord>,
) {
  const merged = mergeFocusRecords(realRecords, sampleRecords);
  const todayKey = getLocalDateKey();
  const todayMinutes = merged[todayKey]?.minutes ?? 0;
  const streak = calculateStreak(merged);
  const totalSessions = Object.values(merged).reduce((sum, item) => sum + (item.sessions || 0), 0);
  const hasSampleData = Object.keys(sampleRecords).length > 0;
  return { merged, todayMinutes, streak, totalSessions, hasSampleData };
}

export const useHistoryStore = create<HistoryState>()(
  persist(
    (set) => ({
      realRecords: {},
      sampleRecords: hasPersistedHistory() ? {} : generateSampleHistory(),
      sampleDismissed: false,
      dailyGoalMinutes: 120,
      dailyNotes: {},

      recordSession: (minutes) => {
        const safeMinutes = Math.max(1, Math.round(minutes));
        const todayKey = getLocalDateKey();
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
          };
        });
      },

      clearSampleData: () =>
        set({
          sampleRecords: {},
          sampleDismissed: true,
        }),

      restoreSampleData: () =>
        set({
          sampleRecords: generateSampleHistory(),
          sampleDismissed: false,
        }),

      setDailyGoalMinutes: (minutes) =>
        set({
          dailyGoalMinutes: Math.max(15, Math.min(600, Math.round(minutes))),
        }),

      setDailyNote: (dateKey, text) =>
        set((state) => {
          const next = { ...state.dailyNotes };
          if (text.trim().length === 0) {
            delete next[dateKey];
          } else {
            next[dateKey] = text;
          }
          return { dailyNotes: next };
        }),
    }),
    {
      name: STORAGE_KEY,
      storage: createJSONStorage(() => localStorage),
      version: 2,
      migrate: (persistedState) => persistedState as Partial<HistoryState>,
      partialize: (state) => ({
        realRecords: state.realRecords,
        sampleRecords: state.sampleRecords,
        sampleDismissed: state.sampleDismissed,
        dailyGoalMinutes: state.dailyGoalMinutes,
        dailyNotes: state.dailyNotes,
      }),
      merge: (persisted, current) => {
        const saved = (persisted ?? {}) as Partial<HistoryState>;
        return {
          ...current,
          ...saved,
          realRecords: saved.realRecords ?? {},
          sampleRecords: saved.sampleRecords ?? {},
          dailyGoalMinutes:
            typeof saved.dailyGoalMinutes === 'number' && saved.dailyGoalMinutes >= 15
              ? saved.dailyGoalMinutes
              : 120,
          dailyNotes: saved.dailyNotes && typeof saved.dailyNotes === 'object' ? saved.dailyNotes : {},
        };
      },
    },
  ),
);
