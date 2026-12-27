import { useEffect, useRef, useState } from 'react';
import {
  Cloud,
  CloudOff,
  CloudRain,
  Download,
  ExternalLink,
  LampDesk,
  Loader2,
  Mail,
  MousePointer2,
  Music2,
  PictureInPicture2,
  Settings2,
  Sun,
  Upload,
  User,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useThemeStore } from '../stores/useThemeStore';
import { ALL_CHANNEL_IDS, useAudioStore } from '../stores/useAudioStore';
import { useAuthStore } from '../stores/useAuthStore';
import { useStudyRoomStore } from '../stores/useStudyRoomStore';
import { exportBackupJson, importBackupJson } from '../utils/backup';
import { BRAND } from '../constants/brand';
import { GlidingHighlightGroup } from './UI/GlidingHighlightGroup';

const SHORTCUTS = [
  { key: 'Space', label: 'Bắt đầu / tạm dừng đồng hồ' },
  { key: 'R', label: 'Đặt lại đồng hồ hiện tại' },
  { key: 'M', label: 'Tắt / bật tiếng nhanh' },
  { key: 'F', label: 'Mở / đóng chế độ Zen' },
  { key: 'Esc', label: 'Thoát Zen / đóng cửa sổ' },
];

export function Header() {
  const theme = useThemeStore((s) => s.theme);
  const toggleTheme = useThemeStore((s) => s.toggleTheme);
  const blobCursorEnabled = useThemeStore((s) => s.blobCursorEnabled);
  const toggleBlobCursor = useThemeStore((s) => s.toggleBlobCursor);
  const miniTimerOnMinimize = useThemeStore((s) => s.miniTimerOnMinimize);
  const toggleMiniTimerOnMinimize = useThemeStore((s) => s.toggleMiniTimerOnMinimize);

  const isMuted = useAudioStore((s) => s.isMuted);
  const isEngineActive = useAudioStore((s) => s.isEngineActive);
  const toggleMute = useAudioStore((s) => s.toggleMute);
  const playingYoutubeId = useAudioStore((s) => s.playingYoutubeId);
  const quickPlayTrack = useAudioStore((s) => s.quickPlayTrack);
  const youtubeMuted = useAudioStore((s) => s.youtubeMuted);
  const toggleYoutubeMute = useAudioStore((s) => s.toggleYoutubeMute);
  const channels = useAudioStore((s) => s.channels);
  const rainVisualEnabled = useAudioStore((s) => s.rainVisualEnabled);
  const toggleRainVisual = useAudioStore((s) => s.toggleRainVisual);

  const user = useAuthStore((s) => s.user);
  const studyDisplayName = useStudyRoomStore((s) => s.displayName);
  const syncStatus = useAuthStore((s) => s.syncStatus);
  const hasPendingOfflineChanges = useAuthStore((s) => s.hasPendingOfflineChanges);
  const setAuthModalOpen = useAuthStore((s) => s.setModalOpen);
  const metaName =
    typeof user?.user_metadata?.display_name === 'string'
      ? user.user_metadata.display_name.trim()
      : '';
  const shortUserLabel =
    metaName || studyDisplayName.trim() || (user?.email ? user.email.split('@')[0] : '');

  const [menuOpen, setMenuOpen] = useState(false);
  const [backupNotice, setBackupNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const anyEnabled = ALL_CHANNEL_IDS.some((id) => channels[id]?.enabled);
  const isSoundPlaying = isEngineActive && anyEnabled && !isMuted;

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        triggerRef.current?.focus();
      }
    };
    const onOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        menuRef.current &&
        !menuRef.current.contains(target) &&
        triggerRef.current &&
        !triggerRef.current.contains(target)
      ) {
        setMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onOutside);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onOutside);
    };
  }, [menuOpen]);

  const handleExport = () => {
    const fileName = exportBackupJson();
    setBackupNotice({ type: 'ok', text: `Đã xuất ${fileName}` });
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const text = await file.text();
    const res = importBackupJson(text);
    if (res.ok) {
      setBackupNotice({ type: 'ok', text: 'Đã khôi phục dữ liệu thành công.' });
    } else {
      setBackupNotice({ type: 'err', text: res.error });
    }
  };

  return (
    <header className="relative flex flex-wrap items-center justify-between gap-2.5 pb-5 border-b border-[var(--border-subtle)]">
      <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
        <span
          aria-hidden="true"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--accent-primary)] shadow-sm"
        >
          <LampDesk className="h-5 w-5" strokeWidth={1.75} />
        </span>
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
            <h1 className="font-serif-display text-lg sm:text-2xl font-medium tracking-tight text-[var(--text-primary)] leading-tight whitespace-nowrap">
              {BRAND.appName}
            </h1>
            <span className="font-mono-timer hidden sm:inline-flex shrink-0 rounded-md border border-[var(--accent-primary)]/30 bg-[var(--accent-primary-soft)] px-1.5 py-0.5 text-[10px] sm:text-[11px] font-medium text-[var(--accent-primary)] leading-none">
              by {BRAND.name}
            </span>
          </div>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)] whitespace-nowrap">
            <span className="sm:hidden">Góc bàn yên tĩnh • {BRAND.name}</span>
            <span className="hidden sm:inline">Góc bàn yên tĩnh • Offline 100%</span>
          </p>
        </div>
      </div>

      <GlidingHighlightGroup
        dataTestId="header-glider"
        className="flex items-center gap-1.5 sm:gap-2 shrink-0"
      >
        {/* Account & Cloud Sync button */}
        <button
          type="button"
          onClick={() => setAuthModalOpen(true)}
          data-sync-status={syncStatus}
          data-pending-sync={hasPendingOfflineChanges ? 'true' : 'false'}
          aria-label={user ? 'Mở tài khoản và trạng thái đồng bộ' : 'Đăng nhập tài khoản'}
          title={
            user
              ? syncStatus === 'offline'
                ? 'Ngoại tuyến — dữ liệu lưu trên máy, sẽ tự đồng bộ khi có mạng'
                : `${user.email} — Đồng bộ cloud`
              : 'Đăng nhập để đồng bộ'
          }
          className={`inline-flex h-11 w-11 sm:h-10 sm:w-auto items-center justify-center gap-1.5 rounded-xl border sm:px-3 text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
            user
              ? syncStatus === 'error'
                ? 'border-[var(--accent-danger)]/40 bg-[var(--accent-danger-soft)] text-[var(--accent-danger)]'
                : syncStatus === 'offline'
                  ? 'border-[var(--accent-primary)]/45 bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]'
                  : 'border-[var(--accent-secondary)]/45 bg-[var(--accent-secondary-soft)] text-[var(--accent-secondary)]'
              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]'
          }`}
        >
          {user ? (
            syncStatus === 'syncing' ? (
              <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
            ) : syncStatus === 'error' || syncStatus === 'offline' ? (
              <CloudOff className="h-4 w-4 shrink-0" strokeWidth={1.85} />
            ) : (
              <Cloud className="h-4 w-4 shrink-0" strokeWidth={1.85} />
            )
          ) : (
            <User className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" strokeWidth={1.85} />
          )}
          <span className="hidden lg:inline max-w-[110px] truncate">
            {user ? shortUserLabel : 'Đăng nhập'}
          </span>
        </button>

        <button
          type="button"
          onClick={toggleMute}
          aria-label={isMuted ? 'Bật lại âm thanh nền' : 'Tắt âm thanh nền'}
          aria-pressed={isMuted}
          title={isMuted ? 'Bật lại âm thanh nền (M)' : 'Tắt âm thanh nền (M)'}
          className={`inline-flex h-11 w-11 sm:h-10 sm:w-auto items-center justify-center gap-1.5 rounded-xl border sm:px-3 text-sm font-medium transition-colors cursor-pointer ${
            isMuted
              ? 'border-[var(--accent-danger)]/40 bg-[var(--accent-danger-soft)] text-[var(--accent-danger)]'
              : isSoundPlaying
                ? 'border-[var(--accent-primary)]/40 bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
          }`}
        >
          {isMuted ? (
            <VolumeX className="h-4 w-4 shrink-0" strokeWidth={1.85} />
          ) : (
            <Volume2 className="h-4 w-4 shrink-0" strokeWidth={1.85} />
          )}
          <span className="hidden sm:inline">{isMuted ? 'Tắt nền' : 'Âm nền'}</span>
        </button>

        {(playingYoutubeId || quickPlayTrack) && (
          <button
            type="button"
            onClick={toggleYoutubeMute}
            aria-label={youtubeMuted ? 'Bật tiếng nhạc YouTube' : 'Tắt tiếng nhạc YouTube'}
            aria-pressed={youtubeMuted}
            title={youtubeMuted ? 'Bật tiếng nhạc YouTube' : 'Tắt tiếng nhạc YouTube'}
            className={`inline-flex h-11 w-11 sm:h-10 sm:w-auto items-center justify-center gap-1.5 rounded-xl border sm:px-3 text-sm font-medium transition-colors cursor-pointer ${
              youtubeMuted
                ? 'border-[var(--accent-danger)]/40 bg-[var(--accent-danger-soft)] text-[var(--accent-danger)]'
                : 'border-[var(--accent-primary)]/40 bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]'
            }`}
          >
            {youtubeMuted ? (
              <VolumeX className="h-4 w-4 shrink-0" strokeWidth={1.85} />
            ) : (
              <Music2 className="h-4 w-4 shrink-0" strokeWidth={1.85} />
            )}
            <span className="hidden sm:inline">{youtubeMuted ? 'Tắt YT' : 'Nhạc YT'}</span>
          </button>
        )}

        <button
          type="button"
          onClick={toggleTheme}
          aria-label={
            theme === 'dark' ? 'Chuyển sang chế độ Giấy ban ngày' : 'Chuyển sang chế độ Đèn bàn tối'
          }
          title={theme === 'dark' ? 'Giấy ban ngày' : 'Đèn bàn tối'}
          className="inline-flex h-11 w-11 sm:h-10 sm:w-auto items-center justify-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] sm:px-3 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
        >
          {theme === 'dark' ? (
            <>
              <Sun className="h-4 w-4 text-[var(--accent-primary)] shrink-0" strokeWidth={1.85} />
              <span className="hidden md:inline">Giấy ban ngày</span>
            </>
          ) : (
            <>
              <LampDesk
                className="h-4 w-4 text-[var(--accent-primary)] shrink-0"
                strokeWidth={1.85}
              />
              <span className="hidden md:inline">Đèn bàn tối</span>
            </>
          )}
        </button>

        <button
          ref={triggerRef}
          type="button"
          onClick={() => {
            setBackupNotice(null);
            setMenuOpen((v) => !v);
          }}
          aria-label="Tiện ích và sao lưu dữ liệu"
          aria-expanded={menuOpen}
          title="Tiện ích & Sao lưu"
          className="inline-flex h-11 w-11 sm:h-10 sm:w-10 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
        >
          <Settings2 className="h-4 w-4" strokeWidth={1.85} />
        </button>
      </GlidingHighlightGroup>

      {/* Utilities / Backup / Shortcuts popover */}
      {menuOpen && (
        <div
          ref={menuRef}
          role="dialog"
          aria-label="Tiện ích và sao lưu dữ liệu"
          className="absolute right-0 top-12 z-40 w-80 max-w-[calc(100vw-2rem)] rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-popover)]"
        >
          <div className="mb-3 flex items-center justify-between">
            <span className="text-sm font-semibold text-[var(--text-primary)]">
              Tiện ích &amp; Sao lưu
            </span>
            <button
              type="button"
              onClick={() => setMenuOpen(false)}
              aria-label="Đóng tiện ích"
              className="rounded-lg p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Rain visual effect toggle */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-2.5">
              <div className="flex items-center gap-2 min-w-0">
                <CloudRain className="h-4 w-4 text-[var(--accent-primary)] shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-medium text-[var(--text-primary)]">Mưa rơi trên kính</p>
                  <p className="text-[11px] text-[var(--text-muted)] truncate">Hiện nhẹ khi bật tiếng mưa</p>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={rainVisualEnabled}
                aria-label="Hiệu ứng mưa rơi trên kính"
                onClick={toggleRainVisual}
                className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
                  rainVisualEnabled
                    ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]'
                    : 'border-[var(--border-strong)] bg-[var(--bg-surface)]'
                }`}
              >
                <span
                  className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-sm transition-transform ${
                    rainVisualEnabled ? 'translate-x-[17px]' : 'translate-x-[2px]'
                  }`}
                />
              </button>
            </div>

            {/* BlobCursor toggle */}
            <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-2.5">
              <div className="flex items-center gap-2 min-w-0">
                <MousePointer2 className="h-4 w-4 text-[var(--accent-primary)] shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-medium text-[var(--text-primary)]">Con trỏ giọt mực</p>
                  <p className="text-[11px] text-[var(--text-muted)] truncate">Ẩn chuột gốc • đồng bộ màu giao diện</p>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={blobCursorEnabled}
                aria-label="Con trỏ giọt mực (Blob)"
                onClick={toggleBlobCursor}
                className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
                  blobCursorEnabled
                    ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]'
                    : 'border-[var(--border-strong)] bg-[var(--bg-surface)]'
                }`}
              >
                <span
                  className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-sm transition-transform ${
                    blobCursorEnabled ? 'translate-x-[17px]' : 'translate-x-[2px]'
                  }`}
                />
              </button>
            </div>

            {/* Minimize to floating mini-timer toggle */}
            <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-2.5">
              <div className="flex items-center gap-2 min-w-0">
                <PictureInPicture2 className="h-4 w-4 text-[var(--accent-primary)] shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-medium text-[var(--text-primary)]">Đồng hồ nổi khi thu nhỏ</p>
                  <p className="text-[11px] text-[var(--text-muted)] truncate">Thu xuống thanh tác vụ &amp; hiện đồng hồ nổi</p>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={miniTimerOnMinimize}
                aria-label="Đồng hồ nổi khi thu nhỏ"
                onClick={toggleMiniTimerOnMinimize}
                className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
                  miniTimerOnMinimize
                    ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]'
                    : 'border-[var(--border-strong)] bg-[var(--bg-surface)]'
                }`}
              >
                <span
                  className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-sm transition-transform ${
                    miniTimerOnMinimize ? 'translate-x-[17px]' : 'translate-x-[2px]'
                  }`}
                />
              </button>
            </div>
          </div>

          {/* Backup JSON */}
          <div className="mt-3 border-t border-[var(--border-subtle)] pt-3">
            <p className="mb-2 text-xs font-medium text-[var(--text-secondary)]">
              Sao lưu dữ liệu cục bộ (.json)
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleExport}
                className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
              >
                <Download className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                <span>Xuất sao lưu</span>
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
              >
                <Upload className="h-3.5 w-3.5 text-[var(--accent-secondary)]" />
                <span>Nhập sao lưu</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                className="hidden"
                onChange={handleImportFile}
              />
            </div>

            {backupNotice && (
              <p
                role="status"
                className={`mt-2 text-[11px] font-medium ${
                  backupNotice.type === 'ok'
                    ? 'text-[var(--accent-secondary)]'
                    : 'text-[var(--accent-danger)]'
                }`}
              >
                {backupNotice.text}
              </p>
            )}
          </div>

          {/* Keyboard shortcuts cheat sheet */}
          <div className="mt-3 border-t border-[var(--border-subtle)] pt-3">
            <p className="mb-2 text-xs font-medium text-[var(--text-secondary)]">Phím tắt nhanh</p>
            <ul className="space-y-1.5 text-xs">
              {SHORTCUTS.map((sc) => (
                <li key={sc.key} className="flex items-center justify-between gap-2">
                  <span className="text-[var(--text-secondary)]">{sc.label}</span>
                  <kbd className="font-mono-timer shrink-0 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-primary)]">
                    {sc.key}
                  </kbd>
                </li>
              ))}
            </ul>
          </div>

          {/* Brand copyright & contact */}
          <div className="mt-3 border-t border-[var(--border-subtle)] pt-3">
            <p className="mb-2 text-xs font-medium text-[var(--text-secondary)]">
              Bản quyền &amp; Liên hệ
            </p>
            <p className="mb-2 text-[11px] text-[var(--text-muted)]">
              © {BRAND.year} {BRAND.name} • {BRAND.appName}
            </p>
            <div className="flex flex-col gap-1.5">
              <a
                href={BRAND.emailHref}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 px-2.5 py-1.5 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
              >
                <Mail className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" strokeWidth={1.85} />
                <span className="truncate">{BRAND.email}</span>
              </a>
              <a
                href={BRAND.githubUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-between gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 px-2.5 py-1.5 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
              >
                <span className="inline-flex items-center gap-1.5 min-w-0">
                  <svg
                    viewBox="0 0 16 16"
                    fill="currentColor"
                    aria-hidden="true"
                    className="h-3.5 w-3.5 shrink-0"
                  >
                    <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
                  </svg>
                  <span className="truncate">{BRAND.githubDisplay}</span>
                </span>
                <ExternalLink className="h-3 w-3 shrink-0 text-[var(--text-muted)]" strokeWidth={1.85} />
              </a>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
