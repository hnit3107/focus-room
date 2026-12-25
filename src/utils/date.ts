import type { DailyFocusRecord } from '../types';

/** Returns YYYY-MM-DD in the user's local timezone */
export function getLocalDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function parseLocalDateKey(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** Returns ordered array of local date keys ending today (oldest -> newest) */
export function getLastNDays(days: number, anchor: Date = new Date()): string[] {
  const result: string[] = [];
  for (let i = days - 1; i >= 0; i -= 1) {
    const d = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate() - i);
    result.push(getLocalDateKey(d));
  }
  return result;
}

const WEEKDAY_SHORT_VI = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
const WEEKDAY_FULL_VI = [
  'Chủ nhật',
  'Thứ hai',
  'Thứ ba',
  'Thứ tư',
  'Thứ năm',
  'Thứ sáu',
  'Thứ bảy',
];

export function formatShortWeekdayVi(dateKey: string): string {
  const d = parseLocalDateKey(dateKey);
  return WEEKDAY_SHORT_VI[d.getDay()];
}

export function formatDayMonth(dateKey: string): string {
  const d = parseLocalDateKey(dateKey);
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  return `${day}/${month}`;
}

export function formatFullDateVi(dateKey: string): string {
  const todayKey = getLocalDateKey();
  const d = parseLocalDateKey(dateKey);
  const label = `${WEEKDAY_FULL_VI[d.getDay()]}, ${formatDayMonth(dateKey)}`;
  return dateKey === todayKey ? `Hôm nay (${formatDayMonth(dateKey)})` : label;
}

export function formatMonthYearVi(year: number, monthIndex: number): string {
  return `Tháng ${monthIndex + 1}, ${year}`;
}

export interface CalendarCell {
  dateKey: string;
  dayNumber: number;
  inCurrentMonth: boolean;
  isToday: boolean;
}

/**
 * Generates a Mon–Sun aligned calendar grid (35 or 42 cells) for a given month.
 */
export function getMonthCalendarGrid(year: number, monthIndex: number): CalendarCell[] {
  const todayKey = getLocalDateKey();
  const firstOfMonth = new Date(year, monthIndex, 1);
  // Convert Sunday (0) .. Saturday (6) into Monday (0) .. Sunday (6)
  const startWeekday = (firstOfMonth.getDay() + 6) % 7;
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const totalCells = Math.ceil((startWeekday + daysInMonth) / 7) * 7;

  const cells: CalendarCell[] = [];
  for (let i = 0; i < totalCells; i += 1) {
    const d = new Date(year, monthIndex, 1 - startWeekday + i);
    const dateKey = getLocalDateKey(d);
    cells.push({
      dateKey,
      dayNumber: d.getDate(),
      inCurrentMonth: d.getMonth() === monthIndex && d.getFullYear() === year,
      isToday: dateKey === todayKey,
    });
  }
  return cells;
}

export interface HeatmapDay {
  dateKey: string;
  isToday: boolean;
  isFuture: boolean;
  monthIndex: number;
  dayOfMonth: number;
}

/**
 * Returns `weeks` columns of 7 days (Mon..Sun) ending on the current week.
 */
export function getHeatmapWeeks(
  weeks: number = 12,
  anchor: Date = new Date(),
): HeatmapDay[][] {
  const todayKey = getLocalDateKey(anchor);
  const todayMid = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate());
  const todayWeekday = (todayMid.getDay() + 6) % 7; // Mon=0..Sun=6
  const endOfCurrentWeek = new Date(
    todayMid.getFullYear(),
    todayMid.getMonth(),
    todayMid.getDate() + (6 - todayWeekday),
  );

  const totalDays = weeks * 7;
  const startDate = new Date(
    endOfCurrentWeek.getFullYear(),
    endOfCurrentWeek.getMonth(),
    endOfCurrentWeek.getDate() - totalDays + 1,
  );

  const result: HeatmapDay[][] = [];
  for (let w = 0; w < weeks; w += 1) {
    const col: HeatmapDay[] = [];
    for (let d = 0; d < 7; d += 1) {
      const curr = new Date(
        startDate.getFullYear(),
        startDate.getMonth(),
        startDate.getDate() + w * 7 + d,
      );
      const dateKey = getLocalDateKey(curr);
      col.push({
        dateKey,
        isToday: dateKey === todayKey,
        isFuture: curr.getTime() > todayMid.getTime(),
        monthIndex: curr.getMonth(),
        dayOfMonth: curr.getDate(),
      });
    }
    result.push(col);
  }
  return result;
}

/**
 * Calculates consecutive study streak ending today (or yesterday if user hasn't studied yet today).
 */
export function calculateStreak(
  records: Record<string, DailyFocusRecord>,
  anchor: Date = new Date(),
): number {
  const todayKey = getLocalDateKey(anchor);
  const hasToday = (records[todayKey]?.minutes ?? 0) > 0;
  let offset = hasToday ? 0 : 1;
  let streak = 0;

  while (true) {
    const d = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate() - offset);
    const key = getLocalDateKey(d);
    if ((records[key]?.minutes ?? 0) > 0) {
      streak += 1;
      offset += 1;
    } else {
      break;
    }
  }

  return streak;
}
