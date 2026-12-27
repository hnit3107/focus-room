import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookmarkCheck,
  BookmarkPlus,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  ListMusic,
  Loader2,
  Music2,
  Play,
  Search,
  Square,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useAudioStore } from '../../stores/useAudioStore';
import {
  buildYoutubeEmbedUrl,
  fetchYoutubeTitle,
  isEmbeddablePlaylistId,
  parseYoutubeUrl,
  searchYoutubeMusic,
  sendYoutubeCommand,
  subscribeYoutubeListening,
  type YoutubeSearchResult,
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

const QUICK_SUGGESTIONS = [
  'Lofi học bài',
  'Piano nhẹ nhàng',
  'Nhạc không lời',
  'Acoustic chill',
];

function toQuickTrack(item: YoutubeSearchResult) {
  return {
    id: `quick-${item.videoId}`,
    title: item.title,
    url: item.url,
    videoId: item.videoId,
    addedAt: Date.now(),
  };
}

export function YoutubeMusicTab({ isTabVisible }: YoutubeMusicTabProps) {
  const youtubeTracks = useAudioStore((s) => s.youtubeTracks);
  const playingYoutubeId = useAudioStore((s) => s.playingYoutubeId);
  const quickPlayTrack = useAudioStore((s) => s.quickPlayTrack);
  const youtubeMuted = useAudioStore((s) => s.youtubeMuted);
  const youtubeVolume = useAudioStore((s) => s.youtubeVolume);

  const addYoutubeTrack = useAudioStore((s) => s.addYoutubeTrack);
  const updateYoutubeTrackTitle = useAudioStore((s) => s.updateYoutubeTrackTitle);
  const removeYoutubeTrack = useAudioStore((s) => s.removeYoutubeTrack);
  const playYoutubeTrack = useAudioStore((s) => s.playYoutubeTrack);
  const playQuickYoutubeTrack = useAudioStore((s) => s.playQuickYoutubeTrack);
  const toggleYoutubeMute = useAudioStore((s) => s.toggleYoutubeMute);
  const setYoutubeVolume = useAudioStore((s) => s.setYoutubeVolume);

  const [queryInput, setQueryInput] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<YoutubeSearchResult[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [playerErrorCode, setPlayerErrorCode] = useState<number | null>(null);
  const [collapsedVideo, setCollapsedVideo] = useState(false);

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const didMountAudioSync = useRef(false);
  const autoSkipCountRef = useRef(0);
  const lastSearchIdRef = useRef(0);

  const activeTrack = playingYoutubeId
    ? youtubeTracks.find((t) => t.id === playingYoutubeId) ?? null
    : quickPlayTrack;

  const isQuickTrackUnsaved = Boolean(!playingYoutubeId && quickPlayTrack);
  const embedUrl = activeTrack ? buildYoutubeEmbedUrl(activeTrack, true) : null;
  const activeHasValidPlaylist = Boolean(
    activeTrack && isEmbeddablePlaylistId(activeTrack.playlistId),
  );
  const isUrlInput = useMemo(() => Boolean(parseYoutubeUrl(queryInput)), [queryInput]);

  const savedVideoIds = useMemo(() => {
    const set = new Set<string>();
    youtubeTracks.forEach((t) => {
      if (t.videoId) set.add(t.videoId);
    });
    return set;
  }, [youtubeTracks]);

  const stopAllMusic = () => {
    playYoutubeTrack(null);
    playQuickYoutubeTrack(null);
    setInfoMsg(null);
    setPlayerErrorCode(null);
  };

  // Reset embed error when switching tracks
  useEffect(() => {
    setPlayerErrorCode(null);
  }, [activeTrack?.id, activeTrack?.videoId]);

  // Auto-skip to next search result if a track is blocked from embedding (error 101 / 150)
  useEffect(() => {
    if (playerErrorCode !== 101 && playerErrorCode !== 150) return;
    if (!activeTrack?.videoId || searchResults.length <= 1) return;
    if (autoSkipCountRef.current >= 2) return;

    const currentIdx = searchResults.findIndex((r) => r.videoId === activeTrack.videoId);
    if (currentIdx === -1) return;

    const nextIdx = (currentIdx + 1) % searchResults.length;
    if (nextIdx === currentIdx) return;

    autoSkipCountRef.current += 1;
    setPlayerErrorCode(null);
    setInfoMsg('Bài đầu bị chặn phát nhúng — đã tự chuyển sang bản khác.');
    playQuickYoutubeTrack(toQuickTrack(searchResults[nextIdx]));
  }, [playerErrorCode, activeTrack?.videoId, searchResults, playQuickYoutubeTrack]);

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

  const runSearch = async (rawQuery: string) => {
    const trimmed = rawQuery.trim();
    if (!trimmed) return;

    setErrorMsg(null);
    setInfoMsg(null);
    setIsSearching(true);
    const searchToken = ++lastSearchIdRef.current;

    try {
      const results = await searchYoutubeMusic(trimmed);
      if (searchToken !== lastSearchIdRef.current) return;

      if (results.length === 0) {
        setSearchResults([]);
        setErrorMsg('Không tìm thấy bài phù hợp. Bạn thử đổi từ khóa ngắn hơn nhé.');
        return;
      }

      setSearchResults(results);
      autoSkipCountRef.current = 0;
      setCollapsedVideo(false);
      // Automatically start playing result #1
      playQuickYoutubeTrack(toQuickTrack(results[0]));
    } catch (err) {
      if (searchToken !== lastSearchIdRef.current) return;
      setErrorMsg(
        err instanceof Error && err.message
          ? err.message
          : 'Không tìm được nhạc lúc này. Bạn thử lại hoặc dán link YouTube nhé.',
      );
    } finally {
      if (searchToken === lastSearchIdRef.current) {
        setIsSearching(false);
      }
    }
  };

  const handleSmartSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = queryInput.trim();
    if (!trimmed) return;

    setErrorMsg(null);
    setInfoMsg(null);

    if (parseYoutubeUrl(trimmed)) {
      const res = addYoutubeTrack(trimmed);
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }
      setQueryInput('');
      setSearchResults([]);
      setCollapsedVideo(false);
      autoSkipCountRef.current = 0;

      void fetchYoutubeTitle(res.normalizedUrl).then((fetched) => {
        if (fetched) {
          updateYoutubeTrackTitle(res.id, fetched);
        }
      });
      return;
    }

    await runSearch(trimmed);
  };

  const handleSuggestionClick = (keyword: string) => {
    setQueryInput(keyword);
    void runSearch(keyword);
  };

  const handleSaveTrack = (item: { url: string; title: string }) => {
    const res = addYoutubeTrack(item.url, item.title);
    if (res.ok) {
      setInfoMsg(`Đã lưu "${item.title}" vào danh sách.`);
    }
  };

  const showFullPlayer = isTabVisible && !collapsedVideo;

  return (
    <div className={isTabVisible ? 'mt-4 space-y-3.5' : 'mt-3'}>
      {/* Smart Search-or-Link Form (only visible on music tab) */}
      <div className={isTabVisible ? 'space-y-3.5' : 'hidden'}>
        <form
          onSubmit={(e) => void handleSmartSubmit(e)}
          className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/65 p-3 space-y-2.5"
        >
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative flex-1 min-w-0">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]"
                aria-hidden="true"
              />
              <input
                type="text"
                data-testid="music-smart-input"
                value={queryInput}
                onChange={(e) => {
                  setQueryInput(e.target.value);
                  if (errorMsg) setErrorMsg(null);
                }}
                placeholder="Nhập tên bài hát, ca sĩ hoặc dán link YouTube..."
                aria-label="Tìm tên nhạc hoặc dán link YouTube"
                className="min-h-[44px] sm:min-h-0 sm:h-10 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] pl-8 pr-8 text-xs sm:text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
              />
              {queryInput && (
                <button
                  type="button"
                  onClick={() => {
                    setQueryInput('');
                    setErrorMsg(null);
                  }}
                  aria-label="Xóa ô tìm kiếm"
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <button
              type="submit"
              data-testid="music-smart-submit"
              disabled={!queryInput.trim() || isSearching}
              className="inline-flex min-h-[44px] sm:min-h-0 sm:h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[var(--accent-primary)] px-3.5 text-xs font-semibold text-[var(--accent-primary-contrast)] hover:opacity-90 disabled:opacity-40 transition-opacity cursor-pointer"
            >
              {isSearching ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Đang tìm...</span>
                </>
              ) : isUrlInput ? (
                <>
                  <Play className="h-3.5 w-3.5 fill-current" />
                  <span>Phát link</span>
                </>
              ) : (
                <>
                  <Search className="h-3.5 w-3.5" />
                  <span>Tìm &amp; phát</span>
                </>
              )}
            </button>
          </div>

          {searchResults.length === 0 && !isSearching && (
            <div className="flex flex-wrap gap-1.5">
              {QUICK_SUGGESTIONS.map((keyword) => (
                <button
                  key={keyword}
                  type="button"
                  onClick={() => handleSuggestionClick(keyword)}
                  className="inline-flex min-h-[34px] sm:min-h-0 items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:border-[var(--accent-primary)]/45 hover:text-[var(--accent-primary)] transition-colors cursor-pointer"
                >
                  {keyword}
                </button>
              ))}
            </div>
          )}

          {errorMsg && (
            <p role="alert" className="text-[11px] font-medium text-[var(--accent-danger)]">
              {errorMsg}
            </p>
          )}

          {infoMsg && (
            <p role="status" className="text-[11px] font-medium text-[var(--accent-secondary)]">
              {infoMsg}
            </p>
          )}
        </form>

        {/* Search Results List */}
        {searchResults.length > 0 && (
          <div
            data-testid="music-search-results"
            className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/55 p-2.5 space-y-2"
          >
            <div className="flex items-center justify-between px-1">
              <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
                Kết quả tìm kiếm ({searchResults.length})
              </span>
              <button
                type="button"
                onClick={() => setSearchResults([])}
                className="text-[11px] font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                Đóng
              </button>
            </div>

            <div className="max-h-64 space-y-1.5 overflow-y-auto pr-0.5">
              {searchResults.map((item) => {
                const isPlaying = activeTrack?.videoId === item.videoId;
                const isSaved = savedVideoIds.has(item.videoId);
                return (
                  <div
                    key={item.videoId}
                    data-testid="music-search-item"
                    className={`flex items-center gap-2 rounded-xl border p-1.5 transition-colors ${
                      isPlaying
                        ? 'border-[var(--accent-primary)]/50 bg-[var(--accent-primary-soft)]/55'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]/80 hover:bg-[var(--bg-hover)]/70'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        autoSkipCountRef.current = 0;
                        setPlayerErrorCode(null);
                        setInfoMsg(null);
                        setCollapsedVideo(false);
                        playQuickYoutubeTrack(toQuickTrack(item));
                      }}
                      className="flex flex-1 items-center gap-2.5 min-w-0 text-left cursor-pointer"
                    >
                      <div className="relative h-9 w-16 shrink-0 overflow-hidden rounded-lg bg-black">
                        <img
                          src={item.thumbnail}
                          alt={item.title}
                          loading="lazy"
                          className="h-full w-full object-cover"
                        />
                        {isPlaying && (
                          <div className="absolute inset-0 flex items-center justify-center bg-black/45">
                            <span className="h-2 w-2 rounded-full bg-[var(--accent-primary)] animate-pulse" />
                          </div>
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-medium text-[var(--text-primary)]">
                          {item.title}
                        </p>
                        <p className="truncate text-[10px] text-[var(--text-muted)]">
                          {item.author}
                          {item.duration ? ` • ${item.duration}` : ''}
                        </p>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSaveTrack(item)}
                      disabled={isSaved}
                      aria-label={isSaved ? `Đã lưu ${item.title}` : `Lưu ${item.title}`}
                      title={isSaved ? 'Đã có trong danh sách đã lưu' : 'Lưu vào danh sách'}
                      className={`flex min-h-[36px] min-w-[36px] shrink-0 items-center justify-center rounded-lg border transition-colors ${
                        isSaved
                          ? 'border-[var(--accent-secondary)]/35 bg-[var(--accent-secondary-soft)] text-[var(--accent-secondary)] cursor-default'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:border-[var(--accent-primary)]/45 hover:text-[var(--accent-primary)] cursor-pointer'
                      }`}
                    >
                      {isSaved ? (
                        <BookmarkCheck className="h-3.5 w-3.5" />
                      ) : (
                        <BookmarkPlus className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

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
                {isQuickTrackUnsaved && (
                  <button
                    type="button"
                    onClick={() => handleSaveTrack(activeTrack)}
                    aria-label="Lưu bài đang phát vào danh sách"
                    title="Lưu vào danh sách đã lưu"
                    className="inline-flex h-7 items-center gap-1 rounded-lg border border-[var(--accent-primary)]/40 bg-[var(--accent-primary-soft)] px-2 text-[11px] font-medium text-[var(--accent-primary)] hover:opacity-90 cursor-pointer"
                  >
                    <BookmarkPlus className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Lưu</span>
                  </button>
                )}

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
                  onClick={stopAllMusic}
                  aria-label="Dừng phát nhạc"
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
                  {EMBED_ERROR_MESSAGES[playerErrorCode] ?? 'Không thể phát nhúng video này.'}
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
            Gõ tên bài hát, chọn gợi ý nhanh hoặc dán link YouTube để phát ngay cùng âm thanh nền.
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
                onClick={stopAllMusic}
                aria-label="Dừng phát nhạc"
                title="Dừng phát"
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--accent-danger)]/35 bg-[var(--accent-danger-soft)] text-[var(--accent-danger)] cursor-pointer"
              >
                <Square className="h-3 w-3 fill-current" />
              </button>
            </>
          )}
        </div>
      )}

      {/* Subtle hint & Saved tracks list (only visible on music tab) */}
      <div className={isTabVisible ? 'space-y-3' : 'hidden'}>
        {activeTrack && (
          <p className="text-[11px] leading-snug text-[var(--text-muted)]">
            Mẹo: Nếu bài đang phát bị chủ kênh chặn nhúng, bấm sang bản Audio/Lyric khác trong kết quả tìm kiếm hoặc bấm <span className="font-semibold text-[var(--text-secondary)]">▶</span> trên khung video nếu trình duyệt chặn tự phát.
          </p>
        )}

        <div>
          <div className="mb-2 flex items-center justify-between text-xs text-[var(--text-secondary)]">
            <span className="font-medium" data-testid="saved-tracks-heading">
              Danh sách đã lưu ({youtubeTracks.length})
            </span>
            <span className="text-[11px] text-[var(--text-muted)]">Lưu theo máy / tài khoản</span>
          </div>

          {youtubeTracks.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[var(--border-subtle)] px-3 py-5 text-center text-xs text-[var(--text-muted)]">
              Chưa có bài nhạc đã lưu. Hãy tìm tên bài hát hoặc dán link ở ô phía trên nhé.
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
              ariaLabel="Danh sách nhạc đã lưu"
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
