export interface MusicSearchResult {
  videoId: string;
  title: string;
  author: string;
  duration: string;
  thumbnail: string;
  url: string;
}

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const VIDEO_ID_RE = /^[a-zA-Z0-9_-]{11}$/;
const MAX_RESULTS = 6;

function jsonResponse(body: unknown, status: number, extraHeaders?: Record<string, string>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...CORS_HEADERS,
      ...(extraHeaders ?? {}),
    },
  });
}

function getRunsText(node: unknown): string {
  if (!node || typeof node !== 'object') return '';
  const n = node as { simpleText?: unknown; runs?: Array<{ text?: unknown }> };
  if (typeof n.simpleText === 'string') return n.simpleText;
  if (Array.isArray(n.runs)) {
    return n.runs
      .map((r) => (typeof r?.text === 'string' ? r.text : ''))
      .join('')
      .trim();
  }
  return '';
}

function extractVideosFromInitialData(data: unknown): MusicSearchResult[] {
  const results: MusicSearchResult[] = [];
  const seen = new Set<string>();

  const root = data as {
    contents?: {
      twoColumnSearchResultsRenderer?: {
        primaryContents?: {
          sectionListRenderer?: {
            contents?: Array<{
              itemSectionRenderer?: {
                contents?: Array<{
                  videoRenderer?: {
                    videoId?: string;
                    title?: unknown;
                    ownerText?: unknown;
                    shortBylineText?: unknown;
                    lengthText?: unknown;
                    badges?: unknown;
                  };
                }>;
              };
            }>;
          };
        };
      };
    };
  };

  const sections =
    root?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer
      ?.contents ?? [];

  for (const section of sections) {
    const items = section?.itemSectionRenderer?.contents ?? [];
    for (const item of items) {
      const v = item?.videoRenderer;
      const videoId = typeof v?.videoId === 'string' ? v.videoId : '';
      if (!videoId || !VIDEO_ID_RE.test(videoId) || seen.has(videoId)) continue;

      const title = getRunsText(v?.title);
      if (!title) continue;

      const author = getRunsText(v?.ownerText) || getRunsText(v?.shortBylineText) || 'YouTube';
      let duration = getRunsText(v?.lengthText);
      if (!duration && v?.badges) {
        const badgeText = JSON.stringify(v.badges);
        if (/LIVE|TRỰC TIẾP/i.test(badgeText)) {
          duration = 'LIVE';
        }
      }

      seen.add(videoId);
      results.push({
        videoId,
        title,
        author,
        duration,
        thumbnail: `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`,
        url: `https://www.youtube.com/watch?v=${videoId}`,
      });

      if (results.length >= MAX_RESULTS) return results;
    }
  }

  return results;
}

async function searchViaDataApi(query: string, apiKey: string): Promise<MusicSearchResult[]> {
  const endpoint =
    'https://www.googleapis.com/youtube/v3/search' +
    `?part=snippet&type=video&videoEmbeddable=true&maxResults=${MAX_RESULTS}` +
    `&q=${encodeURIComponent(query)}&key=${encodeURIComponent(apiKey)}`;

  const res = await fetch(endpoint, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(6000),
  });
  if (!res.ok) {
    throw new Error(`YouTube Data API returned HTTP ${res.status}`);
  }

  const data = (await res.json()) as {
    items?: Array<{
      id?: { videoId?: string };
      snippet?: {
        title?: string;
        channelTitle?: string;
        liveBroadcastContent?: string;
      };
    }>;
  };

  const out: MusicSearchResult[] = [];
  for (const item of data.items ?? []) {
    const videoId = item.id?.videoId ?? '';
    const title = item.snippet?.title?.trim() ?? '';
    if (!videoId || !VIDEO_ID_RE.test(videoId) || !title) continue;

    out.push({
      videoId,
      title: decodeHtmlEntities(title),
      author: decodeHtmlEntities(item.snippet?.channelTitle?.trim() || 'YouTube'),
      duration: item.snippet?.liveBroadcastContent === 'live' ? 'LIVE' : '',
      thumbnail: `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`,
      url: `https://www.youtube.com/watch?v=${videoId}`,
    });
  }
  return out;
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

async function searchViaInnertube(query: string): Promise<MusicSearchResult[]> {
  const res = await fetch('https://www.youtube.com/youtubei/v1/search?prettyPrint=false', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'User-Agent': USER_AGENT,
      'Accept-Language': 'vi-VN,vi;q=0.9,en;q=0.8',
    },
    body: JSON.stringify({
      context: {
        client: {
          clientName: 'WEB',
          clientVersion: '2.20250101.00.00',
          hl: 'vi',
          gl: 'VN',
        },
      },
      query,
      params: 'EgIQAQ%3D%3D',
    }),
    signal: AbortSignal.timeout(6500),
  });

  if (!res.ok) {
    throw new Error(`Innertube returned HTTP ${res.status}`);
  }
  const data = (await res.json()) as unknown;
  return extractVideosFromInitialData(data);
}

async function searchViaHtmlFallback(query: string): Promise<MusicSearchResult[]> {
  const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}&sp=EgIQAQ%253D%253D`;
  const res = await fetch(url, {
    headers: {
      'User-Agent': USER_AGENT,
      'Accept-Language': 'vi-VN,vi;q=0.9,en;q=0.8',
    },
    signal: AbortSignal.timeout(6500),
  });

  if (!res.ok) {
    throw new Error(`YouTube HTML search returned HTTP ${res.status}`);
  }
  const html = await res.text();
  const match =
    html.match(/var ytInitialData = (\{.+?\});<\/script>/s) ||
    html.match(/window\["ytInitialData"\] = (\{.+?\});<\/script>/s);

  if (!match?.[1]) {
    throw new Error('Could not locate ytInitialData in YouTube HTML response');
  }
  const parsed = JSON.parse(match[1]) as unknown;
  return extractVideosFromInitialData(parsed);
}

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET(request: Request) {
  let reqUrl: URL;
  try {
    reqUrl = new URL(request.url);
  } catch {
    return jsonResponse({ error: 'Yêu cầu không hợp lệ.' }, 400);
  }

  const query = (reqUrl.searchParams.get('q') ?? '').trim();
  if (!query || query.length > 120) {
    return jsonResponse(
      { error: 'Vui lòng nhập từ khóa bài hát (1–120 ký tự).' },
      400,
    );
  }

  const apiKey = (
    globalThis as unknown as { process?: { env?: Record<string, string | undefined> } }
  ).process?.env?.YOUTUBE_API_KEY;

  // Tier 1: Official YouTube Data API v3 (embeddable-only filter) when key is configured
  if (apiKey) {
    try {
      const results = await searchViaDataApi(query, apiKey);
      if (results.length > 0) {
        return jsonResponse(
          { query, source: 'youtube_api_v3', results },
          200,
          { 'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400' },
        );
      }
    } catch (err) {
      console.error('[music-search] YouTube Data API v3 failed:', err);
    }
  }

  // Tier 2: YouTube Innertube WEB JSON API (zero API key needed)
  try {
    const results = await searchViaInnertube(query);
    if (results.length > 0) {
      return jsonResponse(
        { query, source: 'innertube', results },
        200,
        { 'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400' },
      );
    }
  } catch (err) {
    console.error('[music-search] Innertube search failed:', err);
  }

  // Tier 3: Fallback YouTube HTML ytInitialData parser
  try {
    const results = await searchViaHtmlFallback(query);
    return jsonResponse(
      { query, source: 'html_fallback', results },
      200,
      { 'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400' },
    );
  } catch (err) {
    console.error('[music-search] HTML fallback search failed:', err);
    return jsonResponse(
      {
        error: 'Không tìm được nhạc lúc này. Bạn thử lại hoặc dán link YouTube trực tiếp nhé.',
      },
      502,
    );
  }
}
