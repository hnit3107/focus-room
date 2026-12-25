import { useMemo, useState } from 'react';
import type { DailyFocusRecord } from '../../types';
import { formatFullDateVi, getHeatmapWeeks } from '../../utils/date';
import { formatDurationLongVi } from '../../utils/format';
import { useHistoryStore } from '../../stores/useHistoryStore';

interface FocusHeatmapProps {
  records: Record<string, DailyFocusRecord>;
}

const ROW_LABELS = ['T2', '', 'T4', '', 'T6', '', 'CN'];

export function FocusHeatmap({ records }: FocusHeatmapProps) {
  const dailyGoalMinutes = useHistoryStore((s) => s.dailyGoalMinutes);
  const [activeKey, setActiveKey] = useState<string | null>(null);

  const weeks = useMemo(() => getHeatmapWeeks(12), []);

  const getLevelColor = (minutes: number, isFuture: boolean): string => {
    if (isFuture) return 'transparent';
    if (minutes <= 0) return 'var(--chart-bar-empty)';
    const ratio = minutes / Math.max(30, dailyGoalMinutes);
    if (ratio >= 1) return 'var(--accent-primary)';
    if (ratio >= 0.6) return 'rgba(217, 138, 78, 0.62)';
    if (ratio >= 0.3) return 'rgba(126, 159, 130, 0.72)';
    return 'rgba(126, 159, 130, 0.36)';
  };

  const activeRecord = activeKey ? records[activeKey] ?? { minutes: 0, sessions: 0 } : null;

  return (
    <div className="space-y-3" onMouseLeave={() => setActiveKey(null)}>
      <div className="flex items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
        <span>12 tuần gần nhất (84 ngày)</span>
        <div className="flex items-center gap-1">
          <span className="text-[11px] text-[var(--text-muted)] mr-0.5">Ít</span>
          {[
            'var(--chart-bar-empty)',
            'rgba(126, 159, 130, 0.36)',
            'rgba(126, 159, 130, 0.72)',
            'rgba(217, 138, 78, 0.62)',
            'var(--accent-primary)',
          ].map((color, i) => (
            <span
              key={i}
              aria-hidden="true"
              className="h-3 w-3 rounded-[3px] border border-black/10"
              style={{ backgroundColor: color }}
            />
          ))}
          <span className="text-[11px] text-[var(--text-muted)] ml-0.5">Nhiều</span>
        </div>
      </div>

      <div className="overflow-x-auto pb-1">
        <div className="inline-flex min-w-full flex-col gap-1">
          {/* Month labels aligned to week starts */}
          <div className="flex items-center gap-1 pl-7">
            {weeks.map((week, wi) => {
              const first = week[0];
              const prevMonth = wi > 0 ? weeks[wi - 1][0].monthIndex : -1;
              const showMonth = wi === 0 || first.monthIndex !== prevMonth;
              return (
                <div
                  key={wi}
                  className="flex-1 min-w-[14px] text-[10px] text-[var(--text-muted)] whitespace-nowrap"
                >
                  {showMonth ? `T${first.monthIndex + 1}` : ''}
                </div>
              );
            })}
          </div>

          {/* 7 rows (Mon..Sun) x 12 columns */}
          <div className="flex gap-1">
            <div className="flex w-6 shrink-0 flex-col gap-1 pr-1 text-right text-[10px] text-[var(--text-muted)]">
              {ROW_LABELS.map((lbl, r) => (
                <div key={r} className="flex h-4 sm:h-5 items-center justify-end leading-none">
                  {lbl}
                </div>
              ))}
            </div>

            <div className="grid flex-1 grid-cols-12 gap-1">
              {weeks.map((week, wi) => (
                <div key={wi} className="flex flex-col gap-1">
                  {week.map((day) => {
                    const rec = records[day.dateKey];
                    const mins = rec?.minutes ?? 0;
                    const isActive = activeKey === day.dateKey;
                    return (
                      <button
                        key={day.dateKey}
                        type="button"
                        disabled={day.isFuture}
                        onMouseEnter={() => setActiveKey(day.dateKey)}
                        onClick={() => setActiveKey(day.dateKey)}
                        aria-label={`${formatFullDateVi(day.dateKey)}: ${formatDurationLongVi(mins)}`}
                        className={`h-4 sm:h-5 w-full min-w-[14px] rounded-[4px] border transition-transform ${
                          day.isFuture
                            ? 'border-dashed border-[var(--border-subtle)]/50 cursor-default'
                            : isActive
                              ? 'scale-110 border-[var(--text-primary)] cursor-pointer'
                              : day.isToday
                                ? 'border-[var(--accent-primary)] cursor-pointer'
                                : 'border-black/5 hover:scale-105 cursor-pointer'
                        }`}
                        style={{ backgroundColor: getLevelColor(mins, day.isFuture) }}
                      />
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Interactive readout line */}
      <div className="flex min-h-[34px] items-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/55 px-3 py-1.5 text-xs">
        {activeKey && activeRecord ? (
          <p className="text-[var(--text-primary)]">
            <span className="font-medium">{formatFullDateVi(activeKey)}</span>
            <span className="text-[var(--text-secondary)]"> — </span>
            <span className="font-mono-timer font-medium text-[var(--accent-primary)]">
              {formatDurationLongVi(activeRecord.minutes)}
            </span>
            <span className="text-[var(--text-secondary)]"> ({activeRecord.sessions} phiên)</span>
          </p>
        ) : (
          <p className="text-[var(--text-muted)]">
            Rê chuột hoặc chạm vào một ô ngày để xem chi tiết số giờ tập trung.
          </p>
        )}
      </div>
    </div>
  );
}
