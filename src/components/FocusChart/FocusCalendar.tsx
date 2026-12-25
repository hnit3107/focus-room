import { useMemo, useState } from 'react';
import { CheckCircle2, ChevronLeft, ChevronRight } from 'lucide-react';
import type { DailyFocusRecord } from '../../types';
import {
  formatFullDateVi,
  formatMonthYearVi,
  getLocalDateKey,
  getMonthCalendarGrid,
} from '../../utils/date';
import { formatDurationLongVi, formatDurationVi } from '../../utils/format';
import { useHistoryStore } from '../../stores/useHistoryStore';
import { GlidingHighlightGroup } from '../UI/GlidingHighlightGroup';

interface FocusCalendarProps {
  records: Record<string, DailyFocusRecord>;
}

const WEEKDAYS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

export function FocusCalendar({ records }: FocusCalendarProps) {
  const dailyGoalMinutes = useHistoryStore((s) => s.dailyGoalMinutes);
  const dailyNotes = useHistoryStore((s) => s.dailyNotes);
  const setDailyNote = useHistoryStore((s) => s.setDailyNote);

  const now = new Date();
  const [viewYear, setViewYear] = useState(now.getFullYear());
  const [viewMonth, setViewMonth] = useState(now.getMonth());
  const [selectedKey, setSelectedKey] = useState(getLocalDateKey(now));

  const cells = useMemo(
    () => getMonthCalendarGrid(viewYear, viewMonth),
    [viewYear, viewMonth],
  );

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const goToday = () => {
    const t = new Date();
    setViewYear(t.getFullYear());
    setViewMonth(t.getMonth());
    setSelectedKey(getLocalDateKey(t));
  };

  const selectedRecord = records[selectedKey] ?? { minutes: 0, sessions: 0 };
  const selectedNote = dailyNotes[selectedKey] ?? '';
  const metGoal = selectedRecord.minutes >= dailyGoalMinutes && dailyGoalMinutes > 0;

  const getCellIntensity = (minutes: number): { bg: string; dot: string | null } => {
    if (minutes <= 0) return { bg: 'transparent', dot: null };
    const ratio = minutes / Math.max(30, dailyGoalMinutes);
    if (ratio >= 1) {
      return { bg: 'rgba(217, 138, 78, 0.30)', dot: 'var(--accent-primary)' };
    }
    if (ratio >= 0.6) {
      return { bg: 'rgba(126, 159, 130, 0.28)', dot: 'var(--accent-secondary)' };
    }
    if (ratio >= 0.25) {
      return { bg: 'rgba(126, 159, 130, 0.16)', dot: 'var(--accent-secondary)' };
    }
    return { bg: 'rgba(126, 159, 130, 0.09)', dot: 'var(--accent-secondary)' };
  };

  return (
    <div className="space-y-4">
      {/* Month navigation bar */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={goPrevMonth}
            aria-label="Tháng trước"
            className="flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="font-serif-display min-w-[118px] text-center text-sm sm:text-base font-medium text-[var(--text-primary)]">
            {formatMonthYearVi(viewYear, viewMonth)}
          </span>
          <button
            type="button"
            onClick={goNextMonth}
            aria-label="Tháng sau"
            className="flex h-8 w-8 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        <button
          type="button"
          onClick={goToday}
          className="h-8 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
        >
          Hôm nay
        </button>
      </div>

      {/* Weekday headers + gliding day grid */}
      <GlidingHighlightGroup
        dataTestId="calendar-glider"
        className="grid grid-cols-7 gap-1 text-center"
      >
        {WEEKDAYS.map((wd) => (
          <div key={wd} className="pb-1 text-[11px] font-medium text-[var(--text-muted)]">
            {wd}
          </div>
        ))}

        {/* Day cells */}
        {cells.map((cell) => {
          const rec = records[cell.dateKey];
          const minutes = rec?.minutes ?? 0;
          const hasNote = Boolean(dailyNotes[cell.dateKey]?.trim());
          const selected = cell.dateKey === selectedKey;
          const { bg, dot } = getCellIntensity(minutes);

          return (
            <button
              key={cell.dateKey}
              type="button"
              onClick={() => setSelectedKey(cell.dateKey)}
              aria-label={`${formatFullDateVi(cell.dateKey)}: ${formatDurationLongVi(minutes)}`}
              aria-pressed={selected}
              className={`relative flex h-11 sm:h-12 flex-col items-center justify-center rounded-xl border text-xs transition-all cursor-pointer ${
                selected
                  ? 'border-[var(--accent-primary)] ring-1 ring-[var(--accent-primary)]/50'
                  : cell.isToday
                    ? 'border-[var(--accent-primary)]/45'
                    : 'border-[var(--border-subtle)]/70 hover:border-[var(--border-strong)]'
              } ${cell.inCurrentMonth ? 'text-[var(--text-primary)]' : 'text-[var(--text-muted)] opacity-45'}`}
              style={{ backgroundColor: bg }}
            >
              <span
                className={`font-mono-timer leading-none ${
                  cell.isToday ? 'font-semibold text-[var(--accent-primary)]' : 'font-medium'
                }`}
              >
                {cell.dayNumber}
              </span>
              <span className="mt-1 flex items-center gap-0.5 h-1.5">
                {dot && (
                  <span
                    aria-hidden="true"
                    className="h-1.5 w-1.5 rounded-full"
                    style={{ backgroundColor: dot }}
                  />
                )}
                {hasNote && (
                  <span
                    aria-hidden="true"
                    className="h-1.5 w-1.5 rounded-full bg-[var(--text-secondary)]/75"
                  />
                )}
              </span>
            </button>
          );
        })}
      </GlidingHighlightGroup>

      {/* Selected Day Detail Card + Auto-saved Daily Reflection Note */}
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/65 p-3.5 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-sm font-semibold text-[var(--text-primary)]">
              {formatFullDateVi(selectedKey)}
            </p>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)] font-mono-timer">
              {formatDurationVi(selectedRecord.minutes)}
              <span className="font-sans"> • {selectedRecord.sessions} phiên</span>
            </p>
          </div>

          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
              metGoal
                ? 'border-[var(--accent-secondary)]/45 bg-[var(--accent-secondary-soft)] text-[var(--accent-secondary)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)]'
            }`}
          >
            {metGoal && <CheckCircle2 className="h-3 w-3" />}
            {metGoal ? 'Đạt mục tiêu' : `Mục tiêu ${formatDurationVi(dailyGoalMinutes)}`}
          </span>
        </div>

        <label className="mt-3 block">
          <span className="sr-only">Ghi chú cho ngày đã chọn</span>
          <textarea
            value={selectedNote}
            rows={2}
            onChange={(e) => setDailyNote(selectedKey, e.target.value)}
            placeholder="Ghi chú ngắn cho ngày này (tự lưu cục bộ)..."
            className="w-full resize-none rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs sm:text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
          />
        </label>
      </div>
    </div>
  );
}
