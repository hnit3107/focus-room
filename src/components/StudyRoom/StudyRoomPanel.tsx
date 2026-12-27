import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  DoorOpen,
  MessageCircle,
  Pencil,
  SendHorizontal,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import {
  generateRoomCode,
  normalizeRoomCode,
  useStudyRoomStore,
} from '../../stores/useStudyRoomStore';
import { useAuthStore } from '../../stores/useAuthStore';
import { formatDurationVi, formatTimer } from '../../utils/format';

const QUICK_CHEERS = [
  '☕ Tập trung nhé!',
  '🔥 Cố lên!',
  '🎉 Xong phiên!',
  '🌧️ Chill thôi!',
];

function formatClockHHMM(ts: number): string {
  try {
    return new Date(ts).toLocaleTimeString('vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  } catch {
    return '';
  }
}

export function StudyRoomPanel() {
  const clientId = useStudyRoomStore((s) => s.clientId);
  const displayName = useStudyRoomStore((s) => s.displayName);
  const roomCode = useStudyRoomStore((s) => s.roomCode);
  const connectionStatus = useStudyRoomStore((s) => s.connectionStatus);
  const errorMsg = useStudyRoomStore((s) => s.errorMsg);
  const members = useStudyRoomStore((s) => s.members);
  const messages = useStudyRoomStore((s) => s.messages);
  const shareTask = useStudyRoomStore((s) => s.shareTask);

  const setDisplayName = useStudyRoomStore((s) => s.setDisplayName);
  const setShareTask = useStudyRoomStore((s) => s.setShareTask);
  const joinRoom = useStudyRoomStore((s) => s.joinRoom);
  const leaveRoom = useStudyRoomStore((s) => s.leaveRoom);
  const sendMessage = useStudyRoomStore((s) => s.sendMessage);
  const sendCheer = useStudyRoomStore((s) => s.sendCheer);

  const [codeInput, setCodeInput] = useState('');
  const [nameDraft, setNameDraft] = useState(displayName);
  const [editingName, setEditingName] = useState(false);
  const [renameDraft, setRenameDraft] = useState(displayName);
  const [chatInput, setChatInput] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const chatListRef = useRef<HTMLDivElement | null>(null);

  // Keep local name drafts synced when displayName updates from Account modal / Supabase
  useEffect(() => {
    setNameDraft(displayName);
    if (!editingName) {
      setRenameDraft(displayName);
    }
  }, [displayName, editingName]);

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

  // Live 1s clock to render each member's personal focus countdown locally
  useEffect(() => {
    if (!roomCode) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [roomCode]);

  // Refresh clock immediately whenever member states update so new timers tick cleanly
  useEffect(() => {
    if (roomCode) {
      setNowMs(Date.now());
    }
  }, [roomCode, members]);

  // Auto-scroll chat feed container ONLY (never scrollIntoView so page doesn't jump)
  useEffect(() => {
    const el = chatListRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages.length]);

  // Clean up Realtime subscription if unmounted
  useEffect(() => {
    return () => {
      if (useStudyRoomStore.getState().roomCode) {
        useStudyRoomStore.getState().leaveRoom();
      }
    };
  }, []);

  const focusingCount = members.filter(
    (m) => m.mode === 'focus' && m.status === 'running',
  ).length;

  const handleSaveInlineRename = (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = renameDraft.trim().slice(0, 24);
    if (!trimmed) {
      setEditingName(false);
      setRenameDraft(displayName);
      return;
    }
    setEditingName(false);
    void useAuthStore.getState().updateDisplayName(trimmed);
  };

  const handleCreateRoom = () => {
    const code = generateRoomCode();
    if (nameDraft.trim()) {
      void useAuthStore.getState().updateDisplayName(nameDraft);
    } else {
      setDisplayName(nameDraft);
    }
    joinRoom(code, nameDraft);
  };

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!codeInput.trim()) return;
    if (nameDraft.trim()) {
      void useAuthStore.getState().updateDisplayName(nameDraft);
    } else {
      setDisplayName(nameDraft);
    }
    joinRoom(codeInput, nameDraft);
  };

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = chatInput.trim();
    if (!trimmed || connectionStatus !== 'connected') return;
    sendMessage(trimmed, 'chat');
    setChatInput('');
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
              Học cùng &amp; trò chuyện với bạn bè theo thời gian thực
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
                ? focusingCount > 0
                  ? `${members.length || 1} người • ${focusingCount} đang tập trung`
                  : `${members.length || 1} người trong phòng`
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
        <div className="mt-4 space-y-4">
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

          {/* Member list — strictly personal focus time */}
          <div className="space-y-2">
            {members.map((m) => {
              const isSelf = m.clientId === clientId;
              const focusState: 'focusing' | 'paused' | 'break' | 'idle' =
                m.mode !== 'focus'
                  ? 'break'
                  : m.status === 'running'
                    ? 'focusing'
                    : m.status === 'paused'
                      ? 'paused'
                      : 'idle';

              const liveFocusRemaining =
                focusState === 'focusing' && m.endTime
                  ? Math.max(
                      0,
                      Math.min(
                        m.remainingMs > 0 ? m.remainingMs : Infinity,
                        m.endTime - nowMs,
                      ),
                    )
                  : m.remainingMs;

              return (
                <div
                  key={m.clientId}
                  data-testid="study-room-member"
                  data-member-focus-state={focusState}
                  className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/45 px-3 py-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`h-2 w-2 rounded-full shrink-0 ${
                          focusState === 'focusing' ? 'animate-pulse' : ''
                        }`}
                        style={{
                          backgroundColor:
                            focusState === 'focusing'
                              ? 'var(--accent-primary)'
                              : focusState === 'paused'
                                ? 'color-mix(in srgb, var(--accent-primary) 50%, var(--text-muted))'
                                : focusState === 'break'
                                  ? 'var(--accent-secondary)'
                                  : 'var(--text-muted)',
                        }}
                      />
                      {isSelf && editingName ? (
                        <form
                          onSubmit={handleSaveInlineRename}
                          className="flex items-center gap-1 min-w-0"
                        >
                          <input
                            type="text"
                            data-testid="study-room-rename-input"
                            autoFocus
                            maxLength={24}
                            value={renameDraft}
                            onChange={(e) => setRenameDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Escape') {
                                setEditingName(false);
                                setRenameDraft(displayName);
                              }
                            }}
                            placeholder="Tên của bạn..."
                            aria-label="Tên hiển thị mới"
                            className="h-7 w-32 sm:w-40 rounded-lg border border-[var(--accent-primary)] bg-[var(--bg-canvas)] px-2 text-xs text-[var(--text-primary)] focus:outline-none"
                          />
                          <button
                            type="submit"
                            data-testid="study-room-rename-save"
                            aria-label="Lưu tên hiển thị"
                            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-primary)] text-[var(--accent-primary-contrast)] hover:opacity-90 cursor-pointer"
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingName(false);
                              setRenameDraft(displayName);
                            }}
                            aria-label="Hủy đổi tên"
                            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </form>
                      ) : (
                        <>
                          <span className="truncate text-xs sm:text-sm font-medium text-[var(--text-primary)]">
                            {m.name} {isSelf ? '(bạn)' : ''}
                          </span>
                          {isSelf && (
                            <button
                              type="button"
                              data-testid="study-room-rename-btn"
                              onClick={() => {
                                setRenameDraft(displayName || m.name);
                                setEditingName(true);
                              }}
                              aria-label="Đổi tên hiển thị"
                              title="Đổi tên hiển thị"
                              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--accent-primary)] transition-colors cursor-pointer"
                            >
                              <Pencil className="h-3 w-3" strokeWidth={1.9} />
                            </button>
                          )}
                        </>
                      )}
                      {m.todayFocusMinutes > 0 && (
                        <span className="shrink-0 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)]/80 px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-secondary)]">
                          Hôm nay {formatDurationVi(m.todayFocusMinutes)}
                        </span>
                      )}
                    </div>
                    {m.pinnedTask && (
                      <p className="mt-0.5 truncate text-[11px] text-[var(--text-secondary)]">
                        Đang làm: {m.pinnedTask}
                      </p>
                    )}
                  </div>

                  {focusState === 'focusing' ? (
                    <div className="shrink-0 text-right">
                      <div className="font-mono-timer text-sm font-semibold text-[var(--accent-primary)] leading-tight">
                        {formatTimer(liveFocusRemaining)}
                      </div>
                      <div className="text-[10px] text-[var(--accent-primary)]/85">
                        Đang tập trung
                      </div>
                    </div>
                  ) : focusState === 'paused' ? (
                    <div className="shrink-0 text-right">
                      <div className="font-mono-timer text-sm font-semibold text-[var(--text-secondary)] leading-tight">
                        {formatTimer(liveFocusRemaining)}
                      </div>
                      <div className="text-[10px] text-[var(--text-muted)]">Tạm dừng</div>
                    </div>
                  ) : focusState === 'break' ? (
                    <span className="shrink-0 rounded-full border border-[var(--accent-secondary)]/35 bg-[var(--accent-secondary-soft)] px-2.5 py-1 text-[11px] font-medium text-[var(--accent-secondary)]">
                      Đang nghỉ
                    </span>
                  ) : (
                    <span className="shrink-0 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)]/70 px-2.5 py-1 text-[11px] text-[var(--text-muted)]">
                      Chưa bắt đầu
                    </span>
                  )}
                </div>
              );
            })}

            <div className="flex items-center justify-between pt-0.5">
              <label className="inline-flex min-h-[36px] items-center gap-1.5 text-[11px] text-[var(--text-secondary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={shareTask}
                  onChange={(e) => setShareTask(e.target.checked)}
                  className="accent-[var(--accent-primary)]"
                />
                <span>Hiện việc đang ghim</span>
              </label>
            </div>
          </div>

          {/* Live Chat Section */}
          <div
            data-testid="study-room-chat"
            className="space-y-2.5 border-t border-[var(--border-subtle)] pt-3.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <MessageCircle
                  className="h-3.5 w-3.5 text-[var(--accent-primary)] shrink-0"
                  strokeWidth={1.9}
                />
                <h3 className="text-xs font-semibold text-[var(--text-primary)]">Trò chuyện</h3>
              </div>
              <span className="text-[10px] text-[var(--text-muted)]">Chỉ lưu trong phiên</span>
            </div>

            <div
              ref={chatListRef}
              className="max-h-60 min-h-[120px] space-y-2 overflow-y-auto rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/55 p-3"
            >
              {messages.length === 0 ? (
                <div className="flex min-h-[96px] items-center justify-center text-center text-xs text-[var(--text-muted)]">
                  Nhắn tin hoặc gửi lời cổ vũ cho bạn cùng phòng nhé ☕
                </div>
              ) : (
                messages.map((msg) => {
                  const isSelf = msg.clientId === clientId;
                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${isSelf ? 'items-end' : 'items-start'}`}
                    >
                      <div className="mb-0.5 flex items-center gap-1.5 px-1 text-[10px] text-[var(--text-muted)]">
                        {!isSelf && (
                          <span className="font-medium text-[var(--text-secondary)]">
                            {msg.from}
                          </span>
                        )}
                        <span>{formatClockHHMM(msg.at)}</span>
                      </div>
                      <div
                        className={`max-w-[85%] rounded-2xl border px-3 py-1.5 text-xs leading-relaxed whitespace-pre-wrap break-words ${
                          isSelf
                            ? 'border-[var(--accent-primary)]/30 bg-[var(--accent-primary-soft)] text-[var(--text-primary)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)]'
                        }`}
                      >
                        {msg.text}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Quick cozy study cheers */}
            <div className="flex flex-wrap gap-1.5">
              {QUICK_CHEERS.map((msg) => (
                <button
                  key={msg}
                  type="button"
                  disabled={connectionStatus !== 'connected'}
                  onClick={() => sendCheer(msg)}
                  className="inline-flex min-h-[44px] sm:min-h-0 sm:h-8 items-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/70 px-2.5 text-xs text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-40 cursor-pointer"
                >
                  {msg}
                </button>
              ))}
            </div>

            {/* Chat composer */}
            <form onSubmit={handleSendChat} className="flex items-center gap-2">
              <input
                type="text"
                data-testid="study-room-chat-input"
                value={chatInput}
                maxLength={300}
                onChange={(e) => setChatInput(e.target.value)}
                disabled={connectionStatus !== 'connected'}
                placeholder="Nhắn tin với phòng..."
                aria-label="Nội dung tin nhắn phòng học"
                className="min-h-[44px] sm:min-h-0 sm:h-10 flex-1 min-w-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-xs sm:text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none disabled:opacity-50"
              />
              <button
                type="submit"
                data-testid="study-room-chat-send"
                aria-label="Gửi tin nhắn"
                disabled={!chatInput.trim() || connectionStatus !== 'connected'}
                className="inline-flex min-h-[44px] min-w-[44px] sm:min-h-0 sm:h-10 sm:px-3.5 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[var(--accent-primary)] text-xs sm:text-sm font-semibold text-[var(--accent-primary-contrast)] hover:opacity-92 disabled:opacity-40 transition-opacity cursor-pointer"
              >
                <SendHorizontal className="h-4 w-4 shrink-0" />
                <span className="hidden sm:inline">Gửi</span>
              </button>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
