import { useMemo, useState } from 'react';
import type { ChartRange, DailyFocusRecord } from '../../types';
import {
  formatDayMonth,
  formatFullDateVi,
  formatShortWeekdayVi,
  getLastNDays,
  getLocalDateKey,
} from '../../utils/date';
import { formatDurationLongVi } from '../../utils/format';

interface FocusBarChartProps {
  records: Record<string, DailyFocusRecord>;
  range: ChartRange;
}

export function FocusBarChart({ records, range }: FocusBarChartProps) {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  const todayKey = getLocalDateKey();

  const data = useMemo(() => {
    const keys = getLastNDays(range);
    return keys.map((key) => {
      const rec = records[key];
      return {
        dateKey: key,
        minutes: rec?.minutes ?? 0,
        sessions: rec?.sessions ?? 0,
        isToday: key === todayKey,
        shortLabel: range === 7 ? formatShortWeekdayVi(key) : formatDayMonth(key),
        dateLabel: formatDayMonth(key),
      };
    });
  }, [records, range, todayKey]);

  const maxMinutes = useMemo(() => {
    const peak = data.reduce((m, d) => Math.max(m, d.minutes), 0);
    if (peak <= 60) return 60;
    return Math.ceil(peak / 30) * 30;
  }, [data]);

  const svgWidth = 560;
  const svgHeight = 200;
  const padLeft = 40;
  const padRight = 10;
  const padTop = 14;
  const padBottom = 34;

  const plotW = svgWidth - padLeft - padRight;
  const plotH = svgHeight - padTop - padBottom;
  const step = plotW / data.length;
  const barWidth = range === 7 ? Math.min(38, step * 0.54) : Math.max(6, step * 0.62);

  const gridTicks = [0, 0.5, 1];
  const hovered = hoveredIndex !== null ? data[hoveredIndex] : null;

  const formatAxisTick = (mins: number) => {
    if (mins === 0) return '0';
    if (mins >= 60) {
      const hrs = mins / 60;
      return Number.isInteger(hrs) ? `${hrs}g` : `${hrs.toFixed(1)}g`;
    }
    return `${mins}p`;
  };

  return (
    <div
      className="relative w-full select-none"
      onMouseLeave={() => setHoveredIndex(null)}
    >
      {/* Floating Tooltip */}
      {hovered && (
        <div
          role="status"
          className="pointer-events-none absolute -top-2 z-20 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-xs shadow-[var(--shadow-popover)] whitespace-nowrap"
          style={{
            left: `${Math.min(82, Math.max(18, ((padLeft + step * hoveredIndex! + step / 2) / svgWidth) * 100))}%`,
            transform: 'translate(-50%, -100%)',
          }}
        >
          <p className="font-medium text-[var(--text-primary)]">
            {formatFullDateVi(hovered.dateKey)}
          </p>
          <p className="mt-0.5 text-[var(--accent-primary)] font-mono-timer font-medium">
            {formatDurationLongVi(hovered.minutes)}
            <span className="text-[var(--text-secondary)] font-sans font-normal">
              {' '}• {hovered.sessions} phiên
            </span>
          </p>
        </div>
      )}

      <svg
        viewBox={`0 0 ${svgWidth} ${svgHeight}`}
        className="h-auto w-full overflow-visible"
        role="img"
        aria-label={`Biểu đồ số giờ tập trung trong ${range} ngày gần nhất`}
      >
        {/* Horizontal guide lines */}
        {gridTicks.map((ratio) => {
          const y = padTop + plotH * (1 - ratio);
          const value = Math.round(maxMinutes * ratio);
          return (
            <g key={ratio}>
              <line
                x1={padLeft}
                x2={svgWidth - padRight}
                y1={y}
                y2={y}
                stroke="var(--chart-grid)"
                strokeDasharray={ratio === 0 ? undefined : '4 4'}
                strokeWidth="1"
              />
              <text
                x={padLeft - 8}
                y={y + 4}
                textAnchor="end"
                className="font-mono-timer"
                fontSize="10"
                fill="var(--text-muted)"
              >
                {formatAxisTick(value)}
              </text>
            </g>
          );
        })}

        {/* Bars */}
        {data.map((d, idx) => {
          const xCenter = padLeft + step * idx + step / 2;
          const x = xCenter - barWidth / 2;
          const hasData = d.minutes > 0;
          const rawH = hasData ? (d.minutes / maxMinutes) * plotH : 0;
          const barH = hasData ? Math.max(6, rawH) : 3;
          const y = padTop + plotH - barH;
          const isHovered = hoveredIndex === idx;

          const showXLabel =
            range === 7 || idx === 0 || idx === 7 || idx === 14 || idx === 21 || idx === data.length - 1;

          return (
            <g
              key={d.dateKey}
              className="cursor-pointer"
              onMouseEnter={() => setHoveredIndex(idx)}
              onClick={() => setHoveredIndex((prev) => (prev === idx ? null : idx))}
              tabIndex={0}
              role="button"
              aria-label={`${formatFullDateVi(d.dateKey)}: ${formatDurationLongVi(d.minutes)}, ${d.sessions} phiên`}
              onFocus={() => setHoveredIndex(idx)}
              onBlur={() => setHoveredIndex(null)}
            >
              {/* Invisible hit area for easy hover/tap on narrow bars */}
              <rect
                x={padLeft + step * idx}
                y={padTop}
                width={step}
                height={plotH + 22}
                fill="transparent"
              />

              {/* Subtle highlight column behind hovered bar */}
              {isHovered && (
                <rect
                  x={padLeft + step * idx + 1}
                  y={padTop}
                  width={Math.max(2, step - 2)}
                  height={plotH}
                  rx="6"
                  fill="var(--accent-primary-soft)"
                />
              )}

              {/* Actual bar */}
              <rect
                x={x}
                y={y}
                width={barWidth}
                height={barH}
                rx={range === 7 ? 6 : 3}
                fill={
                  hasData
                    ? d.isToday
                      ? 'var(--accent-primary)'
                      : isHovered
                        ? 'var(--accent-primary-hover)'
                        : 'var(--accent-secondary)'
                    : 'var(--chart-bar-empty)'
                }
                opacity={hasData ? (isHovered || d.isToday ? 1 : 0.85) : 1}
                style={{ transition: 'all 0.2s ease' }}
              />

              {showXLabel && (
                <text
                  x={xCenter}
                  y={svgHeight - 10}
                  textAnchor="middle"
                  fontSize="10.5"
                  fontWeight={d.isToday ? 600 : 400}
                  fill={d.isToday ? 'var(--accent-primary)' : 'var(--text-muted)'}
                >
                  {range === 7 ? d.shortLabel : d.isToday ? 'Nay' : d.shortLabel}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
