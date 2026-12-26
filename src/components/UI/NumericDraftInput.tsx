import { useEffect, useState } from 'react';

interface NumericDraftInputProps {
  value: number;
  min: number;
  max: number;
  step?: number;
  ariaLabel: string;
  className?: string;
  autoFocus?: boolean;
  onCommit: (value: number) => void;
}

/**
 * Controlled numeric input that keeps a temporary string draft while the user
 * edits (allowing empty/intermediate values without fighting keystrokes).
 * Validates, clamps (`min..max`), and commits ONLY on blur or Enter.
 * Pressing Escape reverts cleanly to the last committed value.
 */
export function NumericDraftInput({
  value,
  min,
  max,
  step = 1,
  ariaLabel,
  className = '',
  autoFocus = false,
  onCommit,
}: NumericDraftInputProps) {
  const [draft, setDraft] = useState(String(value));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setDraft(String(value));
    }
  }, [value, focused]);

  const commit = () => {
    const trimmed = draft.trim();
    if (!trimmed) {
      setDraft(String(value));
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) {
      setDraft(String(value));
      return;
    }
    const clamped = Math.max(min, Math.min(max, Math.round(parsed)));
    setDraft(String(clamped));
    if (clamped !== value) {
      onCommit(clamped);
    }
  };

  return (
    <input
      type="text"
      inputMode="numeric"
      pattern="[0-9]*"
      autoFocus={autoFocus}
      data-step={step}
      aria-label={ariaLabel}
      value={draft}
      onFocus={() => setFocused(true)}
      onChange={(e) => {
        // Allow digits only (and empty string while typing)
        const next = e.target.value.replace(/[^\d]/g, '');
        setDraft(next);
      }}
      onBlur={() => {
        setFocused(false);
        commit();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          (e.currentTarget as HTMLInputElement).blur();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          setDraft(String(value));
          setFocused(false);
          (e.currentTarget as HTMLInputElement).blur();
        }
      }}
      className={className}
    />
  );
}
