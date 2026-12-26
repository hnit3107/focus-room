import { useEffect, useRef } from 'react';
import { useAudioStore } from '../../stores/useAudioStore';
import { useThemeStore } from '../../stores/useThemeStore';

interface RainDrop {
  x: number;
  y: number;
  len: number;
  speed: number;
  alpha: number;
}

/**
 * Subtle translucent rain streaks overlay shown gently behind cards
 * only while Rain sound is actively playing and the user enables the visual effect.
 */
export function RainOverlay() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rainVisualEnabled = useAudioStore((s) => s.rainVisualEnabled);
  const isEngineActive = useAudioStore((s) => s.isEngineActive);
  const isMuted = useAudioStore((s) => s.isMuted);
  const masterVolume = useAudioStore((s) => s.masterVolume);
  const rainEnabled = useAudioStore((s) => s.channels.rain?.enabled ?? false);
  const rainVolume = useAudioStore((s) => s.channels.rain?.volume ?? 0);
  const theme = useThemeStore((s) => s.theme);

  const shouldRender =
    rainVisualEnabled &&
    isEngineActive &&
    !isMuted &&
    rainEnabled &&
    rainVolume > 0 &&
    masterVolume > 0;

  useEffect(() => {
    if (!shouldRender) return;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let width = window.innerWidth;
    let height = window.innerHeight;

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = width;
      canvas.height = height;
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const intensity = Math.max(0.2, Math.min(1, rainVolume * Math.max(0.4, masterVolume)));
    const dropCount = Math.round(28 + intensity * 48);
    const drops: RainDrop[] = Array.from({ length: dropCount }, () => ({
      x: Math.random() * (width + 120),
      y: Math.random() * height,
      len: 14 + Math.random() * 20,
      speed: 3.4 + Math.random() * 3.8,
      alpha: 0.06 + Math.random() * (0.14 * intensity),
    }));

    const strokeRgb = theme === 'dark' ? '235, 224, 205' : '90, 108, 122';

    const draw = () => {
      if (document.hidden) {
        rafId = 0;
        return;
      }

      ctx.clearRect(0, 0, width, height);
      ctx.lineWidth = 1;
      ctx.lineCap = 'round';

      for (let i = 0; i < drops.length; i += 1) {
        const d = drops[i];
        ctx.strokeStyle = `rgba(${strokeRgb}, ${d.alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(d.x, d.y);
        ctx.lineTo(d.x - d.len * 0.16, d.y + d.len);
        ctx.stroke();

        d.x -= d.speed * 0.16;
        d.y += d.speed;

        if (d.y > height + 30 || d.x < -30) {
          d.y = -20 - Math.random() * 80;
          d.x = Math.random() * (width + 120);
        }
      }

      rafId = window.requestAnimationFrame(draw);
    };

    const handleVisibility = () => {
      if (document.hidden) {
        if (rafId) {
          window.cancelAnimationFrame(rafId);
          rafId = 0;
        }
      } else if (!rafId) {
        rafId = window.requestAnimationFrame(draw);
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    if (!document.hidden) {
      rafId = window.requestAnimationFrame(draw);
    }

    return () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
      }
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('resize', resize);
    };
  }, [shouldRender, rainVolume, masterVolume, theme]);

  if (!shouldRender) return null;

  return (
    <canvas
      ref={canvasRef}
      data-testid="rain-overlay"
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0"
    />
  );
}
