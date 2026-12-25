import { useCallback, useRef } from 'react';

export interface GlidingHighlightGroupProps {
  children: React.ReactNode;
  className?: string;
  itemSelector?: string;
  role?: React.AriaRole;
  ariaLabel?: string;
  dataTestId?: string;
}

const DEFAULT_SELECTOR = 'button:not(:disabled), [role="tab"], [data-glide-item]';

/**
 * Reusable React Bits-inspired gliding hover/focus highlight pill.
 * Snaps cleanly on first hover entry (no fly-in from 0,0), then glides smoothly
 * across interactive controls with theme-matched amber/terracotta accent tint.
 */
export function GlidingHighlightGroup({
  children,
  className = '',
  itemSelector = DEFAULT_SELECTOR,
  role,
  ariaLabel,
  dataTestId,
}: GlidingHighlightGroupProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const pillRef = useRef<HTMLDivElement>(null);
  const isVisibleRef = useRef(false);
  const lastTargetRef = useRef<HTMLElement | null>(null);

  const moveToTarget = useCallback(
    (target: HTMLElement | null) => {
      const container = containerRef.current;
      const pill = pillRef.current;
      if (!container || !pill || !target) return;
      if (target === lastTargetRef.current && isVisibleRef.current) return;

      const cRect = container.getBoundingClientRect();
      const tRect = target.getBoundingClientRect();
      const x = tRect.left - cRect.left + container.scrollLeft;
      const y = tRect.top - cRect.top + container.scrollTop;
      const borderRadius = window.getComputedStyle(target).borderRadius || '12px';

      const reduced =
        typeof window !== 'undefined' &&
        window.matchMedia &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      if (!isVisibleRef.current || reduced) {
        pill.style.transition = 'opacity 160ms ease';
      } else {
        pill.style.transition =
          'transform 280ms cubic-bezier(0.22, 1, 0.36, 1), width 280ms cubic-bezier(0.22, 1, 0.36, 1), height 280ms cubic-bezier(0.22, 1, 0.36, 1), border-radius 220ms ease, opacity 160ms ease';
      }

      pill.style.width = `${tRect.width}px`;
      pill.style.height = `${tRect.height}px`;
      pill.style.borderRadius = borderRadius;
      pill.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
      pill.style.opacity = '1';

      isVisibleRef.current = true;
      lastTargetRef.current = target;
    },
    [],
  );

  const hidePill = useCallback(() => {
    const pill = pillRef.current;
    if (pill) {
      pill.style.opacity = '0';
    }
    isVisibleRef.current = false;
    lastTargetRef.current = null;
  }, []);

  const findItem = (rawTarget: EventTarget | null): HTMLElement | null => {
    const container = containerRef.current;
    if (!container || !(rawTarget instanceof HTMLElement)) return null;
    const match = rawTarget.closest(itemSelector) as HTMLElement | null;
    if (!match || !container.contains(match)) return null;
    return match;
  };

  return (
    <div
      ref={containerRef}
      role={role}
      aria-label={ariaLabel}
      data-testid={dataTestId}
      className={`relative ${className}`}
      onMouseOver={(e) => {
        const item = findItem(e.target);
        if (item) moveToTarget(item);
      }}
      onFocusCapture={(e) => {
        const item = findItem(e.target);
        if (item) moveToTarget(item);
      }}
      onMouseLeave={hidePill}
      onBlurCapture={(e) => {
        const container = containerRef.current;
        if (!container?.contains(e.relatedTarget as Node | null)) {
          hidePill();
        }
      }}
    >
      <div
        ref={pillRef}
        data-testid="gliding-highlight"
        aria-hidden="true"
        className="pointer-events-none absolute left-0 top-0 z-10"
        style={{
          opacity: 0,
          backgroundColor: 'color-mix(in srgb, var(--accent-primary) 13%, transparent)',
          border: '1px solid color-mix(in srgb, var(--accent-primary) 38%, transparent)',
          boxShadow: '0 2px 10px color-mix(in srgb, var(--accent-primary) 14%, transparent)',
          willChange: 'transform, width, height, opacity',
        }}
      />
      {children}
    </div>
  );
}
