import { useEffect, useRef, useState } from 'react';
import {
  BellOff,
  BellRing,
  CheckCircle2,
  Maximize2,
  Pause,
  PictureInPicture2,
  Play,
  RotateCcw,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type { PomodoroMode } from '../../types';
import { MODE_LABELS, usePomodoroStore } from '../../stores/usePomodoroStore';
import { usePomodoroRuntimeStore } from '../../stores/usePomodoroRuntimeStore';
import { formatTimer } from '../../utils/format';
import { openWebMiniTimer } from '../../utils/webMiniTimer';
import { DurationPopover } from './DurationPopover';
import { PinnedNoteBanner } from './PinnedNoteBanner';
import { GlidingHighlightGroup } from '../UI/GlidingHighlightGroup';
import { BRAND_TITLE } from '../../constants/brand';

const MODES: PomodoroMode[] = ['focus', 'shortBreak', 'longBreak'];
const BASE_TITLE = BRAND_TITLE;

export function PomodoroCard() {
  // Config store
  const durations = usePomodoroStore((s) => s.durations);
  const completedFocusCount = usePomodoroStore((s) => s.completedFocusCount);
  const cyclesBeforeLongBreak = usePomodoroStore((s) => s.cyclesBeforeLongBreak);
  const setCompletedFocusCount = usePomodoroStore((s) => s.setCompletedFocusCount);

  // Runtime store (never triggers cloud sync)
  const mode = usePomodoroRuntimeStore((s) => s.mode);
  const status = usePomodoroRuntimeStore((s) => s.status);
  const remainingMs = usePomodoroRuntimeStore((s) => s.remainingMs);
  const lastNotice = usePomodoroRuntimeStore((s) => s.lastNotice);
  const alarmRinging = usePomodoroRuntimeStore((s) => s.alarmRinging);
  const alarmMessage = usePomodoroRuntimeStore((s) => s.alarmMessage);
  const stopAlarm = usePomodoroRuntimeStore((s) => s.stopAlarm);
  const setMode = usePomodoroRuntimeStore((s) => s.setMode);
  const start = usePomodoroRuntimeStore((s) => s.start);
  const pause = usePomodoroRuntimeStore((s) => s.pause);
  const reset = usePomodoroRuntimeStore((s) => s.reset);
  const finishEarly = usePomodoroRuntimeStore((s) => s.finishEarly);
  const clearNotice = usePomodoroRuntimeStore((s) => s.clearNotice);
  const setZenOpen = usePomodoroRuntimeStore((s) => s.setZenOpen);
  const getElapsedFocusMs = usePomodoroRuntimeStore((s) => s.getElapsedFocusMs);

  const [popoverOpen, setPopoverOpen] = useState(false);
  const [miniHint, setMiniHint] = useState<string | null>(null);
  const settingsBtnRef = useRef<HTMLButtonElement>(null);

  const handleEnterMiniMode = async () => {
    setMiniHint(null);
    if (window.desktopApp?.isDesktop && window.desktopApp.enterBackgroundMiniMode) {
      window.desktopApp.enterBackgroundMiniMode();
      return;
    }
    const res = await openWebMiniTimer();
    if (!res.ok && res.reason) {
      setMiniHint(res.reason);
    }
  };

  const timeText = formatTimer(remainingMs);

  useEffect(() => {
    if (alarmRinging) {
      document.title = `🔔 Hết giờ! • ${BASE_TITLE}`;
    } else if (status === 'running') {
      document.title = `${timeText} • ${MODE_LABELS[mode]}`;
    } else if (status === 'paused') {
      document.title = `⏸ ${timeText} • ${MODE_LABELS[mode]}`;
    } else {
      document.title = BASE_TITLE;
    }
    return () => {
      document.title = BASE_TITLE;
    };
  }, [alarmRinging, status, timeText, mode]);

  const totalMs = Math.max(1, durations[mode]) * 60_000;
  const progress = Math.max(0, Math.min(1, 1 - remainingMs / totalMs));
  const elapsedFocusMs = mode === 'focus' ? getElapsedFocusMs() : 0;
  const canFinishEarly = mode === 'focus' && elapsedFocusMs >= 60_000;

  const ringRadius = 112;
  const circumference = 2 * Math.PI * ringRadius;
  const strokeDashoffset = circumference * (1 - progress);
  const ringColor = mode === 'focus' ? 'var(--accent-primary)' : 'var(--accent-secondary)';

  const statusText =
    status === 'running'
      ? mode === 'focus'
        ? 'Đang tập trung'
        : 'Đang nghỉ ngơi'
      : status === 'paused'
        ? 'Đang tạm dừng'
        : 'Sẵn sàng';

  return (
    <section
      aria-label="Đồng hồ Pomodoro"
      className="surface-card rounded-3xl p-4 sm:p-7 relative"
    >
      {/* Top row: 1-line mode tabs on mobile + action icons (>=44px touch targets on mobile) */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between relative">
        <GlidingHighlightGroup
          dataTestId="pomodoro-tabs-glider"
          role="tablist"
          ariaLabel="Chế độ Pomodoro"
          className="grid grid-cols-3 sm:inline-flex items-center gap-1 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-1 w-full sm:w-auto"
        >
          {MODES.map((item) => {
            const active = item === mode;
            return (
              <button
                key={item}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setMode(item)}
                className={`min-h-[44px] sm:min-h-0 rounded-xl px-2 sm:px-3.5 py-1.5 text-xs sm:text-sm font-medium transition-all cursor-pointer whitespace-nowrap text-center ${
                  active
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm border border-[var(--border-subtle)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-transparent'
                }`}
              >
                {MODE_LABELS[item]}
              </button>
            );
          })}
        </GlidingHighlightGroup>

        <div className="flex items-center justify-end gap-2 sm:gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => void handleEnterMiniMode()}
            aria-label="Thu gọn thành đồng hồ nổi"
            title="Chạy nền & hiện đồng hồ nổi"
            className="flex h-11 w-11 sm:h-9 sm:w-9 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
          >
            <PictureInPicture2 className="h-4 w-4" strokeWidth={1.85} />
          </button>

          <button
            type="button"
            onClick={() => setZenOpen(true)}
            aria-label="Chế độ Zen toàn màn hình"
            title="Chế độ Zen (phím F)"
            className="flex h-11 w-11 sm:h-9 sm:w-9 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
          >
            <Maximize2 className="h-4 w-4" strokeWidth={1.85} />
          </button>

          <button
            ref={settingsBtnRef}
            type="button"
            onClick={() => setPopoverOpen((v) => !v)}
            aria-label="Tùy chỉnh thời lượng"
            aria-expanded={popoverOpen}
            title="Cài đặt phiên & chuông"
            className="flex h-11 w-11 sm:h-9 sm:w-9 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
          >
            <SlidersHorizontal className="h-4 w-4" strokeWidth={1.85} />
          </button>
        </div>

        <DurationPopover
          isOpen={popoverOpen}
          onClose={() => setPopoverOpen(false)}
          anchorRef={settingsBtnRef}
        />
      </div>

      {/* Center circular progress ring & tabular timer */}
      <div className="mt-5 sm:mt-6 flex flex-col items-center">
        <div className="relative flex h-[248px] w-[248px] sm:h-[268px] sm:w-[268px] items-center justify-center">
          <svg
            viewBox="0 0 260 260"
            className="absolute inset-0 h-full w-full -rotate-90"
            aria-hidden="true"
          >
            <circle
              cx="130"
              cy="130"
              r={ringRadius}
              fill="none"
              stroke="var(--ring-track)"
              strokeWidth="6"
            />
            <circle
              cx="130"
              cy="130"
              r={ringRadius}
              fill="none"
              stroke={ringColor}
              strokeWidth="6"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={strokeDashoffset}
              style={{
                transition:
                  status === 'running'
                    ? 'stroke-dashoffset 0.25s linear'
                    : 'stroke-dashoffset 0.35s ease',
              }}
            />
          </svg>

          <div className="relative flex flex-col items-center text-center select-none">
            <span className="mb-1.5 inline-flex items-center gap-1.5 text-xs font-medium tracking-wide text-[var(--text-secondary)]">
              <span
                aria-hidden="true"
                className={`h-2 w-2 rounded-full transition-colors ${
                  status === 'running' ? 'animate-pulse' : ''
                }`}
                style={{
                  backgroundColor:
                    status === 'running'
                      ? ringColor
                      : status === 'paused'
                        ? 'var(--accent-primary)'
                        : 'var(--text-muted)',
                }}
              />
              {statusText}
            </span>

            <div
              className="font-mono-timer text-5xl sm:text-[58px] font-medium tracking-tight text-[var(--text-primary)] leading-none"
              aria-live="off"
              data-testid="pomodoro-clock"
              data-status={status}
            >
              {timeText}
            </div>

            <button
              type="button"
              onClick={() => setPopoverOpen((v) => !v)}
              aria-label="Chỉnh thời lượng và số phiên"
              title="Nhấp để chỉnh thời lượng & số phiên"
              className="mt-2 rounded-lg px-2 py-1 text-xs text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--accent-primary)] transition-colors tabular-nums cursor-pointer"
            >
              Phiên {durations[mode]} phút
            </button>

            {/* Interactive Pomodoro cycle tracker */}
            <div className="mt-1.5 flex items-center gap-2">
              <div
                className="flex items-center gap-1"
                role="group"
                aria-label={`Tiến độ chu kỳ: ${completedFocusCount} trên ${cyclesBeforeLongBreak} phiên`}
              >
                {Array.from({ length: cyclesBeforeLongBreak }).map((_, idx) => {
                  const dotNum = idx + 1;
                  const filled = idx < completedFocusCount;
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() =>
                        setCompletedFocusCount(dotNum === completedFocusCount ? dotNum - 1 : dotNum)
                      }
                      aria-label={`Đặt tiến độ chu kỳ phiên ${dotNum}`}
                      aria-pressed={filled}
                      title={`Chạm để đặt ${dotNum}/${cyclesBeforeLongBreak} phiên`}
                      className="flex h-5 w-5 items-center justify-center rounded-full hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
                    >
                      <span
                        aria-hidden="true"
                        className="h-2 w-2 rounded-full transition-colors"
                        style={{
                          backgroundColor: filled
                            ? 'var(--accent-primary)'
                            : 'var(--border-strong)',
                        }}
                      />
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => setPopoverOpen((v) => !v)}
                aria-label="Chỉnh số phiên mỗi chu kỳ"
                title="Chỉnh số phiên mỗi chu kỳ"
                className="font-mono-timer text-[10px] text-[var(--text-muted)] hover:text-[var(--accent-primary)] transition-colors cursor-pointer"
              >
                {completedFocusCount}/{cyclesBeforeLongBreak} phiên
              </button>
            </div>
          </div>
        </div>

        {/* Action controls (>=44px height everywhere) */}
        <GlidingHighlightGroup
          dataTestId="pomodoro-actions-glider"
          className="mt-5 flex flex-wrap items-center justify-center gap-2.5"
        >
          {status === 'running' ? (
            <button
              type="button"
              onClick={pause}
              className="inline-flex h-11 min-w-[138px] items-center justify-center gap-2 rounded-2xl px-6 text-sm font-semibold transition-colors cursor-pointer shadow-sm"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                color: 'var(--text-primary)',
                border: '1px solid var(--border-strong)',
              }}
            >
              <Pause className="h-4 w-4" strokeWidth={2.2} />
              <span>Tạm dừng</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={start}
              className="inline-flex h-11 min-w-[138px] items-center justify-center gap-2 rounded-2xl px-6 text-sm font-semibold transition-colors cursor-pointer shadow-sm"
              style={{
                backgroundColor: ringColor,
                color: 'var(--accent-primary-contrast)',
              }}
            >
              <Play className="h-4 w-4 fill-current" strokeWidth={2} />
              <span>{status === 'paused' ? 'Tiếp tục' : 'Bắt đầu'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={reset}
            aria-label="Đặt lại đồng hồ"
            title="Đặt lại (phím R)"
            className="inline-flex h-11 items-center justify-center gap-1.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 text-sm font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
          >
            <RotateCcw className="h-4 w-4" strokeWidth={1.85} />
            <span>Đặt lại</span>
          </button>

          {canFinishEarly && (
            <button
              type="button"
              onClick={finishEarly}
              className="inline-flex h-11 items-center justify-center gap-1.5 rounded-2xl border border-[var(--accent-secondary)]/45 bg-[var(--accent-secondary-soft)] px-4 text-sm font-medium text-[var(--accent-secondary)] hover:opacity-90 transition-opacity cursor-pointer"
            >
              <CheckCircle2 className="h-4 w-4" strokeWidth={1.85} />
              <span>Lưu &amp; dừng sớm</span>
            </button>
          )}
        </GlidingHighlightGroup>
      </div>

      {alarmRinging && (
        <div
          data-testid="alarm-ringing-banner"
          role="alert"
          className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--accent-danger)]/60 bg-[var(--accent-danger-soft)] px-4 py-3 text-[var(--accent-danger)] animate-pulse"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <BellRing className="h-5 w-5 shrink-0" strokeWidth={2} />
            <div className="min-w-0">
              <p className="text-sm font-semibold leading-snug">
                {alarmMessage ?? 'Hết giờ! Chuông đang reo liên tục'}
              </p>
              <p className="text-xs opacity-90">
                Nhấn &ldquo;Tắt chuông&rdquo; hoặc phím Esc để dừng nhắc nhở
              </p>
            </div>
          </div>
          <button
            type="button"
            data-testid="stop-alarm-btn"
            onClick={stopAlarm}
            className="inline-flex min-h-[44px] sm:min-h-0 sm:h-9 shrink-0 items-center gap-1.5 rounded-xl bg-[var(--accent-danger)] px-4 text-xs font-semibold text-white shadow-sm hover:opacity-92 cursor-pointer"
          >
            <BellOff className="h-3.5 w-3.5" strokeWidth={2} />
            <span>Tắt chuông</span>
          </button>
        </div>
      )}

      {miniHint && (
        <div
          role="status"
          className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-[var(--accent-primary)]/40 bg-[var(--accent-primary-soft)] px-3.5 py-2.5 text-xs text-[var(--accent-primary)]"
        >
          <span className="font-medium leading-snug">{miniHint}</span>
          <button
            type="button"
            onClick={() => setMiniHint(null)}
            aria-label="Ẩn gợi ý"
            className="rounded-lg p-1.5 hover:bg-black/10 cursor-pointer shrink-0"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {lastNotice && (
        <div
          role="status"
          className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-[var(--accent-secondary)]/40 bg-[var(--accent-secondary-soft)] px-3.5 py-2.5 text-sm text-[var(--accent-secondary)]"
        >
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span className="font-medium leading-snug">{lastNotice}</span>
          </div>
          <button
            type="button"
            onClick={clearNotice}
            aria-label="Ẩn thông báo"
            className="rounded-lg p-1.5 hover:bg-black/10 cursor-pointer shrink-0"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <PinnedNoteBanner />
    </section>
  );
}
