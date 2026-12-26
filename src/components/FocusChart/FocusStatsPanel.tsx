import { useMemo, useState } from 'react';
import { Check, Clock, Eye, EyeOff, Flame, Layers, Pencil, Target } from 'lucide-react';
import type { ChartRange, HistoryViewMode } from '../../types';
import { computeHistorySummary, useHistoryStore } from '../../stores/useHistoryStore';
import { formatDurationVi } from '../../utils/format';
import { FocusBarChart } from './FocusBarChart';
import { FocusCalendar } from './FocusCalendar';
import { FocusHeatmap } from './FocusHeatmap';
import { GlidingHighlightGroup } from '../UI/GlidingHighlightGroup';
import { NumericDraftInput } from '../UI/NumericDraftInput';

export function FocusStatsPanel() {
  const [viewMode, setViewMode] = useState<HistoryViewMode>('chart');
  const [range, setRange] = useState<ChartRange>(7);
  const [editingGoal, setEditingGoal] = useState(false);

  const realRecords = useHistoryStore((s) => s.realRecords);
  const demoMode = useHistoryStore((s) => s.demoMode);
  const setDemoMode = useHistoryStore((s) => s.setDemoMode);
  const dailyGoalMinutes = useHistoryStore((s) => s.dailyGoalMinutes);
  const setDailyGoalMinutes = useHistoryStore((s) => s.setDailyGoalMinutes);

  const { chartRecords, todayMinutes, streak, totalSessions } = useMemo(
    () => computeHistorySummary(realRecords, demoMode),
    [realRecords, demoMode],
  );

  const goalProgress = Math.min(
    100,
    Math.round((todayMinutes / Math.max(15, dailyGoalMinutes)) * 100),
  );
  const goalReached = todayMinutes >= dailyGoalMinutes && dailyGoalMinutes > 0;
  const hasRealRecords = Object.keys(realRecords).length > 0;

  return (
    <section
      aria-label="Nhật ký và lịch theo dõi tập trung"
      className="surface-card rounded-3xl p-4 sm:p-6"
    >
      {/* Header row */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-serif-display text-lg font-medium text-[var(--text-primary)]">
              Nhật ký tập trung
            </h2>
            {demoMode && (
              <span className="rounded-full border border-[var(--accent-primary)]/40 bg-[var(--accent-primary-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent-primary)]">
                Chế độ Demo
              </span>
            )}
          </div>
          <p className="text-xs text-[var(--text-secondary)]">
            Theo dõi biểu đồ, lịch từng ngày &amp; chuỗi học thật
          </p>
        </div>

        {/* 1-line 3-tab view switcher (>=44px touch target on mobile) */}
        <GlidingHighlightGroup
          role="tablist"
          ariaLabel="Chế độ xem thống kê"
          dataTestId="stats-tabs-glider"
          className="grid grid-cols-3 sm:inline-flex rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-0.5 w-full sm:w-auto"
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
              className={`min-h-[44px] sm:min-h-0 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                viewMode === item.id
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </GlidingHighlightGroup>
      </div>

      {/* Explicit Demo Mode isolation banner */}
      {demoMode ? (
        <div
          data-testid="demo-mode-banner"
          role="status"
          className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--accent-primary)]/40 bg-[var(--accent-primary-soft)] px-3.5 py-2.5 text-xs text-[var(--accent-primary)]"
        >
          <div className="flex items-center gap-2 min-w-0">
            <Eye className="h-4 w-4 shrink-0" />
            <span className="leading-snug font-medium">
              Đang bật <strong>Chế độ Demo</strong> (chỉ để xem thử biểu đồ — không tính vào chuỗi ngày và không đồng bộ lên cloud).
            </span>
          </div>
          <button
            type="button"
            onClick={() => setDemoMode(false)}
            className="inline-flex min-h-[44px] sm:min-h-0 sm:h-8 shrink-0 items-center gap-1.5 rounded-xl border border-[var(--accent-primary)]/45 bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--accent-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer whitespace-nowrap"
          >
            <EyeOff className="h-3.5 w-3.5" />
            <span>Tắt Demo</span>
          </button>
        </div>
      ) : (
        !hasRealRecords && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-elevated)]/35 px-3.5 py-2 text-xs text-[var(--text-muted)]">
            <span>Chưa có phiên học thật nào.</span>
            <button
              type="button"
              onClick={() => setDemoMode(true)}
              className="inline-flex min-h-[44px] sm:min-h-0 sm:h-7 items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-[var(--accent-primary)] hover:bg-[var(--accent-primary-soft)] cursor-pointer whitespace-nowrap"
            >
              <Eye className="h-3.5 w-3.5" />
              <span>Xem chế độ Demo</span>
            </button>
          </div>
        )
      )}

      {/* 3 compact summary cards (STRICTLY REAL data — never demo!) */}
      <div className="mt-4 grid grid-cols-3 gap-2 sm:gap-3">
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/65 p-2.5 sm:p-3">
          <div className="flex items-center gap-1 text-[11px] sm:text-xs text-[var(--text-secondary)]">
            <Clock className="hidden sm:block h-3.5 w-3.5 text-[var(--accent-primary)] shrink-0" />
            <span className="leading-tight">Hôm nay</span>
          </div>
          <p
            data-testid="real-today-minutes"
            className="font-mono-timer mt-1.5 text-sm sm:text-xl font-semibold text-[var(--text-primary)] leading-tight"
          >
            {formatDurationVi(todayMinutes)}
          </p>
        </div>

        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/65 p-2.5 sm:p-3">
          <div className="flex items-center gap-1 text-[11px] sm:text-xs text-[var(--text-secondary)]">
            <Flame className="hidden sm:block h-3.5 w-3.5 text-[var(--accent-primary)] shrink-0" />
            <span className="leading-tight">Chuỗi ngày</span>
          </div>
          <p
            data-testid="real-streak"
            className="font-mono-timer mt-1.5 text-sm sm:text-xl font-semibold text-[var(--text-primary)] leading-tight"
          >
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
          <p
            data-testid="real-sessions"
            className="font-mono-timer mt-1.5 text-sm sm:text-xl font-semibold text-[var(--text-primary)] leading-tight"
          >
            {totalSessions}
          </p>
        </div>
      </div>

      {/* Daily Goal progress bar (draft numeric input commits on blur/Enter) */}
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
            <div className="inline-flex items-center gap-1.5">
              <NumericDraftInput
                autoFocus
                value={dailyGoalMinutes}
                min={15}
                max={600}
                step={15}
                ariaLabel="Mục tiêu phút mỗi ngày"
                onCommit={(val) => {
                  setDailyGoalMinutes(val);
                  setEditingGoal(false);
                }}
                className="font-mono-timer h-9 sm:h-6 w-14 rounded-lg border border-[var(--accent-primary)] bg-[var(--bg-surface)] px-1.5 text-center text-[11px] text-[var(--text-primary)] focus:outline-none"
              />
              <span className="text-[11px] text-[var(--text-muted)]">phút</span>
              <button
                type="button"
                onClick={() => setEditingGoal(false)}
                aria-label="Xong chỉnh mục tiêu ngày"
                className="flex h-9 w-9 sm:h-6 sm:w-6 items-center justify-center rounded-lg bg-[var(--accent-primary)] text-[var(--accent-primary-contrast)] cursor-pointer"
              >
                <Check className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setEditingGoal(true)}
              className="inline-flex min-h-[36px] sm:min-h-0 items-center gap-1 px-1.5 text-[11px] font-medium text-[var(--text-muted)] hover:text-[var(--accent-primary)] cursor-pointer"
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
                  className={`min-h-[40px] sm:min-h-0 rounded-lg px-3 py-1 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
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
                  className={`min-h-[40px] sm:min-h-0 rounded-lg px-3 py-1 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    range === 30
                      ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  30 ngày
                </button>
              </div>
            </div>

            <FocusBarChart records={chartRecords} range={range} />
            {!demoMode && totalSessions === 0 && (
              <p className="mt-2 text-center text-xs text-[var(--text-muted)]">
                Chưa có phiên tập trung nào được ghi nhận. Hoàn thành một phiên đầu tiên để bắt đầu vẽ biểu đồ nhé.
              </p>
            )}
          </div>
        )}

        {viewMode === 'calendar' && <FocusCalendar records={chartRecords} />}

        {viewMode === 'heatmap' && <FocusHeatmap records={chartRecords} />}
      </div>
    </section>
  );
}
