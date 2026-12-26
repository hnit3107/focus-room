import { useEffect, useRef, useState } from 'react';
import { Check, Copy, ExternalLink, Mail } from 'lucide-react';
import { BRAND } from '../constants/brand';
import { GlidingHighlightGroup } from './UI/GlidingHighlightGroup';

function GithubMarkIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
    </svg>
  );
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function Footer() {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const handleCopyEmail = async () => {
    const ok = await copyText(BRAND.email);
    if (!ok) return;
    setCopied(true);
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      setCopied(false);
    }, 2000);
  };

  return (
    <footer
      data-testid="brand-footer"
      className="mt-10 border-t border-[var(--border-subtle)] pt-6 pb-4"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        {/* Brand & copyright colophon */}
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono-timer inline-flex items-center rounded-lg border border-[var(--accent-primary)]/35 bg-[var(--accent-primary-soft)] px-2 py-0.5 text-xs font-semibold tracking-wider text-[var(--accent-primary)]">
              {BRAND.name}
            </span>
            <span className="font-serif-display text-sm font-medium text-[var(--text-primary)]">
              {BRAND.appName}
            </span>
            <span className="text-xs text-[var(--text-secondary)]">
              © {BRAND.year} {BRAND.name}. Bảo lưu mọi quyền.
            </span>
          </div>
          <p className="text-xs text-[var(--text-muted)]">
            Lưu cục bộ trên trình duyệt • Đăng nhập để đồng bộ tiến trình qua đám mây
          </p>
        </div>

        {/* Contact links with gliding highlight */}
        <GlidingHighlightGroup
          dataTestId="footer-brand-glider"
          className="flex flex-wrap items-center gap-2"
        >
          <a
            href={BRAND.emailHref}
            data-glide-item
            title={`Gửi email tới ${BRAND.email}`}
            className="inline-flex min-h-[44px] sm:min-h-0 sm:h-9 max-w-full items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors"
          >
            <Mail className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" strokeWidth={1.85} />
            <span className="truncate">{BRAND.email}</span>
          </a>

          <button
            type="button"
            onClick={handleCopyEmail}
            aria-label={`Sao chép địa chỉ email ${BRAND.name}`}
            aria-live="polite"
            title={copied ? 'Đã sao chép email' : 'Sao chép email'}
            className={`inline-flex min-h-[44px] sm:min-h-0 sm:h-9 shrink-0 items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors cursor-pointer ${
              copied
                ? 'border-[var(--accent-secondary)]/45 bg-[var(--accent-secondary-soft)] text-[var(--accent-secondary)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
            }`}
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
                <span>Đã chép</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} />
                <span>Chép</span>
              </>
            )}
          </button>

          <a
            href={BRAND.githubUrl}
            target="_blank"
            rel="noopener noreferrer"
            data-glide-item
            title={`GitHub của ${BRAND.name} (${BRAND.githubUrl})`}
            className="inline-flex min-h-[44px] sm:min-h-0 sm:h-9 max-w-full items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors"
          >
            <GithubMarkIcon className="h-3.5 w-3.5 shrink-0 text-[var(--text-primary)]" />
            <span className="truncate">{BRAND.githubDisplay}</span>
            <ExternalLink className="h-3 w-3 shrink-0 text-[var(--text-muted)]" strokeWidth={1.85} />
          </a>
        </GlidingHighlightGroup>
      </div>
    </footer>
  );
}
