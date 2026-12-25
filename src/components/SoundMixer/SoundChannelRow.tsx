import { CloudRain, Coffee, Fan, Flame, Keyboard, Moon } from 'lucide-react';
import type { SoundChannelId } from '../../types';

interface SoundChannelRowProps {
  id: SoundChannelId;
  label: string;
  hint: string;
  enabled: boolean;
  volume: number;
  isMuted: boolean;
  onToggle: () => void;
  onVolumeChange: (volume: number) => void;
}

const CHANNEL_ICONS: Record<SoundChannelId, typeof CloudRain> = {
  rain: CloudRain,
  cafe: Coffee,
  keyboard: Keyboard,
  fireplace: Flame,
  night: Moon,
  fan: Fan,
};

export function SoundChannelRow({
  id,
  label,
  hint,
  enabled,
  volume,
  isMuted,
  onToggle,
  onVolumeChange,
}: SoundChannelRowProps) {
  const Icon = CHANNEL_ICONS[id];
  const percent = Math.round(volume * 100);
  const visuallyActive = enabled && !isMuted && volume > 0;

  return (
    <div
      className={`rounded-2xl border p-3.5 transition-colors ${
        visuallyActive
          ? 'border-[var(--accent-primary)]/40 bg-[var(--accent-primary-soft)]/55'
          : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)]/65'
      }`}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <span
            aria-hidden="true"
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition-colors ${
              visuallyActive
                ? 'border-[var(--accent-primary)]/40 bg-[var(--bg-surface)] text-[var(--accent-primary)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
            }`}
          >
            <Icon className="h-[18px] w-[18px]" strokeWidth={1.85} />
          </span>

          <div className="min-w-0">
            <p className="text-sm font-medium text-[var(--text-primary)] truncate">{label}</p>
            <p className="text-xs text-[var(--text-muted)] truncate">{hint}</p>
          </div>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-label={`Bật hoặc tắt ${label}`}
          onClick={onToggle}
          className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
            enabled
              ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]'
              : 'border-[var(--border-strong)] bg-[var(--bg-surface)]'
          }`}
        >
          <span
            className={`inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${
              enabled ? 'translate-x-[22px]' : 'translate-x-[3px]'
            }`}
          />
        </button>
      </div>

      <div className="mt-3 flex items-center gap-3">
        <input
          type="range"
          min={0}
          max={100}
          step={1}
          value={percent}
          aria-label={`Âm lượng ${label}`}
          onChange={(e) => onVolumeChange(Number(e.target.value) / 100)}
          className="analog-slider flex-1"
          style={{
            opacity: enabled && !isMuted ? 1 : 0.55,
          }}
        />
        <span className="font-mono-timer w-10 text-right text-xs font-medium text-[var(--text-secondary)]">
          {percent}%
        </span>
      </div>
    </div>
  );
}
