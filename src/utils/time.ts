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

const YOUTUBE_REGEX =
  /^(?:https?:\/\/)?(?:(?:www|m|music)\.)?(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|live\/|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/i;

export function extractYouTubeUrl(text: string): string | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const match = trimmed.match(YOUTUBE_REGEX);
  if (!match) return null;
  if (!/^https?:\/\//i.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return trimmed;
}

export function buildTimestampLink(videoId: string, startSeconds: number): string {
  const t = Math.max(0, Math.floor(startSeconds));
  return t > 0 ? `https://youtu.be/${videoId}?t=${t}` : `https://youtu.be/${videoId}`;
}
