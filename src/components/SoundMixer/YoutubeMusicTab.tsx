import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  ExternalLink,
  ListMusic,
  Music2,
  Play,
  Plus,
  Square,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useAudioStore } from '../../stores/useAudioStore';
import {
  buildYoutubeEmbedUrl,
  fetchYoutubeTitle,
  isEmbeddablePlaylistId,
  sendYoutubeCommand,
  subscribeYoutubeListening,
} from '../../utils/youtube';
import { AnimatedList } from '../UI/AnimatedList';

interface YoutubeMusicTabProps {
  isTabVisible: boolean;
}

const EMBED_ERROR_MESSAGES: Record<number, string> = {
  2: 'Mã video YouTube không hợp lệ.',
  5: 'Video này gặp lỗi phát HTML5 trong khung nhúng.',
  100: 'Không tìm thấy video hoặc video đang ở chế độ riêng tư.',
  101: 'Chủ kênh không cho phép phát nhúng ngoài YouTube.',
  150: 'Chủ kênh chặn phát nhúng ngoài YouTube (thường gặp với MV/remix).',
  153: 'Trình duyệt chặn nguồn phát nhúng YouTube.',
};

export function YoutubeMusicTab({ isTabVisible }: YoutubeMusicTabProps) {
  const youtubeTracks = useAudioStore((s) => s.youtubeTracks);
  const playingYoutubeId = useAudioStore((s) => s.playingYoutubeId);
  const youtubeMuted = useAudioStore((s) => s.youtubeMuted);
  const youtubeVolume = useAudioStore((s) => s.youtubeVolume);

  const addYoutubeTrack = useAudioStore((s) => s.addYoutubeTrack);
  const updateYoutubeTrackTitle = useAudioStore((s) => s.updateYoutubeTrackTitle);
  const removeYoutubeTrack = useAudioStore((s) => s.removeYoutubeTrack);
  const playYoutubeTrack = useAudioStore((s) => s.playYoutubeTrack);
  const toggleYoutubeMute = useAudioStore((s) => s.toggleYoutubeMute);
  const setYoutubeVolume = useAudioStore((s) => s.setYoutubeVolume);

  const [urlInput, setUrlInput] = useState('');
  const [titleInput, setTitleInput] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [playerErrorCode, setPlayerErrorCode] = useState<number | null>(null);
  const [collapsedVideo, setCollapsedVideo] = useState(false);

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const didMountAudioSync = useRef(false);

  const activeTrack = playingYoutubeId
    ? youtubeTracks.find((t) => t.id === playingYoutubeId) ?? null
    : null;
  const embedUrl = activeTrack ? buildYoutubeEmbedUrl(activeTrack, true) : null;
  const activeHasValidPlaylist = Boolean(
    activeTrack && isEmbeddablePlaylistId(activeTrack.playlistId),
  );

  // Reset embed error when switching tracks
  useEffect(() => {
    setPlayerErrorCode(null);
  }, [playingYoutubeId]);

  // Push mute/volume ONLY when user explicitly changes them (avoid un-gestured unMute on mount)
  useEffect(() => {
    if (!didMountAudioSync.current) {
      didMountAudioSync.current = true;
      return;
    }
    const iframe = iframeRef.current;
    if (!activeTrack || !iframe) return;
    sendYoutubeCommand(iframe, 'setVolume', [youtubeMuted ? 0 : youtubeVolume]);
    sendYoutubeCommand(iframe, youtubeMuted ? 'mute' : 'unMute');
  }, [activeTrack, youtubeMuted, youtubeVolume]);

  // Listen for YouTube player events: onError feedback + reliable single-video loop on end
  useEffect(() => {
    if (!activeTrack) return;
    const onMessage = (e: MessageEvent) => {
      if (typeof e.origin !== 'string' || !e.origin.includes('youtube.com')) return;
      if (typeof e.data !== 'string') return;
      try {
        const parsed = JSON.parse(e.data) as {
          event?: string;
          info?: number | { playerState?: number };
        };

        if (parsed.event === 'onError' && typeof parsed.info === 'number') {
          setPlayerErrorCode(parsed.info);
          return;
        }

        if (parsed.event === 'onReady') {
          const iframe = iframeRef.current;
          sendYoutubeCommand(iframe, 'setVolume', [youtubeMuted ? 0 : youtubeVolume]);
          if (youtubeMuted) {
            sendYoutubeCommand(iframe, 'mute');
          }
          return;
        }

        if (
          parsed.event === 'infoDelivery' &&
          parsed.info &&
          typeof parsed.info === 'object' &&
          parsed.info.playerState === 0 &&
          !activeHasValidPlaylist
        ) {
          // Reliably loop single videos instead of stopping on a black screen
          sendYoutubeCommand(iframeRef.current, 'playVideo');
        }
      } catch {
        // Ignore unrelated postMessage payloads
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [activeTrack, activeHasValidPlaylist, youtubeMuted, youtubeVolume]);

  const handleIframeLoad = () => {
    const iframe = iframeRef.current;
    subscribeYoutubeListening(iframe);
    sendYoutubeCommand(iframe, 'setVolume', [youtubeMuted ? 0 : youtubeVolume]);
    if (youtubeMuted) {
      sendYoutubeCommand(iframe, 'mute');
    }
  };

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const trimmedUrl = urlInput.trim();
    const trimmedTitle = titleInput.trim();
    const res = addYoutubeTrack(trimmedUrl, trimmedTitle || undefined);
    if (!res.ok) {
      setErrorMsg(res.error);
      return;
    }

    setUrlInput('');
    setTitleInput('');
    setCollapsedVideo(false);

    if (!trimmedTitle) {
      void fetchYoutubeTitle(res.normalizedUrl).then((fetched) => {
        if (fetched) {
          updateYoutubeTrackTitle(res.id, fetched);
        }
      });
    }
  };

  const showFullPlayer = isTabVisible && !collapsedVideo;

  return (
    <div className={isTabVisible ? 'mt-4 space-y-3.5' : 'mt-3'}>
      {/* Add URL Form (only visible on YouTube tab) */}
      <div className={isTabVisible ? 'space-y-3.5' : 'hidden'}>
        <form
          onSubmit={handleAdd}
          className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/65 p-3 space-y-2"
        >
          <input
            type="text"
            value={urlInput}
            onChange={(e) => {
              setUrlInput(e.target.value);
              if (errorMsg) setErrorMsg(null);
            }}
            placeholder="Dán link YouTube (video hoặc playlist)..."
            aria-label="Link nhạc YouTube"
            className="h-9 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-xs sm:text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
          />

          <div className="flex items-center gap-2">
            <input
              type="text"
              value={titleInput}
              onChange={(e) => setTitleInput(e.target.value)}
              placeholder="Tên gợi nhớ (tùy chọn)..."
              aria-label="Tên bài nhạc YouTube"
              maxLength={80}
              className="h-9 flex-1 min-w-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
            />
            <button
              type="submit"
              disabled={!urlInput.trim()}
              className="inline-flex h-9 shrink-0 items-center gap-1 rounded-xl bg-[var(--accent-primary)] px-3 text-xs font-semibold text-[var(--accent-primary-contrast)] hover:opacity-90 disabled:opacity-40 transition-opacity cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={2.3} />
              <span>Thêm nhạc</span>
            </button>
          </div>

          {errorMsg && (
            <p role="alert" className="text-[11px] font-medium text-[var(--accent-danger)]">
              {errorMsg}
            </p>
          )}
        </form>

        {/* Full-tab player header + independent mute/volume controls */}
        {activeTrack && embedUrl ? (
          <div className="rounded-2xl border border-[var(--accent-primary)]/40 bg-[var(--bg-elevated)]/70 px-3 py-2.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`h-2 w-2 rounded-full shrink-0 ${
                    youtubeMuted
                      ? 'bg-[var(--accent-danger)]'
                      : 'bg-[var(--accent-primary)] animate-pulse'
                  }`}
                  aria-hidden="true"
                />
                <span className="truncate text-xs font-medium text-[var(--text-primary)]">
                  {activeTrack.title}
                </span>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setCollapsedVideo((v) => !v)}
                  aria-label={collapsedVideo ? 'Hiện khung video' : 'Thu gọn khung video'}
                  title={collapsedVideo ? 'Hiện video' : 'Thu gọn thành mini-player'}
                  className="inline-flex h-7 items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  {collapsedVideo ? (
                    <>
                      <ChevronDown className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Video</span>
                    </>
                  ) : (
                    <>
                      <ChevronUp className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Thu gọn</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => playYoutubeTrack(null)}
                  aria-label="Dừng phát YouTube"
                  title="Dừng phát"
                  className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--accent-danger)]/35 bg-[var(--accent-danger-soft)] text-[var(--accent-danger)] hover:opacity-90 cursor-pointer"
                >
                  <Square className="h-3 w-3 fill-current" />
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={toggleYoutubeMute}
                aria-label={youtubeMuted ? 'Bật tiếng nhạc YouTube' : 'Tắt tiếng nhạc YouTube'}
                aria-pressed={youtubeMuted}
                className={`inline-flex h-7 shrink-0 items-center gap-1 rounded-lg border px-2 text-[11px] font-medium transition-colors cursor-pointer ${
                  youtubeMuted
                    ? 'border-[var(--accent-danger)]/45 bg-[var(--accent-danger-soft)] text-[var(--accent-danger)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                }`}
              >
                {youtubeMuted ? (
                  <VolumeX className="h-3.5 w-3.5" />
                ) : (
                  <Volume2 className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                )}
                <span>{youtubeMuted ? 'Đã tắt YT' : 'Tiếng YT'}</span>
              </button>

              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={youtubeMuted ? 0 : youtubeVolume}
                aria-label="Âm lượng nhạc YouTube"
                onChange={(e) => setYoutubeVolume(Number(e.target.value))}
                className="analog-slider flex-1"
              />

              <span className="font-mono-timer w-9 text-right text-[11px] font-medium text-[var(--text-secondary)]">
                {youtubeMuted ? '0%' : `${youtubeVolume}%`}
              </span>
            </div>

            {playerErrorCode !== null && (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--accent-danger)]/40 bg-[var(--accent-danger-soft)] px-2.5 py-2 text-[11px] text-[var(--accent-danger)]"
              >
                <span>
                  {EMBED_ERROR_MESSAGES[playerErrorCode] ??
                    'Không thể phát nhúng video này.'}
                </span>
                <a
                  href={activeTrack.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-semibold underline underline-offset-2 shrink-0"
                >
                  <span>Mở trên YouTube</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            )}
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-elevated)]/30 px-4 py-4 text-center text-xs text-[var(--text-muted)]">
            Chọn một bài bên dưới hoặc dán link YouTube mới để vừa nghe nhạc vừa mix với âm thanh nền.
          </div>
        )}
      </div>

      {/* Persistent IN-VIEWPORT YouTube player:
          NEVER uses display:none, opacity:0, or offscreen -9999px so Chromium/Edge
          never throttles or stops audio playback!
          Same DOM position in both full view and mini-player -> zero iframe reload. */}
      {activeTrack && embedUrl && (
        <div
          data-testid="youtube-player-shell"
          className={
            showFullPlayer
              ? 'w-full'
              : 'flex items-center gap-2.5 rounded-2xl border border-[var(--accent-primary)]/40 bg-[var(--bg-elevated)]/70 p-2'
          }
        >
          <div
            data-testid="youtube-iframe-wrap"
            className={
              showFullPlayer
                ? 'relative aspect-video w-full overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-black'
                : 'relative h-11 w-20 shrink-0 overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-black'
            }
          >
            <iframe
              ref={iframeRef}
              key={embedUrl}
              src={embedUrl}
              title={activeTrack.title}
              onLoad={handleIframeLoad}
              referrerPolicy="strict-origin-when-cross-origin"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
              className="h-full w-full border-0"
            />
          </div>

          {!showFullPlayer && (
            <>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-medium text-[var(--text-primary)]">
                  {activeTrack.title}
                </p>
                <p className="text-[11px] text-[var(--text-muted)] truncate">
                  {youtubeMuted ? 'Nhạc YT đang tắt tiếng' : `Đang phát nhạc YT • ${youtubeVolume}%`}
                </p>
              </div>

              <button
                type="button"
                onClick={toggleYoutubeMute}
                aria-label={youtubeMuted ? 'Bật tiếng nhạc YouTube' : 'Tắt tiếng nhạc YouTube'}
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border cursor-pointer ${
                  youtubeMuted
                    ? 'border-[var(--accent-danger)]/45 bg-[var(--accent-danger-soft)] text-[var(--accent-danger)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--accent-primary)]'
                }`}
              >
                {youtubeMuted ? (
                  <VolumeX className="h-3.5 w-3.5" />
                ) : (
                  <Volume2 className="h-3.5 w-3.5" />
                )}
              </button>

              {isTabVisible && (
                <button
                  type="button"
                  onClick={() => setCollapsedVideo(false)}
                  aria-label="Mở rộng khung video"
                  title="Mở rộng video"
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <ChevronDown className="h-3.5 w-3.5" />
                </button>
              )}

              <button
                type="button"
                onClick={() => playYoutubeTrack(null)}
                aria-label="Dừng phát YouTube"
                title="Dừng phát"
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--accent-danger)]/35 bg-[var(--accent-danger-soft)] text-[var(--accent-danger)] cursor-pointer"
              >
                <Square className="h-3 w-3 fill-current" />
              </button>
            </>
          )}
        </div>
      )}

      {/* Subtle hint & Saved YouTube tracks list (only visible on YouTube tab) */}
      <div className={isTabVisible ? 'space-y-3' : 'hidden'}>
        {activeTrack && (
          <p className="text-[11px] leading-snug text-[var(--text-muted)]">
            Mẹo: Nên dùng link video đơn hoặc playlist công khai (tránh link Mix/Radio tự tạo). Nếu trình duyệt chặn tự phát, bấm <span className="font-semibold text-[var(--text-secondary)]">▶</span> trên khung video 1 lần.
          </p>
        )}

        <div>
          <div className="mb-2 flex items-center justify-between text-xs text-[var(--text-secondary)]">
            <span className="font-medium">Danh sách đã lưu ({youtubeTracks.length})</span>
            <span className="text-[11px] text-[var(--text-muted)]">Lưu theo máy / tài khoản</span>
          </div>

          {youtubeTracks.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[var(--border-subtle)] px-3 py-5 text-center text-xs text-[var(--text-muted)]">
              Chưa có bài nhạc nào. Hãy dán link YouTube ở ô phía trên nhé.
            </p>
          ) : (
            <AnimatedList
              dataTestId="youtube-animated-list"
              items={youtubeTracks}
              getKey={(t) => t.id}
              animation="slide"
              showGradients
              maxHeightClassName="max-h-[240px]"
              listClassName="space-y-2 py-0.5"
              gliderBorderRadius="14px"
              ariaLabel="Danh sách nhạc YouTube đã lưu"
              onItemSelect={(track) =>
                playYoutubeTrack(playingYoutubeId === track.id ? null : track.id)
              }
              renderItem={(track) => {
                const isPlaying = playingYoutubeId === track.id;
                const isRealPlaylist = isEmbeddablePlaylistId(track.playlistId);
                return (
                  <div
                    className={`flex items-center gap-2.5 rounded-[14px] border px-3 py-2.5 transition-colors ${
                      isPlaying
                        ? 'border-[var(--accent-primary)]/45 bg-[var(--accent-primary-soft)]/55'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)]/65'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => playYoutubeTrack(isPlaying ? null : track.id)}
                      aria-label={isPlaying ? `Dừng ${track.title}` : `Phát ${track.title}`}
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border transition-colors cursor-pointer ${
                        isPlaying
                          ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--accent-primary-contrast)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--accent-primary)]'
                      }`}
                    >
                      {isPlaying ? (
                        <Square className="h-3 w-3 fill-current" />
                      ) : (
                        <Play className="h-3.5 w-3.5 fill-current ml-0.5" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => playYoutubeTrack(isPlaying ? null : track.id)}
                      className="min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <p className="truncate text-xs sm:text-sm font-medium text-[var(--text-primary)]">
                        {track.title}
                      </p>
                      <p className="mt-0.5 flex items-center gap-1 text-[11px] text-[var(--text-muted)]">
                        {isRealPlaylist ? (
                          <>
                            <ListMusic className="h-3 w-3 shrink-0" />
                            <span>Playlist YouTube</span>
                          </>
                        ) : (
                          <>
                            <Music2 className="h-3 w-3 shrink-0" />
                            <span>Video / Live YouTube</span>
                          </>
                        )}
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => removeYoutubeTrack(track.id)}
                      aria-label={`Xóa ${track.title}`}
                      title="Xóa bài này"
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--accent-danger-soft)] hover:text-[var(--accent-danger)] transition-colors cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" strokeWidth={1.85} />
                    </button>
                  </div>
                );
              }}
            />
          )}
        </div>
      </div>
    </div>
  );
}
