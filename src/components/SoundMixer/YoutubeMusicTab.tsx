import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookmarkCheck,
  BookmarkPlus,
  ExternalLink,
  ListMusic,
  Loader2,
  Music2,
  Pause,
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
  // YouTube playerState: -1 unstarted, 0 ended, 1 playing, 2 paused, 3 buffering
  const [playerState, setPlayerState] = useState<number>(-1);
  const [userPaused, setUserPaused] = useState(false);

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const autoSkipCountRef = useRef(0);
  const lastSearchIdRef = useRef(0);
  const userPausedRef = useRef(false);
  const ytReadyRef = useRef(false);
  const handshakeTimerRef = useRef<number | null>(null);
  const latestVolRef = useRef(youtubeVolume);
  const latestMutedRef = useRef(youtubeMuted);

  useEffect(() => {
    userPausedRef.current = userPaused;
  }, [userPaused]);

  useEffect(() => {
    latestVolRef.current = youtubeVolume;
    latestMutedRef.current = youtubeMuted;
  }, [youtubeVolume, youtubeMuted]);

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

  const coverUrl = activeTrack?.videoId
    ? `https://i.ytimg.com/vi/${activeTrack.videoId}/mqdefault.jpg`
    : null;

  const clearHandshakeTimer = () => {
    if (handshakeTimerRef.current !== null) {
      window.clearInterval(handshakeTimerRef.current);
      handshakeTimerRef.current = null;
    }
  };

  const stopAllMusic = () => {
    clearHandshakeTimer();
    playYoutubeTrack(null);
    playQuickYoutubeTrack(null);
    setInfoMsg(null);
    setPlayerErrorCode(null);
    setPlayerState(-1);
    setUserPaused(false);
  };

  const handleTogglePlayPause = () => {
    const iframe = iframeRef.current;
    if (!iframe || !activeTrack) return;
    const desktopControl = window.desktopApp?.controlYoutube;
    const shouldResume = userPaused || playerState === 2 || playerState === 0;

    if (shouldResume) {
      setUserPaused(false);
      setPlayerState(1);
      if (desktopControl) {
        void desktopControl({
          action: 'play',
          volume: latestVolRef.current,
          muted: latestMutedRef.current,
        });
      } else {
        sendYoutubeCommand(iframe, 'playVideo');
      }
    } else {
      setUserPaused(true);
      setPlayerState(2);
      if (desktopControl) {
        void desktopControl({ action: 'pause' });
      } else {
        sendYoutubeCommand(iframe, 'pauseVideo');
      }
    }
  };

  // Reset error & playback state when switching tracks
  useEffect(() => {
    clearHandshakeTimer();
    ytReadyRef.current = false;
    setPlayerErrorCode(null);
    setPlayerState(-1);
    setUserPaused(false);
    return () => clearHandshakeTimer();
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

  // Push mute/volume immediately on change (native IPC on Electron, postMessage on Web)
  useEffect(() => {
    if (!activeTrack) return;
    const desktopControl = window.desktopApp?.controlYoutube;
    if (desktopControl) {
      void desktopControl({
        action: 'volume',
        volume: youtubeVolume,
        muted: youtubeMuted,
      });
      return;
    }

    const iframe = iframeRef.current;
    if (!iframe) return;
    sendYoutubeCommand(iframe, 'setVolume', [youtubeMuted ? 0 : youtubeVolume]);
    sendYoutubeCommand(iframe, youtubeMuted ? 'mute' : 'unMute');
  }, [activeTrack, youtubeMuted, youtubeVolume]);

  // Electron native child-frame volume sync & player state polling (bypasses app:// origin mismatch)
  useEffect(() => {
    const desktopControl = window.desktopApp?.controlYoutube;
    if (!activeTrack || !desktopControl) return;

    let cancelled = false;
    const syncDesktopState = async (applyVol: boolean) => {
      const res = await desktopControl({
        action: applyVol ? 'volume' : 'state',
        volume: latestVolRef.current,
        muted: latestMutedRef.current,
      });
      if (cancelled || !res.ok) return;

      if (typeof res.errorCode === 'number') {
        setPlayerErrorCode(res.errorCode);
        return;
      }
      if (typeof res.playerState === 'number' && res.playerState !== -1) {
        setPlayerState(res.playerState);
        if (res.playerState === 0 && !activeHasValidPlaylist && !userPausedRef.current) {
          void desktopControl({
            action: 'play',
            volume: latestVolRef.current,
            muted: latestMutedRef.current,
          });
        }
      }
    };

    const t1 = window.setTimeout(() => void syncDesktopState(true), 450);
    const t2 = window.setTimeout(() => void syncDesktopState(true), 1100);
    const t3 = window.setTimeout(() => void syncDesktopState(true), 2200);
    const intervalId = window.setInterval(() => {
      void syncDesktopState(false);
    }, 2500);

    return () => {
      cancelled = true;
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      window.clearInterval(intervalId);
    };
  }, [activeTrack, activeHasValidPlaylist]);

  // Web postMessage listener for YouTube player events: onReady / onStateChange / infoDelivery / onError
  useEffect(() => {
    if (!activeTrack || window.desktopApp?.controlYoutube) return;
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
          ytReadyRef.current = true;
          clearHandshakeTimer();
          const iframe = iframeRef.current;
          sendYoutubeCommand(iframe, 'setVolume', [
            latestMutedRef.current ? 0 : latestVolRef.current,
          ]);
          if (latestMutedRef.current) {
            sendYoutubeCommand(iframe, 'mute');
          } else {
            sendYoutubeCommand(iframe, 'unMute');
          }
          if (!userPausedRef.current) {
            sendYoutubeCommand(iframe, 'playVideo');
          }
          return;
        }

        if (parsed.event === 'onStateChange' && typeof parsed.info === 'number') {
          ytReadyRef.current = true;
          clearHandshakeTimer();
          setPlayerState(parsed.info);
          if (parsed.info === 0 && !activeHasValidPlaylist && !userPausedRef.current) {
            sendYoutubeCommand(iframeRef.current, 'playVideo');
          }
          return;
        }

        if (
          parsed.event === 'infoDelivery' &&
          parsed.info &&
          typeof parsed.info === 'object'
        ) {
          if (!ytReadyRef.current) {
            ytReadyRef.current = true;
            clearHandshakeTimer();
            const iframe = iframeRef.current;
            sendYoutubeCommand(iframe, 'setVolume', [
              latestMutedRef.current ? 0 : latestVolRef.current,
            ]);
            if (latestMutedRef.current) {
              sendYoutubeCommand(iframe, 'mute');
            }
          }
          if (typeof parsed.info.playerState === 'number') {
            setPlayerState(parsed.info.playerState);
            if (
              parsed.info.playerState === 0 &&
              !activeHasValidPlaylist &&
              !userPausedRef.current
            ) {
              sendYoutubeCommand(iframeRef.current, 'playVideo');
            }
          }
        }
      } catch {
        // Ignore unrelated postMessage payloads
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [activeTrack, activeHasValidPlaylist]);

  const handleIframeLoad = () => {
    const desktopControl = window.desktopApp?.controlYoutube;
    if (desktopControl) {
      void desktopControl({
        action: 'volume',
        volume: latestVolRef.current,
        muted: latestMutedRef.current,
      });
      return;
    }

    // Retry YouTube widget listening handshake until onReady/infoDelivery arrives (max 15 tries)
    clearHandshakeTimer();
    ytReadyRef.current = false;
    let attempts = 0;

    const sendHandshake = () => {
      if (ytReadyRef.current || !iframeRef.current) {
        clearHandshakeTimer();
        return;
      }
      attempts += 1;
      subscribeYoutubeListening(iframeRef.current);
      sendYoutubeCommand(iframeRef.current, 'setVolume', [
        latestMutedRef.current ? 0 : latestVolRef.current,
      ]);
      if (latestMutedRef.current) {
        sendYoutubeCommand(iframeRef.current, 'mute');
      }
      if (attempts >= 15) {
        clearHandshakeTimer();
      }
    };

    sendHandshake();
    handshakeTimerRef.current = window.setInterval(sendHandshake, 450);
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

  const isPausedView = userPaused || playerState === 2;
  const statusLabel = youtubeMuted
    ? 'Đã tắt tiếng nhạc'
    : isPausedView
      ? 'Đang tạm dừng'
      : playerState === 1
        ? `Đang phát • ${youtubeVolume}%`
        : 'Đang tải nhạc...';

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
      </div>

      {/* Persistent Audio-Only Player Card:
          Always stays in the exact same DOM position across both tabs so switching
          tabs never reloads the audio engine. The YouTube iframe lives in-viewport at
          48x48px directly behind the opaque album cover tile so Chromium/Edge never
          throttles audio playback while zero video UI is shown to the user. */}
      {activeTrack && embedUrl ? (
        <div
          data-testid="youtube-player-shell"
          className="rounded-2xl border border-[var(--accent-primary)]/40 bg-[var(--bg-elevated)]/70 p-2.5 space-y-2.5"
        >
          <div className="flex items-center gap-2.5">
            {/* 48x48 Cover Art tile covering the live in-viewport audio iframe */}
            <div
              data-testid="youtube-iframe-wrap"
              className="relative h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
            >
              <iframe
                ref={iframeRef}
                key={embedUrl}
                src={embedUrl}
                title={activeTrack.title}
                tabIndex={-1}
                aria-hidden="true"
                onLoad={handleIframeLoad}
                referrerPolicy="strict-origin-when-cross-origin"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                className="pointer-events-none absolute inset-0 z-0 h-full w-full border-0"
              />

              <div className="relative z-10 flex h-full w-full items-center justify-center bg-[var(--bg-surface)]">
                {coverUrl ? (
                  <img
                    src={coverUrl}
                    alt={activeTrack.title}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <Music2 className="h-5 w-5 text-[var(--accent-primary)]" strokeWidth={1.85} />
                )}

                {playerState === 1 && !youtubeMuted && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-0 flex items-center justify-center bg-black/28"
                  >
                    <span className="h-2.5 w-2.5 rounded-full bg-[var(--accent-primary)] shadow-sm animate-pulse" />
                  </span>
                )}
              </div>
            </div>

            <div className="min-w-0 flex-1">
              <p className="truncate text-xs sm:text-sm font-medium text-[var(--text-primary)]">
                {activeTrack.title}
              </p>
              <p className="mt-0.5 truncate text-[11px] text-[var(--text-muted)]">
                {statusLabel}
              </p>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                data-testid="music-play-pause-btn"
                onClick={handleTogglePlayPause}
                aria-label={isPausedView ? 'Phát tiếp nhạc' : 'Tạm dừng nhạc'}
                title={isPausedView ? 'Phát tiếp' : 'Tạm dừng'}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--accent-primary)]/45 bg-[var(--accent-primary)] text-[var(--accent-primary-contrast)] hover:opacity-90 cursor-pointer"
              >
                {isPausedView ? (
                  <Play className="h-3.5 w-3.5 fill-current ml-0.5" />
                ) : (
                  <Pause className="h-3.5 w-3.5 fill-current" />
                )}
              </button>

              {isTabVisible && isQuickTrackUnsaved && (
                <button
                  type="button"
                  onClick={() => handleSaveTrack(activeTrack)}
                  aria-label="Lưu bài đang phát vào danh sách"
                  title="Lưu vào danh sách đã lưu"
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--accent-primary)]/40 bg-[var(--accent-primary-soft)] px-2 text-[11px] font-medium text-[var(--accent-primary)] hover:opacity-90 cursor-pointer"
                >
                  <BookmarkPlus className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Lưu</span>
                </button>
              )}

              {!isTabVisible && (
                <button
                  type="button"
                  onClick={toggleYoutubeMute}
                  aria-label={youtubeMuted ? 'Bật tiếng nhạc' : 'Tắt tiếng nhạc'}
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border cursor-pointer ${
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
              )}

              <button
                type="button"
                onClick={stopAllMusic}
                aria-label="Dừng phát nhạc"
                title="Dừng phát"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--accent-danger)]/35 bg-[var(--accent-danger-soft)] text-[var(--accent-danger)] hover:opacity-90 cursor-pointer"
              >
                <Square className="h-3 w-3 fill-current" />
              </button>
            </div>
          </div>

          {isTabVisible && (
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={toggleYoutubeMute}
                aria-label={youtubeMuted ? 'Bật tiếng nhạc' : 'Tắt tiếng nhạc'}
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
                <span>{youtubeMuted ? 'Đã tắt' : 'Tiếng nhạc'}</span>
              </button>

              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={youtubeMuted ? 0 : youtubeVolume}
                aria-label="Âm lượng nhạc"
                onChange={(e) => setYoutubeVolume(Number(e.target.value))}
                className="analog-slider flex-1"
              />

              <span className="font-mono-timer w-9 text-right text-[11px] font-medium text-[var(--text-secondary)]">
                {youtubeMuted ? '0%' : `${youtubeVolume}%`}
              </span>
            </div>
          )}

          {playerErrorCode !== null && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--accent-danger)]/40 bg-[var(--accent-danger-soft)] px-2.5 py-2 text-[11px] text-[var(--accent-danger)]"
            >
              <span>
                {EMBED_ERROR_MESSAGES[playerErrorCode] ?? 'Không thể phát nhúng bài nhạc này.'}
              </span>
              <a
                href={activeTrack.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-semibold underline underline-offset-2 shrink-0"
              >
                <span>Mở ngoài</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          )}
        </div>
      ) : isTabVisible ? (
        <div className="rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-elevated)]/30 px-4 py-4 text-center text-xs text-[var(--text-muted)]">
          Gõ tên bài hát, chọn gợi ý nhanh hoặc dán link YouTube để nghe nhạc nền ngay.
        </div>
      ) : null}

      {/* Saved tracks list (only visible on music tab) */}
      <div className={isTabVisible ? 'space-y-3' : 'hidden'}>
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
                            <span>Playlist nhạc</span>
                          </>
                        ) : (
                          <>
                            <Music2 className="h-3 w-3 shrink-0" />
                            <span>Bài hát đã lưu</span>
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
