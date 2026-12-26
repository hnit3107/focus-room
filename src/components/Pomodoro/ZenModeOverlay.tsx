import { BellOff, BellRing, Minimize2, Pause, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { MODE_LABELS, usePomodoroStore } from '../../stores/usePomodoroStore';
import { usePomodoroRuntimeStore } from '../../stores/usePomodoroRuntimeStore';
import { useAudioStore } from '../../stores/useAudioStore';
import { formatTimer } from '../../utils/format';
import { PinnedNoteBanner } from './PinnedNoteBanner';

export function ZenModeOverlay() {
  const durations = usePomodoroStore((s) => s.durations);

  const zenOpen = usePomodoroRuntimeStore((s) => s.zenOpen);
  const setZenOpen = usePomodoroRuntimeStore((s) => s.setZenOpen);
  const mode = usePomodoroRuntimeStore((s) => s.mode);
  const status = usePomodoroRuntimeStore((s) => s.status);
  const remainingMs = usePomodoroRuntimeStore((s) => s.remainingMs);
  const alarmRinging = usePomodoroRuntimeStore((s) => s.alarmRinging);
  const alarmMessage = usePomodoroRuntimeStore((s) => s.alarmMessage);
  const stopAlarm = usePomodoroRuntimeStore((s) => s.stopAlarm);
  const start = usePomodoroRuntimeStore((s) => s.start);
  const pause = usePomodoroRuntimeStore((s) => s.pause);
  const reset = usePomodoroRuntimeStore((s) => s.reset);

  const isMuted = useAudioStore((s) => s.isMuted);
  const toggleMute = useAudioStore((s) => s.toggleMute);

  if (!zenOpen) return null;

  const totalMs = Math.max(1, durations[mode]) * 60_000;
  const progress = Math.max(0, Math.min(1, 1 - remainingMs / totalMs));
  const ringRadius = 136;
  const circumference = 2 * Math.PI * ringRadius;
  const strokeDashoffset = circumference * (1 - progress);
  const ringColor = mode === 'focus' ? 'var(--accent-primary)' : 'var(--accent-secondary)';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Chế độ tập trung Zen"
      className="fixed inset-0 z-50 flex flex-col items-center justify-center px-6 py-8 transition-colors"
      style={{
        backgroundColor: 'var(--bg-canvas)',
        backgroundImage: 'var(--lamp-glow)',
      }}
    >
      {/* Top minimal controls */}
      <div className="fixed right-5 top-5 flex items-center gap-2">
        <button
          type="button"
          onClick={toggleMute}
          aria-label={isMuted ? 'Bật lại âm thanh' : 'Tắt tiếng'}
          className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer"
        >
          {isMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          <span className="hidden sm:inline">{isMuted ? 'Đang tắt tiếng' : 'Âm thanh'}</span>
        </button>

        <button
          type="button"
          onClick={() => setZenOpen(false)}
          aria-label="Thoát chế độ Zen"
          className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer"
        >
          <Minimize2 className="h-4 w-4" />
          <span>Thoát Zen (Esc)</span>
        </button>
      </div>

      {/* Mode label */}
      <span
        className="mb-4 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-1.5 text-xs font-medium tracking-wider uppercase"
        style={{ color: ringColor }}
      >
        {MODE_LABELS[mode]}
      </span>

      {/* Giant calm clock ring */}
      <div className="relative flex h-[290px] w-[290px] sm:h-[340px] sm:w-[340px] items-center justify-center">
        <svg viewBox="0 0 320 320" className="absolute inset-0 h-full w-full -rotate-90" aria-hidden="true">
          <circle
            cx="160"
            cy="160"
            r={ringRadius}
            fill="none"
            stroke="var(--ring-track)"
            strokeWidth="7"
          />
          <circle
            cx="160"
            cy="160"
            r={ringRadius}
            fill="none"
            stroke={ringColor}
            strokeWidth="7"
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

        <div className="relative text-center select-none">
          <div className="font-mono-timer text-6xl sm:text-7xl font-medium tracking-tight text-[var(--text-primary)] leading-none">
            {formatTimer(remainingMs)}
          </div>
          <p className="mt-3 text-xs text-[var(--text-muted)]">
            Nhấn <kbd className="rounded border border-[var(--border-strong)] px-1.5 py-0.5 font-mono-timer">Space</kbd> để chạy/tạm dừng
          </p>
        </div>
      </div>

      {/* Controls */}
      {alarmRinging && (
        <div
          role="alert"
          className="mt-6 flex flex-wrap items-center justify-center gap-3 rounded-2xl border border-[var(--accent-danger)]/60 bg-[var(--accent-danger-soft)] px-4 py-2.5 text-[var(--accent-danger)] animate-pulse"
        >
          <BellRing className="h-4 w-4 shrink-0" />
          <span className="text-sm font-semibold">{alarmMessage ?? 'Hết giờ!'}</span>
          <button
            type="button"
            onClick={stopAlarm}
            className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-[var(--accent-danger)] px-3 text-xs font-semibold text-white cursor-pointer"
          >
            <BellOff className="h-3.5 w-3.5" />
            <span>Tắt chuông</span>
          </button>
        </div>
      )}

      <div className="mt-7 flex items-center gap-3">
        {status === 'running' ? (
          <button
            type="button"
            onClick={pause}
            className="inline-flex h-12 min-w-[152px] items-center justify-center gap-2 rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-6 text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer shadow-sm"
          >
            <Pause className="h-4 w-4" strokeWidth={2.2} />
            <span>Tạm dừng</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={start}
            className="inline-flex h-12 min-w-[152px] items-center justify-center gap-2 rounded-2xl px-6 text-sm font-semibold cursor-pointer shadow-sm"
            style={{ backgroundColor: ringColor, color: 'var(--accent-primary-contrast)' }}
          >
            <Play className="h-4 w-4 fill-current" />
            <span>{status === 'paused' ? 'Tiếp tục' : 'Bắt đầu'}</span>
          </button>
        )}

        <button
          type="button"
          onClick={reset}
          aria-label="Đặt lại đồng hồ"
          className="inline-flex h-12 items-center gap-1.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer"
        >
          <RotateCcw className="h-4 w-4" />
          <span>Đặt lại</span>
        </button>
      </div>

      <div className="w-full max-w-md">
        <PinnedNoteBanner compact />
      </div>
    </div>
  );
}
