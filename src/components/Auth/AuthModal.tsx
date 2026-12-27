import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Cloud,
  CloudOff,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  LogOut,
  Mail,
  RefreshCw,
  UserCheck,
  X,
} from 'lucide-react';
import { isSupabaseConfigured } from '../../lib/supabase';
import { useAuthStore } from '../../stores/useAuthStore';
import { useStudyRoomStore } from '../../stores/useStudyRoomStore';

type AuthTab = 'login' | 'signup' | 'forgot';

function formatSyncTime(ts: number | null): string {
  if (!ts) return 'Chưa đồng bộ';
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

export function AuthModal() {
  const modalOpen = useAuthStore((s) => s.modalOpen);
  const setModalOpen = useAuthStore((s) => s.setModalOpen);
  const user = useAuthStore((s) => s.user);
  const syncStatus = useAuthStore((s) => s.syncStatus);
  const hasPendingOfflineChanges = useAuthStore((s) => s.hasPendingOfflineChanges);
  const lastSyncedAt = useAuthStore((s) => s.lastSyncedAt);
  const syncError = useAuthStore((s) => s.syncError);
  const passwordRecoveryOpen = useAuthStore((s) => s.passwordRecoveryOpen);
  const setPasswordRecoveryOpen = useAuthStore((s) => s.setPasswordRecoveryOpen);
  const signIn = useAuthStore((s) => s.signIn);
  const signUp = useAuthStore((s) => s.signUp);
  const signOut = useAuthStore((s) => s.signOut);
  const requestPasswordReset = useAuthStore((s) => s.requestPasswordReset);
  const updatePassword = useAuthStore((s) => s.updatePassword);
  const updateDisplayName = useAuthStore((s) => s.updateDisplayName);
  const pushToCloud = useAuthStore((s) => s.pushToCloud);

  const studyDisplayName = useStudyRoomStore((s) => s.displayName);

  const metaDisplayName =
    typeof user?.user_metadata?.display_name === 'string'
      ? user.user_metadata.display_name.trim()
      : '';
  const currentDisplayName = metaDisplayName || studyDisplayName.trim();

  const [tab, setTab] = useState<AuthTab>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [signupName, setSignupName] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [nameDraft, setNameDraft] = useState('');
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [savingName, setSavingName] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const isDesktop =
    typeof window !== 'undefined' && Boolean(window.desktopApp?.isDesktop);

  useEffect(() => {
    if (!modalOpen) {
      setErrorMsg(null);
      setInfoMsg(null);
      setShowChangePassword(false);
      setNewPassword('');
      setConfirmPassword('');
      return;
    }
    setNameDraft(currentDisplayName);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setModalOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [modalOpen, currentDisplayName, setModalOpen]);

  if (!modalOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    if (tab === 'forgot') {
      if (!email.trim()) {
        setErrorMsg('Vui lòng nhập địa chỉ email đã đăng ký.');
        return;
      }
      setSubmitting(true);
      try {
        const res = await requestPasswordReset(email);
        if (!res.ok) {
          setErrorMsg(res.error ?? 'Không gửi được email đặt lại mật khẩu.');
        } else {
          setInfoMsg(
            isDesktop
              ? 'Đã gửi email đặt lại mật khẩu! Hãy kiểm tra hộp thư (hoặc thư rác), bấm link để đổi mật khẩu trên web, rồi quay lại app đăng nhập.'
              : 'Đã gửi email đặt lại mật khẩu! Hãy mở hộp thư (hoặc thư rác) và bấm vào link để tạo mật khẩu mới.',
          );
        }
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!email.trim() || !password) {
      setErrorMsg('Vui lòng nhập đầy đủ email và mật khẩu.');
      return;
    }
    if (tab === 'signup' && password.length < 6) {
      setErrorMsg('Mật khẩu cần tối thiểu 6 ký tự.');
      return;
    }

    setSubmitting(true);
    try {
      if (tab === 'login') {
        const res = await signIn(email, password);
        if (!res.ok) {
          setErrorMsg(res.error ?? 'Đăng nhập thất bại.');
        } else {
          setPassword('');
          setInfoMsg('Đã đăng nhập và khôi phục tiến trình tài khoản.');
        }
      } else {
        const res = await signUp(email, password, signupName);
        if (!res.ok) {
          setErrorMsg(res.error ?? 'Đăng ký thất bại.');
        } else if (res.needsEmailConfirmation) {
          setInfoMsg(
            'Đã tạo tài khoản! Vui lòng mở email xác nhận, sau đó quay lại đây đăng nhập.',
          );
          setTab('login');
        } else {
          setPassword('');
          setSignupName('');
          setInfoMsg('Đã tạo tài khoản và lưu tiến trình hiện tại lên cloud.');
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handlePasswordUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    if (newPassword.length < 6) {
      setErrorMsg('Mật khẩu mới cần tối thiểu 6 ký tự.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMsg('Mật khẩu xác nhận không khớp.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await updatePassword(newPassword);
      if (!res.ok) {
        setErrorMsg(res.error ?? 'Đổi mật khẩu thất bại.');
      } else {
        setNewPassword('');
        setConfirmPassword('');
        setShowChangePassword(false);
        setInfoMsg('Đã cập nhật mật khẩu mới thành công!');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    const trimmed = nameDraft.trim();
    if (!trimmed) {
      setErrorMsg('Vui lòng nhập tên hiển thị.');
      return;
    }

    setSavingName(true);
    try {
      const res = await updateDisplayName(trimmed);
      if (!res.ok) {
        setErrorMsg(res.error ?? 'Không đổi được tên hiển thị.');
      } else {
        setInfoMsg(`Đã đổi tên hiển thị thành "${trimmed}".`);
      }
    } finally {
      setSavingName(false);
    }
  };

  const handleManualSync = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    const ok = await pushToCloud();
    if (ok) {
      setInfoMsg('Đã đồng bộ toàn bộ tiến trình lên tài khoản.');
    }
  };

  const handleSignOut = async () => {
    setSubmitting(true);
    try {
      await signOut();
    } finally {
      setSubmitting(false);
    }
  };

  const headerTitle = passwordRecoveryOpen
    ? 'Đặt mật khẩu mới'
    : user
      ? 'Tài khoản & Đồng bộ'
      : tab === 'forgot'
        ? 'Quên mật khẩu'
        : 'Đồng bộ tiến trình';

  const headerSubtitle = passwordRecoveryOpen
    ? 'Nhập mật khẩu mới cho tài khoản của bạn'
    : user
      ? 'Dữ liệu tự động lưu ngầm vào tài khoản của bạn'
      : tab === 'forgot'
        ? 'Nhập email để nhận link đặt lại mật khẩu'
        : 'Đăng nhập để giữ nguyên tiến trình trên mọi trình duyệt';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) setModalOpen(false);
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={headerTitle}
        className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-popover)]"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-serif-display text-xl font-medium text-[var(--text-primary)]">
              {headerTitle}
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{headerSubtitle}</p>
          </div>
          <button
            type="button"
            onClick={() => setModalOpen(false)}
            aria-label="Đóng cửa sổ tài khoản"
            className="rounded-xl p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {!isSupabaseConfigured ? (
          <div className="mt-4 rounded-2xl border border-[var(--accent-danger)]/40 bg-[var(--accent-danger-soft)] p-3.5 text-xs text-[var(--accent-danger)]">
            Chưa tìm thấy cấu hình Supabase (`VITE_SUPABASE_URL` / `VITE_SUPABASE_PUBLISHABLE_KEY`).
            Ứng dụng vẫn lưu cục bộ bình thường trên trình duyệt này.
          </div>
        ) : passwordRecoveryOpen ? (
          <form
            data-testid="reset-password-form"
            onSubmit={handlePasswordUpdate}
            className="mt-5 space-y-3"
          >
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                Mật khẩu mới
              </span>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Tối thiểu 6 ký tự"
                  className="min-h-[44px] sm:min-h-0 sm:h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] pl-3 pr-10 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </label>

            <label className="block">
              <span className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                Nhập lại mật khẩu mới
              </span>
              <input
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                required
                minLength={6}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Xác nhận mật khẩu mới"
                className="min-h-[44px] sm:min-h-0 sm:h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
              />
            </label>

            {errorMsg && (
              <p
                role="alert"
                className="rounded-xl border border-[var(--accent-danger)]/40 bg-[var(--accent-danger-soft)] px-3 py-2 text-xs font-medium text-[var(--accent-danger)]"
              >
                {errorMsg}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex min-h-[44px] sm:min-h-0 sm:h-10 w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent-primary)] text-sm font-semibold text-[var(--accent-primary-contrast)] hover:opacity-92 disabled:opacity-50 transition-opacity cursor-pointer"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>Lưu mật khẩu mới</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setPasswordRecoveryOpen(false);
                setErrorMsg(null);
              }}
              className="inline-flex h-9 w-full items-center justify-center text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              Để sau
            </button>
          </form>
        ) : user ? (
          <div className="mt-5 space-y-4">
            {/* Signed-in account summary */}
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/65 p-4 space-y-3">
              <div>
                <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                  Đang đăng nhập
                </p>
                <p className="mt-1 break-all text-sm font-semibold text-[var(--text-primary)]">
                  {user.email}
                </p>
              </div>

              {/* Inline Display Name Editor */}
              <form onSubmit={handleSaveName} className="space-y-1.5 pt-2 border-t border-[var(--border-subtle)]">
                <label className="block text-[11px] font-medium text-[var(--text-secondary)]">
                  Tên hiển thị (dùng chung cho Phòng học chung)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    data-testid="account-rename-input"
                    value={nameDraft}
                    maxLength={24}
                    onChange={(e) => setNameDraft(e.target.value)}
                    placeholder="Ví dụ: Minh, Linh, 3107..."
                    className="min-h-[44px] sm:min-h-0 sm:h-9 flex-1 min-w-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-xs sm:text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
                  />
                  <button
                    type="submit"
                    data-testid="account-rename-save"
                    disabled={savingName || !nameDraft.trim()}
                    className="inline-flex min-h-[44px] sm:min-h-0 sm:h-9 shrink-0 items-center justify-center gap-1 rounded-xl bg-[var(--accent-primary)] px-3 text-xs font-semibold text-[var(--accent-primary-contrast)] hover:opacity-92 disabled:opacity-45 cursor-pointer"
                  >
                    {savingName ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <UserCheck className="h-3.5 w-3.5" />
                    )}
                    <span>Lưu tên</span>
                  </button>
                </div>
              </form>

              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--border-subtle)] text-xs">
                {syncStatus === 'syncing' ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent-primary)]" />
                    <span className="text-[var(--accent-primary)]">Đang đồng bộ...</span>
                  </>
                ) : syncStatus === 'offline' ? (
                  <>
                    <CloudOff className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                    <span className="text-[var(--accent-primary)]">
                      Đang ngoại tuyến • Tự đồng bộ khi có mạng
                    </span>
                    {hasPendingOfflineChanges && (
                      <span className="rounded-md border border-[var(--accent-primary)]/35 bg-[var(--accent-primary-soft)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--accent-primary)]">
                        Chờ tải lên
                      </span>
                    )}
                  </>
                ) : syncStatus === 'error' ? (
                  <>
                    <CloudOff className="h-3.5 w-3.5 text-[var(--accent-danger)]" />
                    <span className="text-[var(--accent-danger)]">
                      {syncError ?? 'Lỗi đồng bộ cloud'}
                    </span>
                    {hasPendingOfflineChanges && (
                      <span className="rounded-md border border-[var(--accent-danger)]/35 bg-[var(--accent-danger-soft)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--accent-danger)]">
                        Chờ tải lên
                      </span>
                    )}
                  </>
                ) : (
                  <>
                    <Cloud className="h-3.5 w-3.5 text-[var(--accent-secondary)]" />
                    <span className="text-[var(--accent-secondary)]">Đã đồng bộ cloud</span>
                    {lastSyncedAt && (
                      <span className="font-mono-timer text-[var(--text-muted)]">
                        • {formatSyncTime(lastSyncedAt)}
                      </span>
                    )}
                  </>
                )}
              </div>
            </div>

            {/* Collapsible Change Password inside signed-in view */}
            <div className="space-y-2">
              <button
                type="button"
                data-testid="account-change-password-toggle"
                onClick={() => {
                  setShowChangePassword((v) => !v);
                  setErrorMsg(null);
                  setInfoMsg(null);
                }}
                className="inline-flex min-h-[40px] sm:min-h-0 sm:h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/65 px-3 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
              >
                <KeyRound className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                <span>{showChangePassword ? 'Ẩn đổi mật khẩu' : 'Đổi mật khẩu'}</span>
              </button>

              {showChangePassword && (
                <form
                  onSubmit={handlePasswordUpdate}
                  className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/45 p-3 space-y-2.5"
                >
                  <input
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Mật khẩu mới (tối thiểu 6 ký tự)"
                    className="min-h-[44px] sm:min-h-0 sm:h-9 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-xs sm:text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
                  />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    minLength={6}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Nhập lại mật khẩu mới"
                    className="min-h-[44px] sm:min-h-0 sm:h-9 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-xs sm:text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      {showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                    </button>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="inline-flex min-h-[38px] sm:min-h-0 sm:h-8 items-center gap-1 rounded-xl bg-[var(--accent-primary)] px-3 text-xs font-semibold text-[var(--accent-primary-contrast)] hover:opacity-92 disabled:opacity-50 cursor-pointer"
                    >
                      {submitting ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Check className="h-3.5 w-3.5" />
                      )}
                      <span>Cập nhật</span>
                    </button>
                  </div>
                </form>
              )}
            </div>

            {errorMsg && (
              <p
                role="alert"
                className="rounded-xl border border-[var(--accent-danger)]/40 bg-[var(--accent-danger-soft)] px-3 py-2 text-xs font-medium text-[var(--accent-danger)]"
              >
                {errorMsg}
              </p>
            )}

            {infoMsg && (
              <p
                role="status"
                className="flex items-center gap-1.5 rounded-xl border border-[var(--accent-secondary)]/35 bg-[var(--accent-secondary-soft)] px-3 py-2 text-xs font-medium text-[var(--accent-secondary)]"
              >
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                <span>{infoMsg}</span>
              </p>
            )}

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={syncStatus === 'syncing' || submitting}
                onClick={handleManualSync}
                className="inline-flex min-h-[44px] sm:min-h-0 sm:h-10 items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 text-xs sm:text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw
                  className={`h-4 w-4 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`}
                />
                <span>Đồng bộ ngay</span>
              </button>

              <button
                type="button"
                disabled={submitting}
                onClick={handleSignOut}
                className="inline-flex min-h-[44px] sm:min-h-0 sm:h-10 items-center justify-center gap-1.5 rounded-xl border border-[var(--accent-danger)]/40 bg-[var(--accent-danger-soft)] px-3 text-xs sm:text-sm font-medium text-[var(--accent-danger)] hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                <LogOut className="h-4 w-4" />
                <span>Đăng xuất</span>
              </button>
            </div>

            <p className="text-[11px] leading-relaxed text-[var(--text-muted)] text-center">
              Học khi mất mạng vẫn lưu trên máy và tự đẩy lên cloud ngay khi có mạng lại. Khi đăng xuất, tiến trình sẽ được lưu lên tài khoản trước rồi làm sạch máy này.
            </p>
          </div>
        ) : tab === 'forgot' ? (
          <form
            data-testid="forgot-password-form"
            onSubmit={handleSubmit}
            className="mt-5 space-y-3"
          >
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                Email đã đăng ký
              </span>
              <div className="relative">
                <Mail
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
                  aria-hidden="true"
                />
                <input
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="ten@email.com"
                  className="min-h-[44px] sm:min-h-0 sm:h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] pl-9 pr-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
                />
              </div>
            </label>

            {errorMsg && (
              <p
                role="alert"
                className="rounded-xl border border-[var(--accent-danger)]/40 bg-[var(--accent-danger-soft)] px-3 py-2 text-xs font-medium text-[var(--accent-danger)]"
              >
                {errorMsg}
              </p>
            )}

            {infoMsg && (
              <p
                role="status"
                className="rounded-xl border border-[var(--accent-secondary)]/40 bg-[var(--accent-secondary-soft)] px-3 py-2.5 text-xs font-medium leading-relaxed text-[var(--accent-secondary)]"
              >
                {infoMsg}
              </p>
            )}

            <button
              type="submit"
              data-testid="forgot-password-submit"
              disabled={submitting}
              className="inline-flex min-h-[44px] sm:min-h-0 sm:h-10 w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent-primary)] text-sm font-semibold text-[var(--accent-primary-contrast)] hover:opacity-92 disabled:opacity-50 transition-opacity cursor-pointer"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>Gửi link đặt lại mật khẩu</span>
            </button>

            <button
              type="button"
              data-testid="back-to-login-btn"
              onClick={() => {
                setTab('login');
                setErrorMsg(null);
                setInfoMsg(null);
              }}
              className="inline-flex min-h-[44px] sm:min-h-0 sm:h-9 w-full items-center justify-center gap-1.5 rounded-xl text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Quay lại đăng nhập</span>
            </button>
          </form>
        ) : (
          <div className="mt-5">
            {/* Login / Sign Up switcher */}
            <div
              role="tablist"
              aria-label="Chọn đăng nhập hoặc đăng ký"
              className="grid grid-cols-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'login'}
                onClick={() => {
                  setTab('login');
                  setErrorMsg(null);
                  setInfoMsg(null);
                }}
                className={`min-h-[40px] sm:min-h-0 rounded-lg py-1.5 text-sm font-medium transition-colors cursor-pointer ${
                  tab === 'login'
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                Đăng nhập
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'signup'}
                onClick={() => {
                  setTab('signup');
                  setErrorMsg(null);
                  setInfoMsg(null);
                }}
                className={`min-h-[40px] sm:min-h-0 rounded-lg py-1.5 text-sm font-medium transition-colors cursor-pointer ${
                  tab === 'signup'
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                Đăng ký
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-4 space-y-3">
              {tab === 'signup' && (
                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                    Tên hiển thị (tùy chọn)
                  </span>
                  <input
                    type="text"
                    data-testid="signup-name-input"
                    maxLength={24}
                    value={signupName}
                    onChange={(e) => setSignupName(e.target.value)}
                    placeholder="Ví dụ: Minh, Linh, 3107..."
                    className="min-h-[44px] sm:min-h-0 sm:h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
                  />
                </label>
              )}

              <label className="block">
                <span className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                  Email
                </span>
                <input
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="ten@email.com"
                  className="min-h-[44px] sm:min-h-0 sm:h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
                />
              </label>

              <div className="block">
                <div className="mb-1 flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[var(--text-secondary)]">
                    Mật khẩu
                  </span>
                  {tab === 'login' && (
                    <button
                      type="button"
                      data-testid="forgot-password-btn"
                      onClick={() => {
                        setTab('forgot');
                        setErrorMsg(null);
                        setInfoMsg(null);
                      }}
                      className="text-xs font-medium text-[var(--accent-primary)] hover:underline underline-offset-2 cursor-pointer"
                    >
                      Quên mật khẩu?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={tab === 'login' ? 'current-password' : 'new-password'}
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={tab === 'signup' ? 'Tối thiểu 6 ký tự' : 'Nhập mật khẩu'}
                    className="min-h-[44px] sm:min-h-0 sm:h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] pl-3 pr-10 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {errorMsg && (
                <p
                  role="alert"
                  className="rounded-xl border border-[var(--accent-danger)]/40 bg-[var(--accent-danger-soft)] px-3 py-2 text-xs font-medium text-[var(--accent-danger)]"
                >
                  {errorMsg}
                </p>
              )}

              {infoMsg && (
                <p
                  role="status"
                  className="rounded-xl border border-[var(--accent-secondary)]/40 bg-[var(--accent-secondary-soft)] px-3 py-2 text-xs font-medium text-[var(--accent-secondary)]"
                >
                  {infoMsg}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex min-h-[44px] sm:min-h-0 sm:h-10 w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent-primary)] text-sm font-semibold text-[var(--accent-primary-contrast)] hover:opacity-92 disabled:opacity-50 transition-opacity cursor-pointer"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>{tab === 'login' ? 'Đăng nhập & khôi phục' : 'Tạo tài khoản mới'}</span>
              </button>
            </form>

            <p className="mt-4 text-center text-[11px] leading-relaxed text-[var(--text-muted)]">
              Chưa đăng nhập vẫn dùng bình thường và lưu trên máy. Học khi mất mạng vẫn lưu trên máy và tự đẩy lên cloud ngay khi có mạng lại.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
