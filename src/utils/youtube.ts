import type { YoutubeTrack } from '../types';

export interface ParsedYoutube {
  videoId?: string;
  playlistId?: string;
  normalizedUrl: string;
}

const VIDEO_ID_RE = /^[a-zA-Z0-9_-]{11}$/;
const PLAYLIST_ID_RE = /^[a-zA-Z0-9_-]{10,}$/;

/**
 * YouTube auto-generated Radio/Mix (`RD...`), Watch Later (`WL...`), and Liked Videos (`LL...`)
 * lists cannot be embedded reliably and frequently stop to a black screen inside iframes.
 */
export function isEmbeddablePlaylistId(listId?: string | null): boolean {
  if (!listId || !PLAYLIST_ID_RE.test(listId)) return false;
  if (/^(RD|WL|LL)/i.test(listId)) return false;
  return true;
}

/**
 * Strips non-embeddable Radio/Mix playlistIds from already-saved tracks
 * so existing localStorage entries self-heal on reload.
 */
export function sanitizeYoutubeTracks(tracks: YoutubeTrack[]): YoutubeTrack[] {
  return tracks.map((track) => {
    if (track.playlistId && !isEmbeddablePlaylistId(track.playlistId) && track.videoId) {
      return {
        ...track,
        playlistId: undefined,
        url: `https://www.youtube.com/watch?v=${track.videoId}`,
      };
    }
    return track;
  });
}

/**
 * Parses YouTube video, live, shorts, music, embed, and public playlist URLs.
 */
export function parseYoutubeUrl(rawUrl: string): ParsedYoutube | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  let candidate = trimmed;
  if (!/^https?:\/\//i.test(candidate)) {
    candidate = `https://${candidate}`;
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return null;
  }

  const host = parsed.hostname.replace(/^www\./i, '').replace(/^m\./i, '').toLowerCase();
  let videoId: string | undefined;
  let playlistId: string | undefined;

  const listParam = parsed.searchParams.get('list');
  if (listParam && isEmbeddablePlaylistId(listParam)) {
    playlistId = listParam;
  }

  if (host === 'youtu.be') {
    const seg = parsed.pathname.split('/').filter(Boolean)[0];
    if (seg && VIDEO_ID_RE.test(seg)) {
      videoId = seg;
    }
  } else if (
    host === 'youtube.com' ||
    host === 'music.youtube.com' ||
    host === 'youtube-nocookie.com'
  ) {
    const vParam = parsed.searchParams.get('v');
    if (vParam && VIDEO_ID_RE.test(vParam)) {
      videoId = vParam;
    } else {
      const segments = parsed.pathname.split('/').filter(Boolean);
      if (
        segments.length >= 2 &&
        (segments[0] === 'embed' || segments[0] === 'live' || segments[0] === 'shorts') &&
        VIDEO_ID_RE.test(segments[1])
      ) {
        videoId = segments[1];
      }
    }
  } else {
    return null;
  }

  if (!videoId && !playlistId) return null;

  const normalizedUrl = videoId
    ? `https://www.youtube.com/watch?v=${videoId}${playlistId ? `&list=${playlistId}` : ''}`
    : `https://www.youtube.com/playlist?list=${playlistId}`;

  return { videoId, playlistId, normalizedUrl };
}

export function buildYoutubeEmbedUrl(
  track: Pick<YoutubeTrack, 'videoId' | 'playlistId'>,
  autoplay = true,
): string | null {
  const params = new URLSearchParams({
    autoplay: autoplay ? '1' : '0',
    enablejsapi: '1',
    rel: '0',
    modestbranding: '1',
    playsinline: '1',
  });

  if (typeof window !== 'undefined' && window.location?.origin) {
    const origin =
      window.location.protocol === 'app:'
        ? 'https://phong-hoc-nho-3107.vercel.app'
        : window.location.origin;
    params.set('origin', origin);
  }

  const validPlaylist = isEmbeddablePlaylistId(track.playlistId) ? track.playlistId : undefined;

  if (track.videoId) {
    if (validPlaylist) {
      params.set('list', validPlaylist);
    } else {
      params.set('loop', '1');
      params.set('playlist', track.videoId);
    }
    return `https://www.youtube.com/embed/${track.videoId}?${params.toString()}`;
  }

  if (validPlaylist) {
    params.set('listType', 'playlist');
    params.set('list', validPlaylist);
    return `https://www.youtube.com/embed/videoseries?${params.toString()}`;
  }

  return null;
}

/**
 * Sends a YouTube IFrame Player API command via postMessage.
 */
export function sendYoutubeCommand(
  iframe: HTMLIFrameElement | null,
  func: string,
  args: unknown[] = [],
): void {
  if (!iframe?.contentWindow) return;
  try {
    iframe.contentWindow.postMessage(
      JSON.stringify({ event: 'command', func, args }),
      '*',
    );
  } catch {
    // Ignore cross-origin messaging errors before iframe finishes initializing
  }
}

/**
 * Subscribes to YouTube IFrame API events (onReady / infoDelivery / onError).
 */
export function subscribeYoutubeListening(iframe: HTMLIFrameElement | null): void {
  if (!iframe?.contentWindow) return;
  try {
    iframe.contentWindow.postMessage(
      JSON.stringify({ event: 'listening', id: 'focus-room-yt' }),
      '*',
    );
  } catch {
    // Ignore before ready
  }
}

/**
 * Best-effort YouTube oEmbed title lookup with short timeout.
 */
export async function fetchYoutubeTitle(url: string): Promise<string | null> {
  try {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 2500);
    const endpoint = `https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`;
    const res = await fetch(endpoint, { signal: controller.signal });
    window.clearTimeout(timeoutId);
    if (!res.ok) return null;
    const data = (await res.json()) as { title?: unknown };
    return typeof data.title === 'string' && data.title.trim() ? data.title.trim() : null;
  } catch {
    return null;
  }
}
