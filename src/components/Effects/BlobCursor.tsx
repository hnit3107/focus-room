import { useEffect, useRef, useState } from 'react';
import { useThemeStore } from '../../stores/useThemeStore';

export interface BlobCursorProps {
  blobType?: 'circle' | 'square';
  fillColor?: string;
  innerColor?: string;
  trailCount?: number;
  sizes?: number[];
  innerSizes?: number[];
  opacities?: number[];
  useFilter?: boolean;
  zIndex?: number;
  enabled?: boolean;
}

const INTERACTIVE_SELECTOR =
  'button, a, input[type="range"], input[type="checkbox"], select, [role="button"], [role="tab"], [role="switch"]';

/**
 * React Bits-inspired BlobCursor using SVG gooey filter (feGaussianBlur + feColorMatrix)
 * and a zero-re-render requestAnimationFrame spring-lerp trail.
 * Color-synchronized with the active Cozy Analog theme (dark amber #D98A4E / light terracotta #B85D3B).
 */
export function BlobCursor({
  blobType = 'circle',
  fillColor,
  innerColor,
  trailCount = 3,
  sizes = [13, 21, 10],
  innerSizes = [4, 6, 3],
  opacities = [0.92, 0.68, 0.52],
  useFilter = true,
  zIndex = 60,
  enabled = true,
}: BlobCursorProps) {
  const theme = useThemeStore((s) => s.theme);
  const blobCursorEnabled = useThemeStore((s) => s.blobCursorEnabled);

  const [canShow, setCanShow] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const blobRefs = useRef<Array<HTMLDivElement | null>>([]);
  const pointerPos = useRef({
    x: -200,
    y: -200,
    active: false,
    hoveringInteractive: false,
    pressing: false,
  });
  const blobPositions = useRef(
    Array.from({ length: trailCount }, () => ({ x: -200, y: -200 })),
  );

  // Sync colors seamlessly to the active theme
  const resolvedFill = fillColor ?? (theme === 'dark' ? '#D98A4E' : '#B85D3B');
  const resolvedInner = innerColor ?? (theme === 'dark' ? '#F3EDE2' : '#FFFDF8');
  const resolvedShadow =
    theme === 'dark' ? 'rgba(217, 138, 78, 0.34)' : 'rgba(184, 93, 59, 0.28)';
  const layerOpacity = theme === 'dark' ? 0.86 : 0.82;

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;

    const coarseQuery = window.matchMedia('(pointer: coarse)');
    const reducedQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

    const update = () => {
      setCanShow(!coarseQuery.matches && !reducedQuery.matches);
    };
    update();

    coarseQuery.addEventListener?.('change', update);
    reducedQuery.addEventListener?.('change', update);
    return () => {
      coarseQuery.removeEventListener?.('change', update);
      reducedQuery.removeEventListener?.('change', update);
    };
  }, []);

  const isActive = enabled && blobCursorEnabled && canShow;

  // Hide native OS cursor while the custom gooey ink-drop cursor is active
  useEffect(() => {
    const root = document.documentElement;
    if (isActive) {
      root.classList.add('hide-native-cursor');
    } else {
      root.classList.remove('hide-native-cursor');
    }
    return () => {
      root.classList.remove('hide-native-cursor');
    };
  }, [isActive]);

  useEffect(() => {
    if (!isActive) return;

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const wasActive = pointerPos.current.active;
      pointerPos.current.x = e.clientX;
      pointerPos.current.y = e.clientY;
      pointerPos.current.active = true;

      if (!wasActive) {
        // Snap trail on first appearance so it doesn't fly in from offscreen
        blobPositions.current.forEach((p) => {
          p.x = e.clientX;
          p.y = e.clientY;
        });
      }

      const target = e.target as HTMLElement | null;
      pointerPos.current.hoveringInteractive = Boolean(target?.closest(INTERACTIVE_SELECTOR));

      if (containerRef.current) {
        containerRef.current.style.opacity = String(layerOpacity);
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      pointerPos.current.pressing = true;
    };

    const onPointerUp = () => {
      pointerPos.current.pressing = false;
    };

    const onPointerLeave = () => {
      pointerPos.current.active = false;
      pointerPos.current.pressing = false;
      if (containerRef.current) {
        containerRef.current.style.opacity = '0';
      }
    };

    const onPointerEnter = () => {
      if (pointerPos.current.active && containerRef.current) {
        containerRef.current.style.opacity = String(layerOpacity);
      }
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    window.addEventListener('pointerup', onPointerUp, { passive: true });
    window.addEventListener('pointercancel', onPointerUp, { passive: true });
    document.addEventListener('pointerleave', onPointerLeave);
    document.addEventListener('pointerenter', onPointerEnter);

    let rafId = 0;
    let lastTime = performance.now();
    // Snappy leading blob for precision without the native arrow, silky liquid tail
    const speeds = [38, 16, 9];

    const animate = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const { x: tx, y: ty, hoveringInteractive, pressing } = pointerPos.current;

      for (let i = 0; i < trailCount; i += 1) {
        const pos = blobPositions.current[i];
        const speed = speeds[i] ?? Math.max(4, 18 - i * 4.5);
        const factor = 1 - Math.exp(-speed * dt);
        pos.x += (tx - pos.x) * factor;
        pos.y += (ty - pos.y) * factor;

        const el = blobRefs.current[i];
        if (el) {
          let scale = 1;
          if (i === 0 && pressing) {
            scale = 0.88;
          } else if (hoveringInteractive) {
            scale = i === 0 ? 1.18 : 1.08;
          }
          el.style.transform = `translate3d(${pos.x.toFixed(1)}px, ${pos.y.toFixed(1)}px, 0) translate(-50%, -50%) scale(${scale})`;
        }
      }

      rafId = window.requestAnimationFrame(animate);
    };

    rafId = window.requestAnimationFrame(animate);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      document.removeEventListener('pointerleave', onPointerLeave);
      document.removeEventListener('pointerenter', onPointerEnter);
    };
  }, [isActive, trailCount, layerOpacity]);

  if (!isActive) return null;

  return (
    <div
      ref={containerRef}
      data-testid="blob-cursor"
      data-blob-color={resolvedFill}
      data-hide-native-cursor={isActive ? 'true' : 'false'}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 overflow-hidden transition-opacity duration-300"
      style={{
        zIndex,
        opacity: pointerPos.current.active ? layerOpacity : 0,
      }}
    >
      {useFilter && (
        <svg className="absolute h-0 w-0" aria-hidden="true">
          <defs>
            <filter id="focus-blob-goo">
              <feGaussianBlur in="SourceGraphic" result="blur" stdDeviation="5" />
              <feColorMatrix
                in="blur"
                mode="matrix"
                values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 18 -7"
                result="goo"
              />
            </filter>
          </defs>
        </svg>
      )}

      <div
        className="pointer-events-none absolute inset-0"
        style={{
          filter: useFilter ? 'url(#focus-blob-goo)' : undefined,
        }}
      >
        {Array.from({ length: trailCount }).map((_, i) => {
          const size = sizes[i] ?? sizes[sizes.length - 1] ?? 24;
          const innerSize = innerSizes[i] ?? innerSizes[innerSizes.length - 1] ?? 6;
          const opacity = opacities[i] ?? 0.5;
          return (
            <div
              key={i}
              ref={(el) => {
                blobRefs.current[i] = el;
              }}
              className="pointer-events-none absolute left-0 top-0 will-change-transform"
              style={{
                width: `${size}px`,
                height: `${size}px`,
                borderRadius: blobType === 'circle' ? '9999px' : '8px',
                backgroundColor: resolvedFill,
                opacity,
                boxShadow: `0 6px 20px ${resolvedShadow}`,
                transition: 'background-color 0.3s ease',
              }}
            >
              <div
                className="pointer-events-none absolute rounded-full"
                style={{
                  width: `${innerSize}px`,
                  height: `${innerSize}px`,
                  top: `${Math.round(size * 0.28)}px`,
                  left: `${Math.round(size * 0.28)}px`,
                  backgroundColor: resolvedInner,
                  opacity: 0.72,
                  transition: 'background-color 0.3s ease',
                }}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}
