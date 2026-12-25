import { useMemo, useState } from 'react';
import { Check, Clock, Flame, Layers, Pencil, Target, Trash2 } from 'lucide-react';
import type { ChartRange, HistoryViewMode } from '../../types';
import { computeHistorySummary, useHistoryStore } from '../../stores/useHistoryStore';
import { formatDurationVi } from '../../utils/format';
import { FocusBarChart } from './FocusBarChart';
import { FocusCalendar } from './FocusCalendar';
import { FocusHeatmap } from './FocusHeatmap';
import { GlidingHighlightGroup } from '../UI/GlidingHighlightGroup';

export function FocusStatsPanel() {
  const [viewMode, setViewMode] = useState<HistoryViewMode>('chart');
  const [range, setRange] = useState<ChartRange>(7);
  const [editingGoal, setEditingGoal] = useState(false);

  const realRecords = useHistoryStore((s) => s.realRecords);
  const sampleRecords = useHistoryStore((s) => s.sampleRecords);
  const clearSampleData = useHistoryStore((s) => s.clearSampleData);
  const dailyGoalMinutes = useHistoryStore((s) => s.dailyGoalMinutes);
  const setDailyGoalMinutes = useHistoryStore((s) => s.setDailyGoalMinutes);

  const [goalDraft, setGoalDraft] = useState(String(dailyGoalMinutes));

  const { merged, todayMinutes, streak, totalSessions, hasSampleData } = useMemo(
    () => computeHistorySummary(realRecords, sampleRecords),
    [realRecords, sampleRecords],
  );

  const goalProgress = Math.min(100, Math.round((todayMinutes / Math.max(15, dailyGoalMinutes)) * 100));
  const goalReached = todayMinutes >= dailyGoalMinutes && dailyGoalMinutes > 0;

  const commitGoal = (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(goalDraft);
    if (!Number.isNaN(num) && num >= 15) {
      setDailyGoalMinutes(num);
    } else {
      setGoalDraft(String(dailyGoalMinutes));
    }
    setEditingGoal(false);
  };

  return (
    <section
      aria-label="Nhật ký và lịch theo dõi tập trung"
      className="surface-card rounded-3xl p-5 sm:p-6"
    >
      {/* Header row */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-serif-display text-lg font-medium text-[var(--text-primary)]">
              Nhật ký tập trung
            </h2>
            {hasSampleData && (
              <span className="rounded-full border border-[var(--accent-primary)]/35 bg-[var(--accent-primary-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent-primary)]">
                Dữ liệu mẫu
              </span>
            )}
          </div>
          <p className="text-xs text-[var(--text-secondary)]">
            Theo dõi biểu đồ, lịch từng ngày &amp; chuỗi học
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* 3-tab view switcher */}
          <GlidingHighlightGroup
            role="tablist"
            ariaLabel="Chế độ xem thống kê"
            dataTestId="stats-tabs-glider"
            className="inline-flex rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-0.5"
          >
            {(
              [
                { id: 'chart', label: 'Biểu đồ' },
                { id: 'calendar', label: 'Lịch ngày' },
                { id: 'heatmap', label: 'Heatmap' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={viewMode === item.id}
                onClick={() => setViewMode(item.id)}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  viewMode === item.id
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </GlidingHighlightGroup>

          {hasSampleData && (
            <button
              type="button"
              onClick={clearSampleData}
              className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-[var(--accent-danger)]/35 bg-[var(--accent-danger-soft)] px-2.5 text-xs font-medium text-[var(--accent-danger)] hover:opacity-90 transition-opacity cursor-pointer whitespace-nowrap"
            >
              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.85} />
              <span>Xóa dữ liệu mẫu</span>
            </button>
          )}
        </div>
      </div>

      {/* 3 compact summary cards */}
      <div className="mt-4 grid grid-cols-3 gap-2 sm:gap-3">
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/65 p-2.5 sm:p-3">
          <div className="flex items-center gap-1 text-[11px] sm:text-xs text-[var(--text-secondary)]">
            <Clock className="hidden sm:block h-3.5 w-3.5 text-[var(--accent-primary)] shrink-0" />
            <span className="leading-tight">Hôm nay</span>
          </div>
          <p className="font-mono-timer mt-1.5 text-sm sm:text-xl font-semibold text-[var(--text-primary)] leading-tight">
            {formatDurationVi(todayMinutes)}
          </p>
        </div>

        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/65 p-2.5 sm:p-3">
          <div className="flex items-center gap-1 text-[11px] sm:text-xs text-[var(--text-secondary)]">
            <Flame className="hidden sm:block h-3.5 w-3.5 text-[var(--accent-primary)] shrink-0" />
            <span className="leading-tight">Chuỗi ngày</span>
          </div>
          <p className="font-mono-timer mt-1.5 text-sm sm:text-xl font-semibold text-[var(--text-primary)] leading-tight">
            {streak}{' '}
            <span className="text-[11px] sm:text-xs font-sans font-normal text-[var(--text-secondary)]">
              ngày
            </span>
          </p>
        </div>

        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/65 p-2.5 sm:p-3">
          <div className="flex items-center gap-1 text-[11px] sm:text-xs text-[var(--text-secondary)]">
            <Layers className="hidden sm:block h-3.5 w-3.5 text-[var(--accent-secondary)] shrink-0" />
            <span className="leading-tight">Phiên xong</span>
          </div>
          <p className="font-mono-timer mt-1.5 text-sm sm:text-xl font-semibold text-[var(--text-primary)] leading-tight">
            {totalSessions}
          </p>
        </div>
      </div>

      {/* Daily Goal progress bar */}
      <div className="mt-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/45 px-3.5 py-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1.5 text-[var(--text-secondary)]">
            <Target className="h-3.5 w-3.5 text-[var(--accent-primary)] shrink-0" />
            <span className="font-medium text-[var(--text-primary)]">Mục tiêu hôm nay</span>
            <span className="font-mono-timer text-[var(--text-secondary)]">
              ({formatDurationVi(todayMinutes)} / {formatDurationVi(dailyGoalMinutes)})
            </span>
          </div>

          {editingGoal ? (
            <form onSubmit={commitGoal} className="inline-flex items-center gap-1">
              <input
                type="number"
                autoFocus
                min={15}
                max={600}
                step={15}
                value={goalDraft}
                onChange={(e) => setGoalDraft(e.target.value)}
                aria-label="Mục tiêu phút mỗi ngày"
                className="font-mono-timer h-6 w-14 rounded-lg border border-[var(--accent-primary)] bg-[var(--bg-surface)] px-1.5 text-center text-[11px] text-[var(--text-primary)] focus:outline-none"
              />
              <span className="text-[11px] text-[var(--text-muted)]">phút</span>
              <button
                type="submit"
                aria-label="Lưu mục tiêu ngày"
                className="flex h-6 w-6 items-center justify-center rounded-lg bg-[var(--accent-primary)] text-[var(--accent-primary-contrast)] cursor-pointer"
              >
                <Check className="h-3.5 w-3.5" />
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => {
                setGoalDraft(String(dailyGoalMinutes));
                setEditingGoal(true);
              }}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--text-muted)] hover:text-[var(--accent-primary)] cursor-pointer"
            >
              <span className="font-mono-timer">
                {goalReached ? 'Hoàn thành!' : `${goalProgress}%`}
              </span>
              <Pencil className="h-3 w-3" />
            </button>
          )}
        </div>

        <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[var(--chart-bar-empty)]">
          <div
            className="h-full rounded-full transition-all duration-500"
            style={{
              width: `${goalProgress}%`,
              backgroundColor: goalReached ? 'var(--accent-secondary)' : 'var(--accent-primary)',
            }}
          />
        </div>
      </div>

      {/* Active view content */}
      <div className="mt-5">
        {viewMode === 'chart' && (
          <div>
            <div className="mb-3 flex justify-end">
              <div
                role="group"
                aria-label="Chọn khoảng thời gian biểu đồ"
                className="inline-flex rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-0.5"
              >
                <button
                  type="button"
                  onClick={() => setRange(7)}
                  aria-pressed={range === 7}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    range === 7
                      ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  7 ngày
                </button>
                <button
                  type="button"
                  onClick={() => setRange(30)}
                  aria-pressed={range === 30}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    range === 30
                      ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  30 ngày
                </button>
              </div>
            </div>

            <FocusBarChart records={merged} range={range} />
            {totalSessions === 0 && (
              <p className="mt-2 text-center text-xs text-[var(--text-muted)]">
                Chưa có phiên tập trung nào được ghi nhận. Hoàn thành một phiên đầu tiên để bắt đầu vẽ biểu đồ nhé.
              </p>
            )}
          </div>
        )}

        {viewMode === 'calendar' && <FocusCalendar records={merged} />}

        {viewMode === 'heatmap' && <FocusHeatmap records={merged} />}
      </div>
    </section>
  );
}
