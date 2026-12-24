import crypto from 'node:crypto';
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type {
  ClipProgress,
  ClipQuality,
  ClipRecord,
  ClipRequest,
  CookieBrowser,
  FullVideoRequest,
  StoryboardFragment,
  SubtitleTrack,
  VideoChapter,
  VideoFormatsUpdate,
  VideoInfo,
  VideoStoryboard,
} from '../types';
import { binManager } from './binManager';
import { streamProxy } from './streamProxy';
import { buildFfmpegSubtitleFilter, prepareClipSubtitlesSrt } from './subtitleHelper';

interface RawYtDlpFormat {
  format_id?: string;
  format_note?: string;
  ext?: string;
  vcodec?: string;
  acodec?: string;
  height?: number;
  width?: number;
  rows?: number;
  columns?: number;
  fragments?: Array<{ url?: string; duration?: number }>;
  fps?: number;
  abr?: number;
  tbr?: number;
  filesize?: number;
  filesize_approx?: number;
  url?: string;
  protocol?: string;
  http_headers?: Record<string, string>;
}

interface RawSubtitleEntry {
  ext?: string;
  url?: string;
  name?: string;
}

interface RawYtDlpInfo {
  id?: string;
  webpage_url?: string;
  extractor?: string;
  extractor_key?: string;
  title?: string;
  uploader?: string;
  uploader_id?: string;
  channel?: string;
  duration?: number;
  width?: number;
  height?: number;
  url?: string;
  ext?: string;
  http_headers?: Record<string, string>;
  thumbnail?: string;
  thumbnails?: Array<{ url?: string; width?: number; height?: number }>;
  formats?: RawYtDlpFormat[];
  chapters?: Array<{ title?: string; start_time?: number; end_time?: number }>;
  subtitles?: Record<string, RawSubtitleEntry[]>;
  automatic_captions?: Record<string, RawSubtitleEntry[]>;
}

interface CachedVideoStreams {
  videoId: string;
  fetchedAt: number;
  info: VideoInfo;
  formats: RawYtDlpFormat[];
  subtitles: SubtitleTrack[];
  formatsReady: boolean;
  hydrationPromise: Promise<void> | null;
}

const STREAM_CACHE_TTL_MS = 2 * 60 * 60 * 1000;
const QUALITY_HEIGHT_MAP: Record<ClipQuality, number | null> = {
  best: null,
  '1080': 1080,
  '720': 720,
  '480': 480,
  '360': 360,
  '240': 240,
  '144': 144,
};

const PRIORITY_SUB_LANGS = ['tr', 'en', 'en-orig', 'tr-orig', 'de', 'fr', 'es', 'ru', 'ar', 'ja', 'ko', 'pt', 'it'];

function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}-${String(mins).padStart(2, '0')}-${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}-${String(secs).padStart(2, '0')}`;
}

function formatYtDlpSectionTime(totalSeconds: number): string {
  const clamped = Math.max(0, totalSeconds);
  const hrs = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = (clamped % 60).toFixed(2).replace(/\.00$/, '');
  const secStr = secs.includes('.')
    ? secs.split('.')[0].padStart(2, '0') + '.' + secs.split('.')[1]
    : secs.padStart(2, '0');
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${secStr}`;
}

function sanitizeFileName(name: string): string {
  return (
    name
      .replace(/[<>:"/\\|?*\x00-\x1F]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 84) || 'cutbeam-video'
  );
}

function getUniqueOutputPath(dir: string, baseName: string, ext: string): string {
  fs.mkdirSync(dir, { recursive: true });
  let candidate = path.join(dir, `${baseName}.${ext}`);
  let counter = 2;
  while (fs.existsSync(candidate)) {
    candidate = path.join(dir, `${baseName} (${counter}).${ext}`);
    counter += 1;
  }
  return candidate;
}

function killProcessTree(child: ChildProcess): void {
  if (!child.pid) return;
  if (process.platform === 'win32') {
    spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true });
  } else {
    try {
      child.kill('SIGKILL');
    } catch {
      // ignore
    }
  }
}

function runCommandWithOutput(
  cmd: string,
  args: string[],
  onStderrLine?: (line: string) => void,
  onStdoutLine?: (line: string) => void,
  registerChild?: (child: ChildProcess) => void,
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, {
      windowsHide: true,
      env: { ...process.env, PYTHONUTF8: '1' },
    });

    registerChild?.(child);

    let stdout = '';
    let stderr = '';
    let stdoutBuf = '';
    let stderrBuf = '';

    child.stdout.on('data', (chunk: Buffer) => {
      const text = chunk.toString('utf-8');
      stdout += text;
      if (onStdoutLine) {
        stdoutBuf += text;
        const lines = stdoutBuf.split(/\r?\n|\r/);
        stdoutBuf = lines.pop() || '';
        for (const line of lines) {
          if (line.trim()) onStdoutLine(line.trim());
        }
      }
    });

    child.stderr.on('data', (chunk: Buffer) => {
      const text = chunk.toString('utf-8');
      stderr += text;
      if (onStderrLine) {
        stderrBuf += text;
        const lines = stderrBuf.split(/\r?\n|\r/);
        stderrBuf = lines.pop() || '';
        for (const line of lines) {
          if (line.trim()) onStderrLine(line.trim());
        }
      }
    });

    child.on('error', reject);
    child.on('close', (code, signal) => {
      if (stdoutBuf.trim() && onStdoutLine) onStdoutLine(stdoutBuf.trim());
      if (stderrBuf.trim() && onStderrLine) onStderrLine(stderrBuf.trim());

      if (code === 0) {
        resolve({ stdout, stderr });
      } else {
        reject(
          new Error(
            formatUserFriendlyYtDlpError(stderr, `Process exited with code ${code ?? signal}`),
          ),
        );
      }
    });
  });
}

function formatUserFriendlyYtDlpError(rawStderr: string, fallbackCode: string): string {
  const errorLine =
    rawStderr
      .split(/\r?\n/)
      .filter((l) => l.includes('ERROR:'))
      .pop() || rawStderr.trim().slice(-300);

  if (!errorLine) return fallbackCode;

  const lower = errorLine.toLowerCase();
  if (lower.includes('drm')) {
    return 'DRM-protected streams are not supported.';
  }
  if (
    lower.includes('cookies-from-browser') ||
    lower.includes('authentication is required') ||
    lower.includes('login required') ||
    lower.includes('logged-in') ||
    lower.includes('sign in to confirm')
  ) {
    return 'This post requires login — enable Browser Cookies in Settings and try again.';
  }
  if (lower.includes('no video could be found') || lower.includes('unsupported url')) {
    return 'No downloadable video found at this link.';
  }
  if (lower.includes('ip address is blocked') || lower.includes('403') || lower.includes('rate-limit')) {
    return 'Access blocked or rate-limited by this platform — try Browser Cookies in Settings.';
  }

  return (
    errorLine
      .replace(/^.*ERROR:\s*(?:\[[^\]]+\]\s*[^:]*:\s*)?/i, '')
      .replace(/See\s+https?:\/\/\S+.*$/i, '')
      .trim()
      .slice(0, 140) || fallbackCode
  );
}

function parseFfmpegTimeToSeconds(line: string): number | null {
  const match = line.match(/time=(\d{2}):(\d{2}):(\d{2}(?:\.\d+)?)/);
  if (!match) return null;
  return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
}

function extractVideoIdFromUrl(url: string): string | null {
  const m = url.match(
    /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|live\/|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/i,
  );
  return m ? m[1] : null;
}

function isYouTubeUrl(url: string): boolean {
  return /(?:^https?:\/\/)?(?:(?:www|m|music)\.)?(?:youtube\.com|youtu\.be)\//i.test(url.trim());
}

function normalizeUrlCacheKey(url: string): string {
  const ytId = extractVideoIdFromUrl(url);
  if (ytId) return `yt:${ytId}`;
  return `url:${url.trim().replace(/\/+$/, '')}`;
}

function detectPlatformName(raw: RawYtDlpInfo, url: string): string {
  const extKey = (raw.extractor_key || raw.extractor || '').toLowerCase();
  const target = `${extKey} ${url.toLowerCase()}`;

  if (target.includes('youtube') || target.includes('youtu.be')) return 'YouTube';
  if (target.includes('instagram')) return 'Instagram';
  if (target.includes('twitter') || /\bx\.com\b/.test(target)) return 'X';
  if (target.includes('tiktok')) return 'TikTok';
  if (target.includes('reddit') || target.includes('redd.it')) return 'Reddit';
  if (target.includes('twitch')) return 'Twitch';
  if (target.includes('kick')) return 'Kick';
  if (target.includes('vimeo')) return 'Vimeo';
  if (target.includes('facebook') || target.includes('fb.watch')) return 'Facebook';
  if (target.includes('threads')) return 'Threads';
  if (target.includes('bluesky') || target.includes('bsky.app')) return 'Bluesky';
  if (target.includes('dailymotion')) return 'Dailymotion';
  if (target.includes('bilibili')) return 'Bilibili';
  if (target.includes('soundcloud')) return 'SoundCloud';
  if (target.includes('streamable')) return 'Streamable';
  if (target.includes('pinterest')) return 'Pinterest';
  if (target.includes('rumble')) return 'Rumble';

  if (raw.extractor_key && raw.extractor_key.toLowerCase() !== 'generic') {
    return raw.extractor_key.replace(/Tab$/i, '');
  }
  try {
    const host = new URL(url).hostname.replace(/^www\./i, '');
    const base = host.split('.')[0];
    return base ? base.charAt(0).toUpperCase() + base.slice(1) : 'Web';
  } catch {
    return 'Web';
  }
}

function isHttpProtocol(protocol?: string): boolean {
  if (!protocol) return true;
  return protocol === 'https' || protocol === 'http';
}

function hasVideoTrack(f: RawYtDlpFormat): boolean {
  if (f.vcodec === 'none') return false;
  if (f.vcodec && f.vcodec !== 'none') return true;
  return typeof f.height === 'number' && f.height > 0 && f.ext !== 'm4a' && f.ext !== 'mp3' && f.ext !== 'webm_audio';
}

function hasAudioTrack(f: RawYtDlpFormat): boolean {
  if (f.acodec === 'none') return false;
  return Boolean(f.acodec && f.acodec !== 'none');
}

function detectIsVertical(raw: RawYtDlpInfo, formats: RawYtDlpFormat[]): boolean {
  if (typeof raw.width === 'number' && typeof raw.height === 'number' && raw.width > 0 && raw.height > 0) {
    return raw.height > raw.width * 1.05;
  }
  const bestV = formats
    .filter((f) => hasVideoTrack(f) && typeof f.width === 'number' && typeof f.height === 'number' && f.width > 0 && f.height > 0)
    .sort((a, b) => (b.height || 0) - (a.height || 0))[0];
  if (bestV && bestV.width && bestV.height) {
    return bestV.height > bestV.width * 1.05;
  }
  return false;
}

function isHlsProtocol(protocol?: string): boolean {
  return Boolean(protocol && /^m3u8/i.test(protocol));
}

function isLikelyMuxedProgressive(f: RawYtDlpFormat): boolean {
  if (!f.url || !isHttpProtocol(f.protocol)) return false;
  if (f.vcodec === 'none' || f.acodec === 'none') return false;
  if (f.ext && f.ext !== 'mp4' && f.ext !== 'webm' && f.ext !== 'mov') return false;
  // Either explicit video+audio codecs (e.g. YouTube f18) OR muxed MP4 with unspecified codecs (e.g. X http-2176, TikTok, Instagram)
  if (hasVideoTrack(f) && hasAudioTrack(f)) return true;
  return Boolean(hasVideoTrack(f) && !f.acodec);
}

/**
 * Tiny 1-byte Range probe (~100ms, 1 byte) to verify an upstream stream actually returns 200/206
 * instead of HTTP 403 before handing it to the HTML5 <video> / <audio> player.
 */
async function isStreamReachable(
  url: string,
  baseHeaders: Record<string, string> = {},
): Promise<boolean> {
  try {
    const headers: Record<string, string> = {
      'User-Agent':
        baseHeaders['User-Agent'] ||
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      Accept: '*/*',
      Range: 'bytes=0-0',
    };
    for (const key of ['Referer', 'Origin', 'Cookie', 'Accept-Language'] as const) {
      const val = baseHeaders[key] || baseHeaders[key.toLowerCase()];
      if (val) headers[key] = val;
    }
    const res = await fetch(url, {
      method: 'GET',
      headers,
      redirect: 'follow',
      signal: AbortSignal.timeout(7000),
    });
    res.body?.cancel().catch(() => {});
    return res.status === 200 || res.status === 206;
  } catch {
    return false;
  }
}

async function registerPreviewStreams(
  raw: RawYtDlpInfo,
  formats: RawYtDlpFormat[],
): Promise<{
  previewUrl: string | null;
  previewAudioUrl: string | null;
  primaryFormat: RawYtDlpFormat | null;
}> {
  const mimeForAudio = (f: RawYtDlpFormat) =>
    f.ext === 'webm'
      ? 'audio/webm'
      : f.ext === 'ogg'
        ? 'audio/ogg'
        : f.ext === 'mp3'
          ? 'audio/mpeg'
          : 'audio/mp4';

  // 1) Best single-file progressive streams with BOTH video + audio (YouTube f18, X http-*, TikTok, etc.)
  const muxedCandidates = formats
    .filter((f) => isLikelyMuxedProgressive(f))
    .sort((a, b) => {
      const aExplicit = hasAudioTrack(a) ? 1 : 0;
      const bExplicit = hasAudioTrack(b) ? 1 : 0;
      if (aExplicit !== bExplicit) return bExplicit - aExplicit;
      const aMp4 = a.ext === 'mp4' ? 1 : 0;
      const bMp4 = b.ext === 'mp4' ? 1 : 0;
      if (aMp4 !== bMp4) return bMp4 - aMp4;
      const aCap = (a.height || 0) <= 1080 ? 1 : 0;
      const bCap = (b.height || 0) <= 1080 ? 1 : 0;
      if (aCap !== bCap) return bCap - aCap;
      return (b.height || 0) - (a.height || 0);
    });

  for (const cand of muxedCandidates.slice(0, 3)) {
    const hdrs = cand.http_headers || raw.http_headers || {};
    if (await isStreamReachable(cand.url!, hdrs)) {
      return {
        previewUrl: streamProxy.register(
          cand.url!,
          hdrs,
          cand.ext === 'webm' ? 'video/webm' : 'video/mp4',
        ),
        previewAudioUrl: null,
        primaryFormat: cand,
      };
    }
  }

  // 2) DASH split streams (video-only MP4/WebM + separate audio-only M4A/WebM — Instagram Reels, Reddit, YouTube DASH)
  const dashVideos = formats
    .filter(
      (f) =>
        f.url &&
        hasVideoTrack(f) &&
        isHttpProtocol(f.protocol) &&
        (!f.ext || f.ext === 'mp4' || f.ext === 'webm' || f.ext === 'mov'),
    )
    .sort((a, b) => {
      const aMp4 = a.ext === 'mp4' ? 1 : 0;
      const bMp4 = b.ext === 'mp4' ? 1 : 0;
      if (aMp4 !== bMp4) return bMp4 - aMp4;
      const aAvc = a.vcodec?.startsWith('avc1') ? 1 : 0;
      const bAvc = b.vcodec?.startsWith('avc1') ? 1 : 0;
      if (aAvc !== bAvc) return bAvc - aAvc;
      const aIdeal = (a.height || 0) >= 360 && (a.height || 0) <= 1080 ? 1 : 0;
      const bIdeal = (b.height || 0) >= 360 && (b.height || 0) <= 1080 ? 1 : 0;
      if (aIdeal !== bIdeal) return bIdeal - aIdeal;
      return (b.height || 0) - (a.height || 0);
    });

  const dashAudios = formats
    .filter(
      (f) =>
        f.url &&
        (!f.vcodec || f.vcodec === 'none') &&
        !f.height &&
        hasAudioTrack(f) &&
        isHttpProtocol(f.protocol) &&
        (!f.ext || f.ext === 'm4a' || f.ext === 'mp4' || f.ext === 'webm' || f.ext === 'mp3' || f.ext === 'ogg'),
    )
    .sort((a, b) => {
      const aM4a = a.ext === 'm4a' || a.acodec?.startsWith('mp4a') ? 1 : 0;
      const bM4a = b.ext === 'm4a' || b.acodec?.startsWith('mp4a') ? 1 : 0;
      if (aM4a !== bM4a) return bM4a - aM4a;
      const aStd = (a.abr || 128) <= 192 ? 1 : 0;
      const bStd = (b.abr || 128) <= 192 ? 1 : 0;
      if (aStd !== bStd) return bStd - aStd;
      return (b.abr || 0) - (a.abr || 0);
    });

  for (const vCand of dashVideos.slice(0, 3)) {
    const vHdrs = vCand.http_headers || raw.http_headers || {};
    if (!(await isStreamReachable(vCand.url!, vHdrs))) continue;

    let previewAudioUrl: string | null = null;
    // Only pair separate audio when the chosen video track explicitly has no audio
    if (vCand.acodec === 'none') {
      for (const aCand of dashAudios.slice(0, 3)) {
        const aHdrs = aCand.http_headers || raw.http_headers || {};
        if (await isStreamReachable(aCand.url!, aHdrs)) {
          previewAudioUrl = streamProxy.register(aCand.url!, aHdrs, mimeForAudio(aCand));
          break;
        }
      }
    }

    return {
      previewUrl: streamProxy.register(
        vCand.url!,
        vHdrs,
        vCand.ext === 'webm' ? 'video/webm' : 'video/mp4',
      ),
      previewAudioUrl,
      primaryFormat: vCand,
    };
  }

  // 3) Top-level direct URL (simple extractors)
  if (raw.url && /^https?:\/\//i.test(raw.url) && (!raw.ext || raw.ext === 'mp4' || raw.ext === 'webm')) {
    const hdrs = raw.http_headers || {};
    if (await isStreamReachable(raw.url, hdrs)) {
      return {
        previewUrl: streamProxy.register(raw.url, hdrs, raw.ext === 'webm' ? 'video/webm' : 'video/mp4'),
        previewAudioUrl: null,
        primaryFormat: {
          url: raw.url,
          ext: raw.ext || 'mp4',
          height: raw.height,
          width: raw.width,
          http_headers: hdrs,
          protocol: 'https',
        },
      };
    }
  }

  // 4) HLS (m3u8 / m3u8_native) live stream-copy fallback (for SABR-only YouTube, HLS-only X, Twitch, Kick, Vimeo)
  const hlsCand = formats
    .filter((f) => f.url && hasVideoTrack(f) && isHlsProtocol(f.protocol))
    .sort((a, b) => {
      const aHasAudio = a.acodec !== 'none' ? 1 : 0;
      const bHasAudio = b.acodec !== 'none' ? 1 : 0;
      if (aHasAudio !== bHasAudio) return bHasAudio - aHasAudio;
      const aIdeal = (a.height || 0) >= 360 && (a.height || 0) <= 720 ? 1 : 0;
      const bIdeal = (b.height || 0) >= 360 && (b.height || 0) <= 720 ? 1 : 0;
      if (aIdeal !== bIdeal) return bIdeal - aIdeal;
      const aCap = (a.height || 0) <= 1080 ? 1 : 0;
      const bCap = (b.height || 0) <= 1080 ? 1 : 0;
      if (aCap !== bCap) return bCap - aCap;
      return (b.height || 0) - (a.height || 0);
    })[0];

  if (hlsCand?.url) {
    try {
      const ffmpegPath = binManager.getFfmpegPath();
      const hdrs = hlsCand.http_headers || raw.http_headers || {};
      let hlsAudioUrl: string | null = null;
      if (hlsCand.acodec === 'none') {
        const pairAudio =
          dashAudios[0] ||
          formats.find((f) => f.url && (!f.vcodec || f.vcodec === 'none') && hasAudioTrack(f));
        if (pairAudio?.url) {
          hlsAudioUrl = pairAudio.url;
        }
      }
      return {
        previewUrl: streamProxy.registerHls(hlsCand.url, hdrs, ffmpegPath, hlsAudioUrl),
        previewAudioUrl: null,
        primaryFormat: hlsCand,
      };
    } catch {
      // ignore if ffmpeg missing
    }
  }

  return { previewUrl: null, previewAudioUrl: null, primaryFormat: null };
}

function extractBestStoryboard(formats: RawYtDlpFormat[]): VideoStoryboard | null {
  const candidates = formats
    .filter(
      (f) =>
        (f.format_note === 'storyboard' || f.protocol === 'mhtml') &&
        f.width &&
        f.height &&
        f.rows &&
        f.columns &&
        Array.isArray(f.fragments) &&
        f.fragments.length > 0,
    )
    .sort((a, b) => {
      // Prefer crisp medium storyboard (~160px width) to balance clarity and bandwidth
      const aDist = Math.abs((a.width || 0) - 160);
      const bDist = Math.abs((b.width || 0) - 160);
      return aDist - bDist;
    });

  const best = candidates[0];
  if (!best || !best.fragments) return null;

  const fragments: StoryboardFragment[] = best.fragments
    .filter((fr) => typeof fr.url === 'string' && typeof fr.duration === 'number' && fr.duration > 0)
    .map((fr) => ({ url: fr.url!, duration: fr.duration! }));

  if (fragments.length === 0) return null;

  return {
    width: best.width!,
    height: best.height!,
    rows: best.rows!,
    cols: best.columns!,
    fragments,
  };
}

function extractCuratedSubtitles(raw: RawYtDlpInfo): SubtitleTrack[] {
  const tracks: SubtitleTrack[] = [];
  const seenBaseLangs = new Set<string>();

  const findVtt = (entries?: RawSubtitleEntry[]): RawSubtitleEntry | undefined => {
    if (!Array.isArray(entries)) return undefined;
    return entries.find((e) => e.ext === 'vtt' && e.url) || entries.find((e) => e.url);
  };

  const formatLabel = (lang: string, name: string | undefined, isAuto: boolean): string => {
    const cleanLang = lang.replace(/-orig$/i, '').toUpperCase();
    const base = name ? name.split('(')[0].trim() : cleanLang;
    return isAuto ? `${base} (Oto)` : base;
  };

  // 1) Manual subtitles (highest quality)
  const manual = raw.subtitles || {};
  const manualKeys = Object.keys(manual).sort((a, b) => {
    const ai = PRIORITY_SUB_LANGS.indexOf(a.toLowerCase());
    const bi = PRIORITY_SUB_LANGS.indexOf(b.toLowerCase());
    return (ai === -1 ? 999 : ai) - (bi === -1 ? 999 : bi);
  });

  for (const lang of manualKeys) {
    if (tracks.length >= 10) break;
    const entry = findVtt(manual[lang]);
    if (!entry?.url) continue;
    const baseKey = lang.toLowerCase().split('-')[0];
    if (seenBaseLangs.has(baseKey)) continue;
    seenBaseLangs.add(baseKey);
    tracks.push({
      lang,
      label: formatLabel(lang, entry.name, false),
      url: entry.url,
      isAuto: false,
    });
  }

  // 2) Curated auto-captions (original language + priority languages like TR/EN)
  const auto = raw.automatic_captions || {};
  const origKeys = Object.keys(auto).filter((k) => k.endsWith('-orig'));
  const candidateAutoKeys = [...origKeys, ...PRIORITY_SUB_LANGS].filter((k) => k in auto);

  for (const lang of candidateAutoKeys) {
    if (tracks.length >= 10) break;
    const baseKey = lang.toLowerCase().split('-')[0];
    if (seenBaseLangs.has(baseKey)) continue;
    const entry = findVtt(auto[lang]);
    if (!entry?.url) continue;
    seenBaseLangs.add(baseKey);
    tracks.push({
      lang,
      label: formatLabel(lang, entry.name, true),
      url: entry.url,
      isAuto: true,
    });
  }

  return tracks;
}

function extractHeightsAndSizes(
  formats: RawYtDlpFormat[],
  duration: number,
): { availableQualities: number[]; qualitySizes: Record<number, number> } {
  const heights = Array.from(
    new Set(
      formats
        .filter(
          (f) =>
            hasVideoTrack(f) &&
            typeof f.height === 'number' &&
            f.height >= 144,
        )
        .map((f) => f.height as number),
    ),
  ).sort((a, b) => b - a);

  const bestAudio = formats
    .filter((f) => f.vcodec === 'none' && hasAudioTrack(f))
    .sort((a, b) => {
      const aM4a = a.acodec?.startsWith('mp4a') ? 1 : 0;
      const bM4a = b.acodec?.startsWith('mp4a') ? 1 : 0;
      if (aM4a !== bM4a) return bM4a - aM4a;
      const aAbr = a.abr || 128;
      const bAbr = b.abr || 128;
      const aStd = aAbr <= 192 ? 1 : 0;
      const bStd = bAbr <= 192 ? 1 : 0;
      if (aStd !== bStd) return bStd - aStd;
      return bAbr - aAbr;
    })[0];
  const audioBytes =
    bestAudio?.filesize ||
    bestAudio?.filesize_approx ||
    (bestAudio?.abr && duration > 0
      ? Math.round(((bestAudio.abr * 1000) / 8) * duration)
      : Math.round(16_000 * duration));

  const qualitySizes: Record<number, number> = {};
  for (const h of heights) {
    const vCandidates = formats
      .filter((f) => hasVideoTrack(f) && f.height === h)
      .sort((a, b) => {
        const aDash = a.acodec === 'none' ? 1 : 0;
        const bDash = b.acodec === 'none' ? 1 : 0;
        if (aDash !== bDash) return bDash - aDash;
        const aAvc = a.vcodec?.startsWith('avc1') ? 1 : 0;
        const bAvc = b.vcodec?.startsWith('avc1') ? 1 : 0;
        if (aAvc !== bAvc) return bAvc - aAvc;
        return (b.tbr || 0) - (a.tbr || 0);
      });
    const bestV = vCandidates[0];
    if (!bestV) continue;
    const vBytes =
      bestV.filesize ||
      bestV.filesize_approx ||
      (bestV.tbr && duration > 0 ? Math.round(((bestV.tbr * 1000) / 8) * duration) : 0);
    if (vBytes > 0) {
      const hasAudio = bestV.acodec !== 'none';
      qualitySizes[h] = hasAudio ? vBytes : vBytes + audioBytes;
    }
  }

  return { availableQualities: heights, qualitySizes };
}

function buildVideoInfo(
  raw: RawYtDlpInfo,
  fallbackUrl: string,
  previewUrl: string | null,
  previewAudioUrl: string | null,
  formatsReady: boolean,
): VideoInfo {
  const formats = raw.formats || [];
  const duration = Math.max(1, Math.round(raw.duration || 0));
  const { availableQualities, qualitySizes } = extractHeightsAndSizes(formats, duration);
  const storyboard = extractBestStoryboard(formats);
  const subtitles = extractCuratedSubtitles(raw);

  const chapters: VideoChapter[] = (raw.chapters || [])
    .filter((c) => typeof c.start_time === 'number' && typeof c.end_time === 'number')
    .map((c) => ({
      title: c.title || '',
      startTime: c.start_time!,
      endTime: c.end_time!,
    }));

  const platform = detectPlatformName(raw, raw.webpage_url || fallbackUrl);
  const isVertical = detectIsVertical(raw, formats);
  const bestThumb =
    raw.thumbnail ||
    (raw.thumbnails || [])
      .filter((t) => t.url)
      .sort((a, b) => (b.width || 0) - (a.width || 0))[0]?.url ||
    (platform === 'YouTube' && raw.id ? `https://i.ytimg.com/vi/${raw.id}/hqdefault.jpg` : '');

  return {
    id: raw.id || crypto.randomBytes(6).toString('hex'),
    url: raw.webpage_url || fallbackUrl,
    platform,
    isVertical,
    title: raw.title || `${platform} Video`,
    channel: raw.channel || raw.uploader || raw.uploader_id || platform,
    duration,
    thumbnail: bestThumb,
    previewUrl,
    previewAudioUrl,
    availableQualities,
    qualitySizes,
    chapters,
    storyboard,
    subtitles,
    formatsReady,
  };
}

function selectDirectStreams(
  formats: RawYtDlpFormat[],
  quality: ClipQuality,
): { video: RawYtDlpFormat | null; audio: RawYtDlpFormat | null } {
  const cap = QUALITY_HEIGHT_MAP[quality];

  const httpFormats = formats.filter((f) => f.url && isHttpProtocol(f.protocol));

  const videoCandidates = httpFormats
    .filter(
      (f) =>
        hasVideoTrack(f) &&
        typeof f.height === 'number' &&
        f.height >= 144 &&
        (cap === null || f.height <= cap),
    )
    .sort((a, b) => {
      if ((b.height || 0) !== (a.height || 0)) return (b.height || 0) - (a.height || 0);
      const aDash = a.acodec === 'none' ? 1 : 0;
      const bDash = b.acodec === 'none' ? 1 : 0;
      if (aDash !== bDash) return bDash - aDash;
      const aAvc = a.vcodec?.startsWith('avc1') ? 1 : 0;
      const bAvc = b.vcodec?.startsWith('avc1') ? 1 : 0;
      if (aAvc !== bAvc) return bAvc - aAvc;
      return (b.fps || 30) - (a.fps || 30);
    });

  const chosenVideo =
    videoCandidates[0] ||
    httpFormats
      .filter((f) => hasVideoTrack(f) && typeof f.height === 'number')
      .sort((a, b) => (a.height || 9999) - (b.height || 9999))[0] ||
    httpFormats.find((f) => hasVideoTrack(f)) ||
    null;

  const audioCandidates = httpFormats
    .filter((f) => f.vcodec === 'none' && hasAudioTrack(f))
    .sort((a, b) => {
      const aM4a = a.acodec?.startsWith('mp4a') ? 1 : 0;
      const bM4a = b.acodec?.startsWith('mp4a') ? 1 : 0;
      if (aM4a !== bM4a) return bM4a - aM4a;
      return (b.abr || 0) - (a.abr || 0);
    });

  const chosenAudio = audioCandidates[0] || (chosenVideo && chosenVideo.acodec !== 'none' ? chosenVideo : null);

  return { video: chosenVideo, audio: chosenAudio };
}

/**
 * Downloads lightweight thumbnail image (~15 KB) for MP3 ID3 album cover embedding
 * across YouTube, Instagram, X, TikTok, Reddit, and any other supported platform.
 */
async function downloadCoverImage(thumbnailUrl: string | undefined, jobId: string): Promise<string | null> {
  if (!thumbnailUrl || !/^https?:\/\//i.test(thumbnailUrl)) return null;
  try {
    const res = await fetch(thumbnailUrl, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const arr = Buffer.from(await res.arrayBuffer());
    if (arr.length < 1000) return null;
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    const ext = ct.includes('png') ? 'png' : ct.includes('webp') ? 'webp' : 'jpg';
    const out = path.join(os.tmpdir(), `cutbeam-cover-${jobId}.${ext}`);
    fs.writeFileSync(out, arr);
    return out;
  } catch {
    return null;
  }
}

function buildFfmpegHeaderArgs(httpHeaders?: Record<string, string>): string[] {
  const defaultUA =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
  const ua = httpHeaders?.['User-Agent'] || defaultUA;
  const args: string[] = ['-user_agent', ua];

  const extraLines: string[] = [];
  if (httpHeaders) {
    for (const key of ['Referer', 'Origin', 'Cookie', 'Accept-Language'] as const) {
      const val = httpHeaders[key] || httpHeaders[key.toLowerCase()];
      if (val && !/[\r\n]/.test(val)) {
        extraLines.push(`${key}: ${val}`);
      }
    }
  }
  if (extraLines.length > 0) {
    args.push('-headers', `${extraLines.join('\r\n')}\r\n`);
  }
  return args;
}

const SAFE_VERTICAL_CROP_FILTER =
  "crop='min(iw,ih*9/16)':'min(ih,iw*16/9)':'(iw-min(iw,ih*9/16))/2':'(ih-min(ih,iw*16/9))/2'";

function getCookieArgs(cookieBrowser?: CookieBrowser): string[] {
  if (!cookieBrowser || cookieBrowser === 'none') return [];
  return ['--cookies-from-browser', cookieBrowser];
}

function computeDiscordVideoBitrateKbps(clipDuration: number, mute: boolean): number {
  // Keep final MP4 safely under 9.5 MB (Discord 10 MB limit)
  const targetTotalKB = 9.2 * 1024;
  const totalKbps = (targetTotalKB * 8) / Math.max(1, clipDuration);
  const audioKbps = mute ? 0 : 96;
  return Math.max(180, Math.min(4500, Math.floor(totalKbps - audioKbps)));
}

class ClipEngine {
  private activeJobs = new Map<
    string,
    { child: ChildProcess | null; cancelled: boolean; tempFiles: string[] }
  >();
  private streamCache = new Map<string, CachedVideoStreams>();
  private urlToVideoId = new Map<string, string>();

  private putCache(entry: CachedVideoStreams, originalUrl?: string): void {
    if (this.streamCache.size >= 10) {
      const oldest = this.streamCache.keys().next().value;
      if (oldest) this.streamCache.delete(oldest);
    }
    this.streamCache.set(entry.videoId, entry);
    if (originalUrl) {
      this.urlToVideoId.set(normalizeUrlCacheKey(originalUrl), entry.videoId);
    }
    this.urlToVideoId.set(normalizeUrlCacheKey(entry.info.url), entry.videoId);
  }

  private getValidCache(videoId: string): CachedVideoStreams | null {
    const entry = this.streamCache.get(videoId);
    if (!entry) return null;
    if (Date.now() - entry.fetchedAt > STREAM_CACHE_TTL_MS) {
      this.streamCache.delete(videoId);
      return null;
    }
    return entry;
  }

  private getValidCacheByUrl(url: string): CachedVideoStreams | null {
    const mappedId = this.urlToVideoId.get(normalizeUrlCacheKey(url)) || extractVideoIdFromUrl(url);
    return mappedId ? this.getValidCache(mappedId) : null;
  }

  private async runYtDlpJson(
    ytdlpPath: string,
    url: string,
    extraArgs: string[],
    cookieBrowser?: CookieBrowser,
  ): Promise<RawYtDlpInfo> {
    const jsArgs = binManager.getJsRuntimeArgs();
    const cookieArgs = getCookieArgs(cookieBrowser);

    const buildArgs = (withCookies: boolean) => [
      '--dump-single-json',
      '--no-warnings',
      '--no-playlist',
      '--skip-download',
      ...jsArgs,
      ...(withCookies ? cookieArgs : []),
      ...extraArgs,
      url,
    ];

    let stdout: string;
    try {
      ({ stdout } = await runCommandWithOutput(ytdlpPath, buildArgs(cookieArgs.length > 0)));
    } catch (err) {
      // If browser cookie DB is locked (common on Chrome/Edge while open), gracefully retry without cookies
      if (cookieArgs.length > 0) {
        ({ stdout } = await runCommandWithOutput(ytdlpPath, buildArgs(false)));
      } else {
        throw err;
      }
    }

    const jsonLine = stdout.split(/\r?\n/).find((line) => line.trim().startsWith('{'));
    if (!jsonLine) {
      throw new Error('Could not load video metadata. Try enabling Browser Cookies in Settings for private or login-gated posts.');
    }
    return JSON.parse(jsonLine) as RawYtDlpInfo;
  }

  /**
   * Fast multi-platform video inspection:
   * - For YouTube: two-phase parallel fetch (android_vr ~3.5s + default,-tv hydration).
   * - For Instagram, X, TikTok, Reddit, Twitch, Vimeo & 1,000+ other sites: clean direct extraction.
   */
  async fetchVideoInfo(
    url: string,
    cookieBrowser: CookieBrowser = 'none',
    onFormatsReady?: (update: VideoFormatsUpdate) => void,
  ): Promise<VideoInfo> {
    const cached = this.getValidCacheByUrl(url);
    if (cached) {
      return cached.info;
    }

    const ytdlpPath = await binManager.ensureYtDlp();
    await streamProxy.start();

    const youtube = isYouTubeUrl(url);

    // Non-YouTube platforms (Instagram, X, TikTok, Reddit, Twitch, Vimeo, etc.)
    if (!youtube) {
      const raw = await this.runYtDlpJson(ytdlpPath, url, [], cookieBrowser);
      const formats = raw.formats || [];
      const { previewUrl, previewAudioUrl, primaryFormat } = await registerPreviewStreams(
        raw,
        formats,
      );

      const info = buildVideoInfo(raw, url, previewUrl, previewAudioUrl, true);
      const effectiveFormats: RawYtDlpFormat[] =
        formats.length > 0
          ? formats
          : primaryFormat
            ? [primaryFormat]
            : [];
      this.putCache(
        {
          videoId: info.id,
          fetchedAt: Date.now(),
          info,
          formats: effectiveFormats,
          subtitles: info.subtitles,
          formatsReady: true,
          hydrationPromise: null,
        },
        url,
      );
      return info;
    }

    // YouTube: two-phase parallel fetch using web_embedded + android + default (solves SABR HTTP 403 + keeps HLS fallback!)
    const fullPromise = this.runYtDlpJson(
      ytdlpPath,
      url,
      [
        '--extractor-args',
        'youtube:player_client=web_embedded,android,default,-tv;skip=translated_subs',
      ],
      cookieBrowser,
    );

    // Phase 1 tries web_embedded + android (~3-4s) for immediate seekable HTTP 206 video+audio preview
    const fastPromise =
      cookieBrowser === 'none'
        ? this.runYtDlpJson(ytdlpPath, url, [
            '--extractor-args',
            'youtube:player_client=web_embedded,android;skip=translated_subs',
          ]).catch(() => null)
        : Promise.resolve(null);

    const fastRaw = await fastPromise;

    if (fastRaw && fastRaw.id) {
      const fastPreview = await registerPreviewStreams(fastRaw, fastRaw.formats || []);
      const fastInfo = buildVideoInfo(
        fastRaw,
        url,
        fastPreview.previewUrl,
        fastPreview.previewAudioUrl,
        false,
      );
      const cacheEntry: CachedVideoStreams = {
        videoId: fastInfo.id,
        fetchedAt: Date.now(),
        info: fastInfo,
        formats: fastRaw.formats || [],
        subtitles: fastInfo.subtitles,
        formatsReady: false,
        hydrationPromise: null,
      };

      cacheEntry.hydrationPromise = fullPromise
        .then(async (fullRaw) => {
          const fullFormats = fullRaw.formats || [];
          const { availableQualities, qualitySizes } = extractHeightsAndSizes(
            fullFormats,
            fastInfo.duration,
          );
          const storyboard = extractBestStoryboard(fullFormats) || cacheEntry.info.storyboard;
          const subtitles = extractCuratedSubtitles(fullRaw);

          // Keep Phase 1 preview if it's already a verified seekable HTTP stream; upgrade if missing or HLS-only
          let upgradedPreview = cacheEntry.info.previewUrl;
          let upgradedAudio = cacheEntry.info.previewAudioUrl ?? null;
          if (!upgradedPreview || upgradedPreview.includes('hls=1')) {
            const p2 = await registerPreviewStreams(fullRaw, fullFormats);
            if (p2.previewUrl && (!upgradedPreview || !p2.previewUrl.includes('hls=1'))) {
              upgradedPreview = p2.previewUrl;
              upgradedAudio = p2.previewAudioUrl;
            }
          }

          const chapters: VideoChapter[] =
            (fullRaw.chapters || []).length > 0
              ? (fullRaw.chapters || [])
                  .filter((c) => typeof c.start_time === 'number' && typeof c.end_time === 'number')
                  .map((c) => ({
                    title: c.title || '',
                    startTime: c.start_time!,
                    endTime: c.end_time!,
                  }))
              : cacheEntry.info.chapters;

          cacheEntry.formats = fullFormats;
          cacheEntry.subtitles = subtitles;
          cacheEntry.fetchedAt = Date.now();
          cacheEntry.formatsReady = true;
          cacheEntry.info = {
            ...cacheEntry.info,
            previewUrl: upgradedPreview,
            previewAudioUrl: upgradedAudio,
            availableQualities,
            qualitySizes,
            chapters,
            storyboard,
            subtitles,
            formatsReady: true,
          };

          onFormatsReady?.({
            videoId: cacheEntry.videoId,
            availableQualities,
            qualitySizes,
            previewUrl: upgradedPreview,
            previewAudioUrl: upgradedAudio,
            chapters,
            storyboard,
            subtitles,
            formatsReady: true,
          });
        })
        .catch(() => {
          cacheEntry.formatsReady = true;
          cacheEntry.info = { ...cacheEntry.info, formatsReady: true };
          onFormatsReady?.({
            videoId: cacheEntry.videoId,
            availableQualities: cacheEntry.info.availableQualities,
            qualitySizes: cacheEntry.info.qualitySizes,
            previewUrl: cacheEntry.info.previewUrl,
            previewAudioUrl: cacheEntry.info.previewAudioUrl ?? null,
            formatsReady: true,
          });
        });

      this.putCache(cacheEntry, url);
      return fastInfo;
    }

    const fullRaw = await fullPromise;
    const { previewUrl, previewAudioUrl } = await registerPreviewStreams(
      fullRaw,
      fullRaw.formats || [],
    );

    const info = buildVideoInfo(fullRaw, url, previewUrl, previewAudioUrl, true);
    this.putCache(
      {
        videoId: info.id,
        fetchedAt: Date.now(),
        info,
        formats: fullRaw.formats || [],
        subtitles: info.subtitles,
        formatsReady: true,
        hydrationPromise: null,
      },
      url,
    );
    return info;
  }

  cancelJob(jobId: string): boolean {
    const job = this.activeJobs.get(jobId);
    if (!job) return false;
    job.cancelled = true;
    if (job.child) {
      killProcessTree(job.child);
    }
    for (const file of job.tempFiles) {
      try {
        if (fs.existsSync(file)) fs.unlinkSync(file);
      } catch {
        // ignore
      }
    }
    this.activeJobs.delete(jobId);
    return true;
  }

  private async tryFastDirectClip(
    jobId: string,
    req: ClipRequest,
    start: number,
    end: number,
    clipDuration: number,
    finalPath: string,
    ffmpegPath: string,
    srtPath: string | null,
    coverPath: string | null,
    jobState: { child: ChildProcess | null; cancelled: boolean; tempFiles: string[] },
    emit: (p: Omit<ClipProgress, 'jobId'>) => void,
  ): Promise<boolean> {
    const cached = this.getValidCache(req.videoId);
    if (!cached) return false;

    if (!cached.formatsReady && cached.hydrationPromise) {
      emit({ stage: 'preparing', percent: 12 });
      await cached.hydrationPromise;
      if (jobState.cancelled) throw new Error('CANCELLED');
    }

    const { video, audio } = selectDirectStreams(cached.formats, req.quality);
    const muted = Boolean(req.mute);
    if (req.format === 'mp3' && !audio?.url) return false;
    if (req.format === 'gif' && !video?.url) return false;
    if (req.format === 'mp4' && (!video?.url || (!muted && !audio?.url))) return false;

    const makeInputArgs = (headers: Record<string, string> | undefined, streamUrl: string) => [
      ...buildFfmpegHeaderArgs(headers),
      '-reconnect',
      '1',
      '-reconnect_streamed',
      '1',
      '-reconnect_delay_max',
      '2',
      '-ss',
      start.toFixed(3),
      '-t',
      clipDuration.toFixed(3),
      '-i',
      streamUrl,
    ];

    const ffArgs: string[] = ['-y'];

    if (req.format === 'mp3') {
      ffArgs.push(...makeInputArgs(audio!.http_headers, audio!.url!));
      if (coverPath && fs.existsSync(coverPath)) {
        ffArgs.push(
          '-i',
          coverPath,
          '-map',
          '0:a:0',
          '-map',
          '1:v:0',
          '-c:a',
          'libmp3lame',
          '-b:a',
          '192k',
          '-c:v',
          'mjpeg',
          '-id3v2_version',
          '3',
          '-metadata',
          `title=${req.customFileName || req.title}`,
          '-metadata',
          `artist=${req.channel || req.platform || 'Cutbeam'}`,
          '-metadata:s:v',
          'title=Album cover',
          '-metadata:s:v',
          'comment=Cover (front)',
          finalPath,
        );
      } else {
        ffArgs.push(
          '-vn',
          '-c:a',
          'libmp3lame',
          '-b:a',
          '192k',
          '-id3v2_version',
          '3',
          '-metadata',
          `title=${req.customFileName || req.title}`,
          '-metadata',
          `artist=${req.channel || req.platform || 'Cutbeam'}`,
          finalPath,
        );
      }
    } else if (req.format === 'gif') {
      const filters: string[] = [];
      if (req.aspect === 'vertical') {
        filters.push(SAFE_VERTICAL_CROP_FILTER);
      }
      const width = req.aspect === 'vertical' ? 420 : 540;
      filters.push(`fps=15`, `scale=${width}:-1:flags=lanczos`);
      if (srtPath) {
        filters.push(buildFfmpegSubtitleFilter(srtPath, req.aspect === 'vertical'));
      }
      ffArgs.push(
        ...makeInputArgs(video!.http_headers, video!.url!),
        '-an',
        '-vf',
        `${filters.join(',')},split[s0][s1];[s0]palettegen=stats_mode=diff[p];[s1][p]paletteuse=dither=bayer:bayer_scale=3`,
        '-loop',
        '0',
        finalPath,
      );
    } else {
      if (muted) {
        // Mute skips downloading audio completely — faster & saves bandwidth!
        ffArgs.push(...makeInputArgs(video!.http_headers, video!.url!), '-map', '0:v:0', '-an');
      } else if (video!.url === audio!.url) {
        ffArgs.push(...makeInputArgs(video!.http_headers, video!.url!));
      } else {
        ffArgs.push(
          ...makeInputArgs(video!.http_headers, video!.url!),
          ...makeInputArgs(audio!.http_headers, audio!.url!),
          '-map',
          '0:v:0',
          '-map',
          '1:a:0',
        );
      }

      const vFilters: string[] = [];
      if (req.aspect === 'vertical') {
        const targetH = Math.min(1920, Math.max(480, (video!.height || 720) >= 720 ? 1920 : 1280));
        const targetW = Math.round((targetH * 9) / 16 / 2) * 2;
        vFilters.push(
          `${SAFE_VERTICAL_CROP_FILTER},scale=${targetW}:${targetH}:force_original_aspect_ratio=decrease,pad=${targetW}:${targetH}:(ow-iw)/2:(oh-ih)/2,setsar=1`,
        );
      }
      if (srtPath) {
        vFilters.push(buildFfmpegSubtitleFilter(srtPath, req.aspect === 'vertical'));
      }
      if (vFilters.length > 0) {
        ffArgs.push('-vf', vFilters.join(','));
      }

      if (req.discordCompress) {
        const targetKbps = computeDiscordVideoBitrateKbps(clipDuration, muted);
        ffArgs.push(
          '-c:v',
          'libx264',
          '-preset',
          'veryfast',
          '-b:v',
          `${targetKbps}k`,
          '-maxrate',
          `${Math.round(targetKbps * 1.15)}k`,
          '-bufsize',
          `${Math.round(targetKbps * 2)}k`,
          '-pix_fmt',
          'yuv420p',
        );
        if (!muted) {
          ffArgs.push('-c:a', 'aac', '-b:a', '96k');
        }
      } else {
        ffArgs.push('-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-pix_fmt', 'yuv420p');
        if (!muted) {
          ffArgs.push('-c:a', 'aac', '-b:a', '128k');
        }
      }

      ffArgs.push('-movflags', '+faststart', finalPath);
    }

    emit({ stage: 'downloading', percent: 18 });

    try {
      await runCommandWithOutput(
        ffmpegPath,
        ffArgs,
        (line) => {
          const sec = parseFfmpegTimeToSeconds(line);
          if (sec !== null && clipDuration > 0) {
            const ratio = Math.min(1, sec / clipDuration);
            emit({
              stage: ratio > 0.7 ? 'processing' : 'downloading',
              percent: Math.min(96, Math.round(18 + ratio * 78)),
            });
          }
        },
        undefined,
        (child) => {
          jobState.child = child;
        },
      );

      if (jobState.cancelled) throw new Error('CANCELLED');
      if (fs.existsSync(finalPath) && fs.statSync(finalPath).size > 1024) {
        return true;
      }
      return false;
    } catch (err) {
      if (jobState.cancelled) throw new Error('CANCELLED');
      try {
        if (fs.existsSync(finalPath)) fs.unlinkSync(finalPath);
      } catch {
        // ignore
      }
      console.warn('[clipEngine] Direct FFmpeg clip fell back to yt-dlp:', err);
      return false;
    }
  }

  async createClip(
    jobId: string,
    req: ClipRequest,
    defaultOutputDir: string,
    cookieBrowser: CookieBrowser,
    onProgress: (p: ClipProgress) => void,
  ): Promise<ClipRecord> {
    const start = Math.max(0, Number(req.startTime));
    const end = Math.max(start + 0.5, Number(req.endTime));
    const clipDuration = Math.max(0.5, end - start);

    const jobState = {
      child: null as ChildProcess | null,
      cancelled: false,
      tempFiles: [] as string[],
    };
    this.activeJobs.set(jobId, jobState);

    const emit = (p: Omit<ClipProgress, 'jobId'>) => {
      if (!jobState.cancelled) {
        onProgress({ jobId, ...p });
      }
    };

    try {
      emit({ stage: 'preparing', percent: 6 });

      const ffmpegPath = binManager.getFfmpegPath();
      const outDir = req.outputDir || defaultOutputDir;
      const customClean = req.customFileName?.trim();
      const safeBase = customClean
        ? sanitizeFileName(customClean)
        : `${sanitizeFileName(req.title)} [${formatClock(start)}_${formatClock(end)}]${
            req.format !== 'mp3' && req.aspect === 'vertical' ? ' [9x16]' : ''
          }`;
      const finalPath = getUniqueOutputPath(outDir, safeBase, req.format);

      // Prepare optional burned-in subtitles (.srt) from cached track URL (~5 KB fetch)
      let srtPath: string | null = null;
      if (req.format !== 'mp3' && req.subtitleLang) {
        const cached = this.getValidCache(req.videoId);
        if (cached && !cached.formatsReady && cached.hydrationPromise) {
          await cached.hydrationPromise;
        }
        const subTrack = cached?.subtitles.find((s) => s.lang === req.subtitleLang);
        if (subTrack?.url) {
          try {
            srtPath = await prepareClipSubtitlesSrt(subTrack.url, start, end, jobId);
            if (srtPath) jobState.tempFiles.push(srtPath);
          } catch (subErr) {
            console.warn('[clipEngine] Subtitle prep skipped:', subErr);
          }
        }
      }

      // Prepare optional MP3 album cover art (~15 KB thumbnail from any platform)
      let coverPath: string | null = null;
      if (req.format === 'mp3' && req.thumbnail) {
        coverPath = await downloadCoverImage(req.thumbnail, jobId);
        if (coverPath) jobState.tempFiles.push(coverPath);
      }

      // 1) Try ultra-fast direct FFmpeg stream-seek clipping first!
      const fastOk = await this.tryFastDirectClip(
        jobId,
        req,
        start,
        end,
        clipDuration,
        finalPath,
        ffmpegPath,
        srtPath,
        coverPath,
        jobState,
        emit,
      );

      if (!fastOk) {
        // 2) Bulletproof yt-dlp --download-sections fallback
        const ytdlpPath = await binManager.ensureYtDlp();
        const jsArgs = binManager.getJsRuntimeArgs();
        const cookieArgs = getCookieArgs(cookieBrowser);
        if (jobState.cancelled) throw new Error('CANCELLED');

        const sectionSpec = `*${formatYtDlpSectionTime(start)}-${formatYtDlpSectionTime(end)}`;
        const needsPostFfmpeg =
          req.format === 'gif' ||
          (req.format === 'mp4' &&
            (req.aspect === 'vertical' ||
              Boolean(req.mute) ||
              Boolean(req.discordCompress) ||
              Boolean(srtPath))) ||
          (req.format === 'mp3' && Boolean(coverPath));

        const tempRaw = path.join(
          outDir,
          `.cutbeam-tmp-${jobId}.${req.format === 'mp3' ? 'mp3' : 'mp4'}`,
        );
        if (needsPostFfmpeg) {
          jobState.tempFiles.push(tempRaw);
        }

        const ytdlpTarget = needsPostFfmpeg ? tempRaw : finalPath;
        const ytdlpArgs: string[] = [
          '--no-warnings',
          '--no-playlist',
          '--newline',
          '--ffmpeg-location',
          ffmpegPath,
          '--download-sections',
          sectionSpec,
          '--force-keyframes-at-cuts',
          ...jsArgs,
          ...cookieArgs,
        ];

        if (req.format === 'mp3') {
          ytdlpArgs.push(
            '-f',
            'bestaudio/best',
            '-x',
            '--audio-format',
            'mp3',
            '--audio-quality',
            '192K',
            '-o',
            ytdlpTarget,
            req.url,
          );
        } else {
          const heightCap = req.format === 'gif' ? 720 : QUALITY_HEIGHT_MAP[req.quality];
          const formatExpr = heightCap
            ? `bestvideo[height<=${heightCap}][vcodec^=avc1]+bestaudio[acodec^=mp4a]/bestvideo[height<=${heightCap}]+bestaudio/best[height<=${heightCap}]/best`
            : `bestvideo[vcodec^=avc1]+bestaudio[acodec^=mp4a]/bestvideo+bestaudio/best`;

          ytdlpArgs.push('-f', formatExpr, '--merge-output-format', 'mp4');
          if (!needsPostFfmpeg) {
            ytdlpArgs.push(
              '--recode-video',
              'mp4',
              '--postprocessor-args',
              'VideoConvertor:-c:v libx264 -preset veryfast -crf 23 -pix_fmt yuv420p -c:a aac -b:a 128k -movflags +faststart',
            );
          }
          ytdlpArgs.push('-o', ytdlpTarget, req.url);
        }

        emit({ stage: 'downloading', percent: 15 });
        const dlCeiling = needsPostFfmpeg ? 55 : 92;

        const parseLine = (line: string) => {
          const pctMatch = line.match(/\[download\]\s+(\d+(?:\.\d+)?)%/);
          if (pctMatch) {
            const rawPct = Math.min(100, Math.max(0, Number(pctMatch[1])));
            const speedMatch = line.match(/at\s+([^\s]+)\s+/);
            const etaMatch = line.match(/ETA\s+([^\s]+)/);
            emit({
              stage: 'downloading',
              percent: Math.min(dlCeiling, Math.round(15 + (rawPct / 100) * (dlCeiling - 17))),
              speed: speedMatch?.[1],
              eta: etaMatch?.[1],
            });
            return;
          }
          const ffSec = parseFfmpegTimeToSeconds(line);
          if (ffSec !== null && clipDuration > 0) {
            emit({
              stage: 'downloading',
              percent: Math.min(dlCeiling, Math.round(15 + Math.min(1, ffSec / clipDuration) * (dlCeiling - 17))),
            });
          }
        };

        await runCommandWithOutput(ytdlpPath, ytdlpArgs, parseLine, parseLine, (child) => {
          jobState.child = child;
        });

        if (jobState.cancelled) throw new Error('CANCELLED');

        if (needsPostFfmpeg) {
          emit({ stage: 'processing', percent: 62 });
          const ffArgs: string[] = ['-y', '-i', tempRaw];

          if (req.format === 'mp3' && coverPath) {
            ffArgs.push(
              '-i',
              coverPath,
              '-map',
              '0:a:0',
              '-map',
              '1:v:0',
              '-c:a',
              'copy',
              '-c:v',
              'mjpeg',
              '-id3v2_version',
              '3',
              '-metadata',
              `title=${req.customFileName || req.title}`,
              '-metadata',
              `artist=${req.channel || req.platform || 'Cutbeam'}`,
              '-metadata:s:v',
              'title=Album cover',
              '-metadata:s:v',
              'comment=Cover (front)',
              finalPath,
            );
          } else if (req.format === 'gif') {
            const filters: string[] = [];
            if (req.aspect === 'vertical') filters.push(SAFE_VERTICAL_CROP_FILTER);
            const width = req.aspect === 'vertical' ? 420 : 540;
            filters.push('fps=15', `scale=${width}:-1:flags=lanczos`);
            if (srtPath) filters.push(buildFfmpegSubtitleFilter(srtPath, req.aspect === 'vertical'));
            ffArgs.push(
              '-vf',
              `${filters.join(',')},split[s0][s1];[s0]palettegen=stats_mode=diff[p];[s1][p]paletteuse=dither=bayer:bayer_scale=3`,
              '-loop',
              '0',
              finalPath,
            );
          } else {
            const vFilters: string[] = [];
            if (req.aspect === 'vertical') {
              vFilters.push(
                `${SAFE_VERTICAL_CROP_FILTER},scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2,setsar=1`,
              );
            }
            if (srtPath) vFilters.push(buildFfmpegSubtitleFilter(srtPath, req.aspect === 'vertical'));
            if (vFilters.length > 0) ffArgs.push('-vf', vFilters.join(','));

            if (req.discordCompress) {
              const targetKbps = computeDiscordVideoBitrateKbps(clipDuration, Boolean(req.mute));
              ffArgs.push(
                '-c:v',
                'libx264',
                '-preset',
                'veryfast',
                '-b:v',
                `${targetKbps}k`,
                '-maxrate',
                `${Math.round(targetKbps * 1.15)}k`,
                '-bufsize',
                `${Math.round(targetKbps * 2)}k`,
                '-pix_fmt',
                'yuv420p',
              );
            } else {
              ffArgs.push('-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-pix_fmt', 'yuv420p');
            }

            if (req.mute) {
              ffArgs.push('-an');
            } else {
              ffArgs.push('-c:a', 'aac', '-b:a', req.discordCompress ? '96k' : '128k');
            }
            ffArgs.push('-movflags', '+faststart', finalPath);
          }

          await runCommandWithOutput(
            ffmpegPath,
            ffArgs,
            (line) => {
              const sec = parseFfmpegTimeToSeconds(line);
              if (sec !== null && clipDuration > 0) {
                emit({
                  stage: 'processing',
                  percent: Math.min(96, Math.round(62 + Math.min(1, sec / clipDuration) * 34)),
                });
              }
            },
            undefined,
            (child) => {
              jobState.child = child;
            },
          );
        }
      }

      if (jobState.cancelled) throw new Error('CANCELLED');
      if (!fs.existsSync(finalPath)) {
        throw new Error('Clip file was not created.');
      }

      const stat = fs.statSync(finalPath);
      const record: ClipRecord = {
        id: jobId,
        filePath: finalPath,
        fileName: path.basename(finalPath),
        sizeBytes: stat.size,
        duration: Number(clipDuration.toFixed(1)),
        format: req.format,
        title: req.customFileName?.trim() || req.title,
        videoId: req.videoId,
        thumbnail: req.thumbnail || '',
        startTime: start,
        endTime: end,
        createdAt: Date.now(),
      };

      emit({ stage: 'done', percent: 100 });
      return record;
    } catch (err) {
      if (jobState.cancelled || (err instanceof Error && err.message === 'CANCELLED')) {
        onProgress({ jobId, stage: 'cancelled', percent: 0 });
        throw new Error('CANCELLED');
      }
      const message = err instanceof Error ? err.message : String(err);
      onProgress({ jobId, stage: 'error', percent: 0, message });
      throw err;
    } finally {
      for (const f of jobState.tempFiles) {
        try {
          if (fs.existsSync(f)) fs.unlinkSync(f);
        } catch {
          // ignore
        }
      }
      this.activeJobs.delete(jobId);
    }
  }

  /**
   * Full Video Download (stream copy, concurrent fragments, optional MP3 cover embedding).
   */
  async downloadFullVideo(
    jobId: string,
    req: FullVideoRequest,
    cookieBrowser: CookieBrowser,
    onProgress: (p: ClipProgress) => void,
  ): Promise<ClipRecord> {
    const jobState = {
      child: null as ChildProcess | null,
      cancelled: false,
      tempFiles: [] as string[],
    };
    this.activeJobs.set(jobId, jobState);

    const emit = (p: Omit<ClipProgress, 'jobId'>) => {
      if (!jobState.cancelled) {
        onProgress({ jobId, ...p });
      }
    };

    try {
      emit({ stage: 'preparing', percent: 4 });
      const ytdlpPath = await binManager.ensureYtDlp();
      const ffmpegPath = binManager.getFfmpegPath();
      const jsArgs = binManager.getJsRuntimeArgs();
      const cookieArgs = getCookieArgs(cookieBrowser);

      if (jobState.cancelled) throw new Error('CANCELLED');

      const customClean = req.customFileName?.trim();
      const safeTitle = sanitizeFileName(customClean || req.title);
      const qualTag =
        customClean || req.format === 'mp3' || req.quality === 'best' ? '' : ` [${req.quality}p]`;
      const finalPath = getUniqueOutputPath(req.outputDir, `${safeTitle}${qualTag}`, req.format);

      const buildDownloadArgs = (withCookies: boolean): string[] => {
        const args: string[] = [
          '--no-warnings',
          '--no-playlist',
          '--newline',
          '--concurrent-fragments',
          '4',
          '--ffmpeg-location',
          ffmpegPath,
          ...jsArgs,
          ...(withCookies ? cookieArgs : []),
        ];

        if (req.format === 'mp3') {
          args.push(
            '-f',
            'bestaudio/best',
            '-x',
            '--audio-format',
            'mp3',
            '--audio-quality',
            '192K',
            '-o',
            coverPath ? tempMp3 : finalPath,
            req.url,
          );
        } else {
          const heightCap = QUALITY_HEIGHT_MAP[req.quality];
          const formatExpr = heightCap
            ? `bestvideo[height<=${heightCap}][vcodec^=avc1]+bestaudio[acodec^=mp4a]/bestvideo[height<=${heightCap}]+bestaudio/best[height<=${heightCap}]/best`
            : `bestvideo[vcodec^=avc1]+bestaudio[acodec^=mp4a]/bestvideo+bestaudio/best`;

          args.push(
            '-f',
            formatExpr,
            '--merge-output-format',
            'mp4',
            '--remux-video',
            'mp4',
            '-o',
            finalPath,
            req.url,
          );
        }
        return args;
      };

      let coverPath: string | null = null;
      const tempMp3 = path.join(req.outputDir, `.cutbeam-full-${jobId}.mp3`);
      if (req.format === 'mp3') {
        coverPath = await downloadCoverImage(req.thumbnail, jobId);
        if (coverPath) {
          jobState.tempFiles.push(coverPath, tempMp3);
        }
      }

      emit({ stage: 'downloading', percent: 6 });

      let streamIndex = 0;
      let lastRawPct = 0;

      const parseLine = (line: string) => {
        const pctMatch = line.match(/\[download\]\s+(\d+(?:\.\d+)?)%/);
        if (pctMatch) {
          const rawPct = Math.min(100, Math.max(0, Number(pctMatch[1])));
          if (rawPct < lastRawPct - 30) {
            streamIndex = 1;
          }
          lastRawPct = rawPct;
          const speedMatch = line.match(/at\s+([^\s]+)\s+/);
          const etaMatch = line.match(/ETA\s+([^\s]+)/);

          const weighted =
            req.format === 'mp3'
              ? Math.round(6 + rawPct * 0.84)
              : streamIndex === 0
                ? Math.round(6 + rawPct * 0.76)
                : Math.round(82 + rawPct * 0.13);

          emit({
            stage: 'downloading',
            percent: Math.min(95, weighted),
            speed: speedMatch?.[1],
            eta: etaMatch?.[1],
          });
          return;
        }

        if (line.includes('[Merger]') || line.includes('[ExtractAudio]')) {
          emit({ stage: 'processing', percent: 95 });
        }
      };

      try {
        await runCommandWithOutput(
          ytdlpPath,
          buildDownloadArgs(cookieArgs.length > 0),
          parseLine,
          parseLine,
          (child) => {
            jobState.child = child;
          },
        );
      } catch (err) {
        if (jobState.cancelled) throw new Error('CANCELLED');
        // Gracefully retry without browser cookies if browser DB is locked
        if (cookieArgs.length > 0) {
          await runCommandWithOutput(
            ytdlpPath,
            buildDownloadArgs(false),
            parseLine,
            parseLine,
            (child) => {
              jobState.child = child;
            },
          );
        } else {
          throw err;
        }
      }

      if (jobState.cancelled) throw new Error('CANCELLED');

      if (req.format === 'mp3' && coverPath && fs.existsSync(tempMp3)) {
        emit({ stage: 'processing', percent: 96 });
        await runCommandWithOutput(
          ffmpegPath,
          [
            '-y',
            '-i',
            tempMp3,
            '-i',
            coverPath,
            '-map',
            '0:a:0',
            '-map',
            '1:v:0',
            '-c:a',
            'copy',
            '-c:v',
            'mjpeg',
            '-id3v2_version',
            '3',
            '-metadata',
            `title=${customClean || req.title}`,
            '-metadata',
            `artist=${req.channel || req.platform || 'Cutbeam'}`,
            '-metadata:s:v',
            'title=Album cover',
            '-metadata:s:v',
            'comment=Cover (front)',
            finalPath,
          ],
          undefined,
          undefined,
          (child) => {
            jobState.child = child;
          },
        );
      }

      if (!fs.existsSync(finalPath)) {
        throw new Error('Video file was not created.');
      }

      const stat = fs.statSync(finalPath);
      const record: ClipRecord = {
        id: jobId,
        filePath: finalPath,
        fileName: path.basename(finalPath),
        sizeBytes: stat.size,
        duration: req.duration,
        format: req.format,
        title: customClean || req.title,
        videoId: req.videoId,
        thumbnail: req.thumbnail || '',
        startTime: 0,
        endTime: req.duration,
        createdAt: Date.now(),
        isFullVideo: true,
      };

      emit({ stage: 'done', percent: 100 });
      return record;
    } catch (err) {
      if (jobState.cancelled || (err instanceof Error && err.message === 'CANCELLED')) {
        onProgress({ jobId, stage: 'cancelled', percent: 0 });
        throw new Error('CANCELLED');
      }
      const message = err instanceof Error ? err.message : String(err);
      onProgress({ jobId, stage: 'error', percent: 0, message });
      throw err;
    } finally {
      for (const f of jobState.tempFiles) {
        try {
          if (fs.existsSync(f)) fs.unlinkSync(f);
        } catch {
          // ignore
        }
      }
      this.activeJobs.delete(jobId);
    }
  }
}

export const clipEngine = new ClipEngine();
