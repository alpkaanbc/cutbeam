import type { VideoInfo } from '../../electron/types';

export function formatTime(seconds: number, forceHours = false): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;

  if (h > 0 || forceHours) {
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function formatDurationShort(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/**
 * Parses user-entered timestamps such as:
 * "1:35", "01:35", "1.35", "1 35", "01:05:20", "95"
 */
export function parseTimeInput(raw: string): number | null {
  const cleaned = raw.trim().replace(/[.,;\s]+/g, ':').replace(/:+/g, ':').replace(/^:|:$/g, '');
  if (!cleaned) return null;

  if (/^\d+$/.test(cleaned)) {
    return Number(cleaned);
  }

  const parts = cleaned.split(':');
  if (parts.some((p) => !/^\d+$/.test(p))) return null;

  if (parts.length === 2) {
    const [m, s] = parts.map(Number);
    return m * 60 + s;
  }

  if (parts.length === 3) {
    const [h, m, s] = parts.map(Number);
    return h * 3600 + m * 60 + s;
  }

  return null;
}

/**
 * Checks if a draft string looks like a fully typed timestamp (e.g. "01:20", "1:20", "1:02:30")
 * suitable for live updating while typing.
 */
export function isCompleteTimeDraft(raw: string): boolean {
  const trimmed = raw.trim();
  return /^\d{1,2}[:.]\d{2}$/.test(trimmed) || /^\d{1,2}[:.]\d{2}[:.]\d{2}$/.test(trimmed);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(0)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(1)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

export function getFolderShortName(dirPath: string): string {
  if (!dirPath) return '';
  const cleaned = dirPath.replace(/[\\/]+$/, '');
  const parts = cleaned.split(/[\\/]/);
  return parts[parts.length - 1] || cleaned;
}

const KNOWN_VIDEO_HOST_REGEX =
  /(?:^|\.)(?:youtube\.com|youtu\.be|instagram\.com|x\.com|twitter\.com|tiktok\.com|reddit\.com|redd\.it|twitch\.tv|kick\.com|vimeo\.com|facebook\.com|fb\.watch|threads\.net|threads\.com|bsky\.app|dailymotion\.com|dai\.ly|bilibili\.com|b23\.tv|streamable\.com|pinterest\.com|pin\.it|rumble\.com|soundcloud\.com)$/i;

/**
 * Extracts and validates any HTTP/HTTPS video URL (YouTube, Instagram, X, TikTok, Reddit & 1,000+ yt-dlp sites).
 */
export function extractVideoUrl(text: string): string | null {
  const trimmed = text.trim();
  if (!trimmed || /\s/.test(trimmed)) return null;

  let candidate = trimmed;
  if (!/^https?:\/\//i.test(candidate)) {
    // Allow protocol-less pasted social links like "x.com/..." or "youtu.be/..."
    if (/^[a-z0-9-]+(?:\.[a-z0-9-]+)+\/\S+/i.test(candidate)) {
      candidate = `https://${candidate}`;
    } else {
      return null;
    }
  }

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (!parsed.hostname || !parsed.hostname.includes('.')) return null;
    if (parsed.hostname === 'localhost' || /^127\.|^10\.|^192\.168\./.test(parsed.hostname)) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Conservative clipboard auto-detector: only suggests known social/video platforms
 * so ordinary web links in the clipboard never clutter the landing screen.
 */
export function extractClipboardVideoUrl(text: string): string | null {
  const url = extractVideoUrl(text);
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (!KNOWN_VIDEO_HOST_REGEX.test(parsed.hostname)) return null;
    if (!parsed.pathname || parsed.pathname === '/') return null;
    return url;
  } catch {
    return null;
  }
}

export function buildTimestampLink(
  video: Pick<VideoInfo, 'id' | 'url' | 'platform'>,
  startSeconds: number,
): string {
  const t = Math.max(0, Math.floor(startSeconds));
  if (video.platform === 'YouTube' && /^[A-Za-z0-9_-]{11}$/.test(video.id)) {
    return t > 0 ? `https://youtu.be/${video.id}?t=${t}` : `https://youtu.be/${video.id}`;
  }
  if (video.platform === 'Vimeo' && t > 0) {
    return `${video.url.replace(/#.*$/, '')}#t=${t}s`;
  }
  if (video.platform === 'Twitch' && t > 0) {
    try {
      const u = new URL(video.url);
      const h = Math.floor(t / 3600);
      const m = Math.floor((t % 3600) / 60);
      const s = t % 60;
      u.searchParams.set('t', `${h}h${m}m${s}s`);
      return u.toString();
    } catch {
      return video.url;
    }
  }
  return video.url;
}
