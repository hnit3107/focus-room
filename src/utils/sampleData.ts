import type { DailyFocusRecord } from '../types';
import { getLastNDays } from './date';

/**
 * Generates realistic 7-day sample focus records ending today so the chart looks warm & useful on first visit.
 */
export function generateSampleHistory(): Record<string, DailyFocusRecord> {
  const days = getLastNDays(7);
  const pattern: DailyFocusRecord[] = [
    { minutes: 75, sessions: 3 },
    { minutes: 100, sessions: 4 },
    { minutes: 50, sessions: 2 },
    { minutes: 125, sessions: 5 },
    { minutes: 90, sessions: 3 },
    { minutes: 150, sessions: 6 },
    { minutes: 65, sessions: 2 },
  ];

  const records: Record<string, DailyFocusRecord> = {};
  days.forEach((key, index) => {
    records[key] = pattern[index];
  });
  return records;
}
