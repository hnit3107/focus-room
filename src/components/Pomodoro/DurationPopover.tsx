import { useEffect, useRef } from 'react';
import { Bell, X } from 'lucide-react';
import type { ChimeStyle, PomodoroMode } from '../../types';
import {
  CHIME_LABELS,
  MODE_LABELS,
  usePomodoroStore,
} from '../../stores/usePomodoroStore';
import { NumericDraftInput } from '../UI/NumericDraftInput';

interface DurationPopoverProps {
  isOpen: boolean;
  onClose: () => void;
  anchorRef: React.RefObject<HTMLButtonElement | null>;
}

const MODES: PomodoroMode[] = ['focus', 'shortBreak', 'longBreak'];
const CHIMES: ChimeStyle[] = ['bowl', 'piano', 'wood'];

export function DurationPopover({ isOpen, onClose, anchorRef }: DurationPopoverProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const durations = usePomodoroStore((s) => s.durations);
  const setDuration = usePomodoroStore((s) => s.setDuration);
  const cyclesBeforeLongBreak = usePomodoroStore((s) => s.cyclesBeforeLongBreak);
  const setCyclesBeforeLongBreak = usePomodoroStore((s) => s.setCyclesBeforeLongBreak);
  const autoAdvance = usePomodoroStore((s) => s.autoAdvance);
  const setAutoAdvance = usePomodoroStore((s) => s.setAutoAdvance);
  const chimeStyle = usePomodoroStore((s) => s.chimeStyle);
  const setChimeStyle = usePomodoroStore((s) => s.setChimeStyle);
  const previewChime = usePomodoroStore((s) => s.previewChime);
  const resetDefaults = usePomodoroStore((s) => s.resetDefaults);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
        anchorRef.current?.focus();
      }
    };

    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        panelRef.current &&
        !panelRef.current.contains(target) &&
        anchorRef.current &&
        !anchorRef.current.contains(target)
      ) {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen, onClose, anchorRef]);

  if (!isOpen) return null;

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-label="Tùy chỉnh thời lượng Pomodoro"
      className="absolute right-0 top-[104px] sm:top-12 z-30 w-72 max-w-[calc(100vw-2rem)] rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-popover)]"
    >
      <div className="mb-3 flex items-center justify-between">
        <span className="text-sm font-semibold text-[var(--text-primary)]">
          Cài đặt phiên học
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Đóng tùy chỉnh thời lượng"
          className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Durations (draft numeric inputs commit on blur/Enter) */}
      <div className="space-y-2.5">
        {MODES.map((mode) => (
          <label key={mode} className="flex items-center justify-between gap-3 text-sm">
            <span className="text-[var(--text-secondary)]">{MODE_LABELS[mode]}</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label={`Giảm ${MODE_LABELS[mode]}`}
                onClick={() => setDuration(mode, durations[mode] - 1)}
                className="flex h-9 w-9 sm:h-7 sm:w-7 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
              >
                −
              </button>
              <NumericDraftInput
                value={durations[mode]}
                min={1}
                max={120}
                ariaLabel={`Thời lượng ${MODE_LABELS[mode]} (phút)`}
                onCommit={(val) => setDuration(mode, val)}
                className="font-mono-timer h-9 sm:h-7 w-12 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-center text-sm text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
              />
              <button
                type="button"
                aria-label={`Tăng ${MODE_LABELS[mode]}`}
                onClick={() => setDuration(mode, durations[mode] + 1)}
                className="flex h-9 w-9 sm:h-7 sm:w-7 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
              >
                +
              </button>
            </div>
          </label>
        ))}

        <label className="flex items-center justify-between gap-3 text-sm pt-1 border-t border-[var(--border-subtle)]">
          <span className="text-[var(--text-secondary)]">Số phiên / chu kỳ</span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label="Giảm số phiên mỗi chu kỳ"
              onClick={() => setCyclesBeforeLongBreak(cyclesBeforeLongBreak - 1)}
              className="flex h-9 w-9 sm:h-7 sm:w-7 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
            >
              −
            </button>
            <NumericDraftInput
              value={cyclesBeforeLongBreak}
              min={1}
              max={8}
              ariaLabel="Số phiên mỗi chu kỳ"
              onCommit={(val) => setCyclesBeforeLongBreak(val)}
              className="font-mono-timer h-9 sm:h-7 w-12 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-center text-sm text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
            />
            <button
              type="button"
              aria-label="Tăng số phiên mỗi chu kỳ"
              onClick={() => setCyclesBeforeLongBreak(cyclesBeforeLongBreak + 1)}
              className="flex h-9 w-9 sm:h-7 sm:w-7 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
            >
              +
            </button>
          </div>
        </label>
      </div>

      {/* Auto-advance switch */}
      <div className="mt-3.5 border-t border-[var(--border-subtle)] pt-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-xs font-medium text-[var(--text-primary)]">Tự động chuyển phiên</p>
            <p className="text-[11px] text-[var(--text-muted)]">Tự chạy nghỉ/học kế tiếp</p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={autoAdvance}
            aria-label="Tự động chuyển phiên"
            onClick={() => setAutoAdvance(!autoAdvance)}
            className={`relative inline-flex h-6 w-10 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
              autoAdvance
                ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]'
                : 'border-[var(--border-strong)] bg-[var(--bg-elevated)]'
            }`}
          >
            <span
              className={`inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${
                autoAdvance ? 'translate-x-[19px]' : 'translate-x-[2px]'
              }`}
            />
          </button>
        </div>
      </div>

      {/* Chime selector + preview */}
      <div className="mt-3 border-t border-[var(--border-subtle)] pt-3">
        <div className="mb-2 flex items-center justify-between gap-2">
          <div>
            <span className="text-xs font-medium text-[var(--text-primary)] block">Kiểu chuông báo</span>
            <span className="text-[10px] text-[var(--text-muted)]">Hết giờ sẽ reo liên tục tới khi bạn bấm tắt.</span>
          </div>
          <button
            type="button"
            onClick={() => previewChime(chimeStyle)}
            className="inline-flex min-h-[36px] sm:min-h-0 items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-1 text-[11px] font-medium text-[var(--accent-primary)] hover:bg-[var(--bg-hover)] cursor-pointer shrink-0"
          >
            <Bell className="h-3 w-3" />
            Nghe thử
          </button>
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {CHIMES.map((style) => {
            const active = chimeStyle === style;
            return (
              <button
                key={style}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setChimeStyle(style);
                  previewChime(style);
                }}
                className={`min-h-[36px] sm:min-h-0 rounded-lg border px-1.5 py-1.5 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'border-[var(--accent-primary)] bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {CHIME_LABELS[style]}
              </button>
            );
          })}
        </div>
      </div>

      <button
        type="button"
        onClick={resetDefaults}
        className="mt-3.5 w-full min-h-[40px] sm:min-h-0 rounded-lg border border-[var(--border-subtle)] py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
      >
        Về mặc định (25 / 5 / 15)
      </button>
    </div>
  );
}
