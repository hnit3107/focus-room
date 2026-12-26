import { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  DoorOpen,
  Pause,
  Play,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  generateRoomCode,
  normalizeRoomCode,
  useStudyRoomStore,
} from '../../stores/useStudyRoomStore';
import { MODE_LABELS } from '../../stores/usePomodoroStore';
import { formatTimer } from '../../utils/format';

const QUICK_CHEERS = [
  '☕ Tập trung nhé!',
  '🔥 Cố lên!',
  '🎉 Xong phiên!',
  '🌧️ Chill thôi!',
];

export function StudyRoomPanel() {
  const clientId = useStudyRoomStore((s) => s.clientId);
  const displayName = useStudyRoomStore((s) => s.displayName);
  const roomCode = useStudyRoomStore((s) => s.roomCode);
  const connectionStatus = useStudyRoomStore((s) => s.connectionStatus);
  const errorMsg = useStudyRoomStore((s) => s.errorMsg);
  const members = useStudyRoomStore((s) => s.members);
  const cheers = useStudyRoomStore((s) => s.cheers);
  const shareTask = useStudyRoomStore((s) => s.shareTask);
  const syncTimerWithRoom = useStudyRoomStore((s) => s.syncTimerWithRoom);

  const setDisplayName = useStudyRoomStore((s) => s.setDisplayName);
  const setShareTask = useStudyRoomStore((s) => s.setShareTask);
  const setSyncTimerWithRoom = useStudyRoomStore((s) => s.setSyncTimerWithRoom);
  const joinRoom = useStudyRoomStore((s) => s.joinRoom);
  const leaveRoom = useStudyRoomStore((s) => s.leaveRoom);
  const sendCheer = useStudyRoomStore((s) => s.sendCheer);
  const broadcastRoomTimer = useStudyRoomStore((s) => s.broadcastRoomTimer);

  const [codeInput, setCodeInput] = useState('');
  const [nameDraft, setNameDraft] = useState(displayName);
  const [copiedLink, setCopiedLink] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Auto-fill room code from URL query `?room=CODE`
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const fromUrl = params.get('room');
      if (fromUrl) {
        setCodeInput(normalizeRoomCode(fromUrl));
      }
    } catch {
      // Ignore
    }
  }, []);

  // Live 1s clock to render every friend's countdown locally without flooding Realtime Presence
  useEffect(() => {
    if (!roomCode) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [roomCode]);

  // Clean up Realtime subscription if unmounted
  useEffect(() => {
    return () => {
      if (useStudyRoomStore.getState().roomCode) {
        useStudyRoomStore.getState().leaveRoom();
      }
    };
  }, []);

  const handleCreateRoom = () => {
    const code = generateRoomCode();
    setDisplayName(nameDraft);
    joinRoom(code, nameDraft);
  };

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!codeInput.trim()) return;
    setDisplayName(nameDraft);
    joinRoom(codeInput, nameDraft);
  };

  const handleCopyInvite = async () => {
    if (!roomCode) return;
    const base =
      window.location.protocol === 'app:'
        ? 'https://phong-hoc-nho-3107.vercel.app/'
        : `${window.location.origin}${window.location.pathname}`;
    const url = `${base}?room=${encodeURIComponent(roomCode)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // Fallback
    }
  };

  return (
    <section
      aria-label="Phòng học chung với bạn bè"
      data-testid="study-room-panel"
      className="surface-card rounded-3xl p-5 sm:p-6"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Users className="h-4 w-4 text-[var(--accent-primary)] shrink-0" strokeWidth={1.9} />
          <div className="min-w-0">
            <h2 className="font-serif-display text-lg font-medium text-[var(--text-primary)] leading-tight">
              Phòng học chung
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Học cùng bạn bè theo thời gian thực (Realtime)
            </p>
          </div>
        </div>

        {roomCode && (
          <span
            data-room-status={connectionStatus}
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium ${
              connectionStatus === 'connected'
                ? 'border-[var(--accent-secondary)]/45 bg-[var(--accent-secondary-soft)] text-[var(--accent-secondary)]'
                : connectionStatus === 'error'
                  ? 'border-[var(--accent-danger)]/45 bg-[var(--accent-danger-soft)] text-[var(--accent-danger)]'
                  : 'border-[var(--accent-primary)]/40 bg-[var(--accent-primary-soft)] text-[var(--accent-primary)]'
            }`}
          >
            {connectionStatus === 'error' ? (
              <WifiOff className="h-3 w-3 shrink-0" />
            ) : (
              <Wifi className="h-3 w-3 shrink-0" />
            )}
            <span>
              {connectionStatus === 'connected'
                ? `${members.length || 1} người đang học`
                : connectionStatus === 'error'
                  ? 'Lỗi kết nối'
                  : 'Đang kết nối...'}
            </span>
          </span>
        )}
      </div>

      {!roomCode ? (
        <div className="mt-4 space-y-3">
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
              Tên hiển thị của bạn
            </span>
            <input
              type="text"
              value={nameDraft}
              maxLength={24}
              onChange={(e) => setNameDraft(e.target.value)}
              placeholder="Ví dụ: Minh, Linh, 3107..."
              className="min-h-[44px] sm:min-h-0 sm:h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/65 px-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
            />
          </label>

          <div className="flex flex-col sm:flex-row gap-2">
            <button
              type="button"
              onClick={handleCreateRoom}
              data-testid="create-study-room-btn"
              className="inline-flex min-h-[44px] sm:min-h-0 sm:h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[var(--accent-primary)] px-4 text-xs sm:text-sm font-semibold text-[var(--accent-primary-contrast)] hover:opacity-92 transition-opacity cursor-pointer"
            >
              <Users className="h-4 w-4 shrink-0" />
              <span>Tạo phòng mới</span>
            </button>

            <form onSubmit={handleJoinSubmit} className="flex flex-1 gap-2 min-w-0">
              <input
                type="text"
                value={codeInput}
                onChange={(e) => setCodeInput(normalizeRoomCode(e.target.value))}
                placeholder="Mã phòng (vd: 3107-A4K)"
                aria-label="Nhập mã phòng học chung"
                className="font-mono-timer min-h-[44px] sm:min-h-0 sm:h-10 flex-1 min-w-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-xs sm:text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
              />
              <button
                type="submit"
                disabled={!codeInput.trim()}
                className="inline-flex min-h-[44px] sm:min-h-0 sm:h-10 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 text-xs sm:text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-40 cursor-pointer"
              >
                Vào phòng
              </button>
            </form>
          </div>

          {errorMsg && (
            <p role="alert" className="text-xs font-medium text-[var(--accent-danger)]">
              {errorMsg}
            </p>
          )}
        </div>
      ) : (
        <div className="mt-4 space-y-3.5">
          {/* Room code + invite + leave */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-3">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-xs text-[var(--text-secondary)]">Mã phòng:</span>
              <span
                data-testid="active-room-code"
                className="font-mono-timer rounded-lg border border-[var(--accent-primary)]/35 bg-[var(--accent-primary-soft)] px-2 py-0.5 text-xs sm:text-sm font-semibold text-[var(--accent-primary)]"
              >
                {roomCode}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleCopyInvite}
                className="inline-flex min-h-[44px] sm:min-h-0 sm:h-8 items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
              >
                {copiedLink ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[var(--accent-secondary)]" />
                    <span>Đã chép link</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                    <span>Chép link mời</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={leaveRoom}
                className="inline-flex min-h-[44px] sm:min-h-0 sm:h-8 items-center gap-1 rounded-xl border border-[var(--accent-danger)]/35 bg-[var(--accent-danger-soft)] px-3 text-xs font-medium text-[var(--accent-danger)] hover:opacity-90 cursor-pointer"
              >
                <DoorOpen className="h-3.5 w-3.5" />
                <span>Rời phòng</span>
              </button>
            </div>
          </div>

          {errorMsg && (
            <p role="alert" className="text-xs font-medium text-[var(--accent-danger)]">
              {errorMsg}
            </p>
          )}

          {/* Member list with live ticking countdowns */}
          <div className="space-y-2">
            {members.map((m) => {
              const isSelf = m.clientId === clientId;
              const liveRemaining =
                m.status === 'running' && m.endTime
                  ? Math.max(0, m.endTime - nowMs)
                  : m.remainingMs;
              return (
                <div
                  key={m.clientId}
                  className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/45 px-3 py-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`h-2 w-2 rounded-full shrink-0 ${
                          m.status === 'running' ? 'animate-pulse' : ''
                        }`}
                        style={{
                          backgroundColor:
                            m.status === 'running'
                              ? m.mode === 'focus'
                                ? 'var(--accent-primary)'
                                : 'var(--accent-secondary)'
                              : 'var(--text-muted)',
                        }}
                      />
                      <span className="truncate text-xs sm:text-sm font-medium text-[var(--text-primary)]">
                        {m.name} {isSelf ? '(bạn)' : ''}
                      </span>
                      <span className="text-[11px] text-[var(--text-muted)] shrink-0">
                        • {MODE_LABELS[m.mode]}
                      </span>
                    </div>
                    {m.pinnedTask && (
                      <p className="mt-0.5 truncate text-[11px] text-[var(--text-secondary)]">
                        Đang làm: {m.pinnedTask}
                      </p>
                    )}
                  </div>

                  <span className="font-mono-timer shrink-0 text-sm font-semibold text-[var(--text-primary)]">
                    {formatTimer(liveRemaining)}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Room sync controls & privacy switches */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[var(--border-subtle)]">
            <div className="flex flex-wrap items-center gap-3 text-[11px] text-[var(--text-secondary)]">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={shareTask}
                  onChange={(e) => setShareTask(e.target.checked)}
                  className="accent-[var(--accent-primary)]"
                />
                <span>Hiện việc đang ghim</span>
              </label>

              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={syncTimerWithRoom}
                  onChange={(e) => setSyncTimerWithRoom(e.target.checked)}
                  className="accent-[var(--accent-primary)]"
                />
                <span>Đồng bộ giờ với phòng</span>
              </label>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => broadcastRoomTimer('start')}
                className="inline-flex min-h-[44px] sm:min-h-0 sm:h-8 items-center gap-1 rounded-xl bg-[var(--accent-primary)] px-2.5 text-xs font-semibold text-[var(--accent-primary-contrast)] hover:opacity-92 cursor-pointer"
              >
                <Play className="h-3 w-3 fill-current" />
                <span>Chạy cùng phòng</span>
              </button>
              <button
                type="button"
                onClick={() => broadcastRoomTimer('pause')}
                className="inline-flex min-h-[44px] sm:min-h-0 sm:h-8 items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
              >
                <Pause className="h-3 w-3" />
                <span>Dừng</span>
              </button>
            </div>
          </div>

          {/* Quick cozy study cheers */}
          <div className="pt-1 border-t border-[var(--border-subtle)]">
            <div className="flex flex-wrap gap-1.5">
              {QUICK_CHEERS.map((msg) => (
                <button
                  key={msg}
                  type="button"
                  onClick={() => sendCheer(msg)}
                  className="inline-flex min-h-[44px] sm:min-h-0 sm:h-8 items-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/70 px-2.5 text-xs text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
                >
                  {msg}
                </button>
              ))}
            </div>

            {cheers.length > 0 && (
              <div className="mt-2.5 space-y-1">
                {cheers.slice(0, 4).map((c) => (
                  <p
                    key={c.id}
                    className="text-[11px] text-[var(--text-secondary)] truncate"
                  >
                    <span className="font-semibold text-[var(--text-primary)]">{c.from}:</span>{' '}
                    {c.text}
                  </p>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
