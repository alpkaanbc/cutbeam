import crypto from 'node:crypto';
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type {
  ClipProgress,
  ClipQuality,
  ClipRecord,
  ClipRequest,
  FullVideoRequest,
  VideoChapter,
  VideoFormatsUpdate,
  VideoInfo,
} from '../types';
import { binManager } from './binManager';
import { streamProxy } from './streamProxy';

interface RawYtDlpFormat {
  format_id?: string;
  ext?: string;
  vcodec?: string;
  acodec?: string;
  height?: number;
  width?: number;
  fps?: number;
  abr?: number;
  tbr?: number;
  filesize?: number;
  filesize_approx?: number;
  url?: string;
  protocol?: string;
  http_headers?: Record<string, string>;
}

interface RawYtDlpInfo {
  id?: string;
  webpage_url?: string;
  title?: string;
  uploader?: string;
  channel?: string;
  duration?: number;
  thumbnail?: string;
  thumbnails?: Array<{ url?: string; width?: number; height?: number }>;
  formats?: RawYtDlpFormat[];
  chapters?: Array<{ title?: string; start_time?: number; end_time?: number }>;
}

interface CachedVideoStreams {
  videoId: string;
  fetchedAt: number;
  info: VideoInfo;
  formats: RawYtDlpFormat[];
  formatsReady: boolean;
  hydrationPromise: Promise<void> | null;
}

const STREAM_CACHE_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours (YouTube URLs live ~6h)
const QUALITY_HEIGHT_MAP: Record<ClipQuality, number | null> = {
  best: null,
  '1080': 1080,
  '720': 720,
  '480': 480,
  '360': 360,
  '240': 240,
  '144': 144,
};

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
      .slice(0, 80) || 'youtube-video'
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
        const cleanErr =
          stderr
            .split(/\r?\n/)
            .filter((l) => l.includes('ERROR:'))
            .pop() ||
          stderr.trim().slice(-300) ||
          `Process exited with code ${code ?? signal}`;
        reject(new Error(cleanErr));
      }
    });
  });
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

function pickBestProgressive(formats: RawYtDlpFormat[]): RawYtDlpFormat | null {
  const candidates = formats
    .filter(
      (f) =>
        f.url &&
        f.height &&
        f.height > 0 &&
        f.vcodec &&
        f.vcodec !== 'none' &&
        f.acodec &&
        f.acodec !== 'none' &&
        (f.protocol === 'https' || f.protocol === 'http'),
    )
    .sort((a, b) => {
      const aMp4 = a.ext === 'mp4' ? 1 : 0;
      const bMp4 = b.ext === 'mp4' ? 1 : 0;
      if (aMp4 !== bMp4) return bMp4 - aMp4;
      return (b.height || 0) - (a.height || 0);
    });
  return candidates[0] || null;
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
            f.vcodec &&
            f.vcodec !== 'none' &&
            typeof f.height === 'number' &&
            f.height >= 144,
        )
        .map((f) => f.height as number),
    ),
  ).sort((a, b) => b - a);

  // Estimate best mp4a audio stream size (matching actual download format preference)
  const bestAudio = formats
    .filter((f) => f.vcodec === 'none' && f.acodec && f.acodec !== 'none')
    .sort((a, b) => {
      const aM4a = a.acodec?.startsWith('mp4a') ? 1 : 0;
      const bM4a = b.acodec?.startsWith('mp4a') ? 1 : 0;
      if (aM4a !== bM4a) return bM4a - aM4a;
      // Prefer standard stereo (~128-160kbps) over huge 5.1 tracks when estimating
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
    (bestAudio?.abr && duration > 0 ? Math.round(((bestAudio.abr * 1000) / 8) * duration) : Math.round(16_000 * duration));

  const qualitySizes: Record<number, number> = {};
  for (const h of heights) {
    const vCandidates = formats
      .filter((f) => f.vcodec && f.vcodec !== 'none' && f.height === h)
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
      const hasAudio = bestV.acodec && bestV.acodec !== 'none';
      qualitySizes[h] = hasAudio ? vBytes : vBytes + audioBytes;
    }
  }

  return { availableQualities: heights, qualitySizes };
}

function buildVideoInfo(raw: RawYtDlpInfo, fallbackUrl: string, previewUrl: string | null, formatsReady: boolean): VideoInfo {
  const formats = raw.formats || [];
  const duration = Math.max(1, Math.round(raw.duration || 0));
  const { availableQualities, qualitySizes } = extractHeightsAndSizes(formats, duration);

  const chapters: VideoChapter[] = (raw.chapters || [])
    .filter((c) => typeof c.start_time === 'number' && typeof c.end_time === 'number')
    .map((c) => ({
      title: c.title || '',
      startTime: c.start_time!,
      endTime: c.end_time!,
    }));

  const bestThumb =
    raw.thumbnail ||
    (raw.thumbnails || [])
      .filter((t) => t.url)
      .sort((a, b) => (b.width || 0) - (a.width || 0))[0]?.url ||
    (raw.id ? `https://i.ytimg.com/vi/${raw.id}/hqdefault.jpg` : '');

  return {
    id: raw.id || crypto.randomBytes(6).toString('hex'),
    url: raw.webpage_url || fallbackUrl,
    title: raw.title || 'YouTube Video',
    channel: raw.channel || raw.uploader || 'YouTube',
    duration,
    thumbnail: bestThumb,
    previewUrl,
    availableQualities,
    qualitySizes,
    chapters,
    formatsReady,
  };
}

function selectDirectStreams(
  formats: RawYtDlpFormat[],
  quality: ClipQuality,
): { video: RawYtDlpFormat | null; audio: RawYtDlpFormat | null } {
  const cap = QUALITY_HEIGHT_MAP[quality];

  const httpFormats = formats.filter(
    (f) => f.url && (f.protocol === 'https' || f.protocol === 'http'),
  );

  // Pick best video stream matching quality cap:
  // 1) Highest resolution within cap
  // 2) Prefer DASH video-only streams (acodec === 'none') which have sidx seeking & no progressive throttle (4x faster!)
  // 3) Prefer H.264 (avc1) for fastest FFmpeg decoding
  const videoCandidates = httpFormats
    .filter(
      (f) =>
        f.vcodec &&
        f.vcodec !== 'none' &&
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

  // If no stream <= cap (e.g., video's minimum height > cap), pick lowest available video stream
  const chosenVideo =
    videoCandidates[0] ||
    httpFormats
      .filter((f) => f.vcodec && f.vcodec !== 'none' && typeof f.height === 'number')
      .sort((a, b) => (a.height || 9999) - (b.height || 9999))[0] ||
    null;

  // Pick best audio stream (preferring m4a / mp4a AAC)
  const audioCandidates = httpFormats
    .filter((f) => f.vcodec === 'none' && f.acodec && f.acodec !== 'none')
    .sort((a, b) => {
      const aM4a = a.acodec?.startsWith('mp4a') ? 1 : 0;
      const bM4a = b.acodec?.startsWith('mp4a') ? 1 : 0;
      if (aM4a !== bM4a) return bM4a - aM4a;
      return (b.abr || 0) - (a.abr || 0);
    });

  const chosenAudio = audioCandidates[0] || (chosenVideo?.acodec !== 'none' ? chosenVideo : null);

  return { video: chosenVideo, audio: chosenAudio };
}

class ClipEngine {
  private activeJobs = new Map<
    string,
    { child: ChildProcess | null; cancelled: boolean; tempFiles: string[] }
  >();
  private streamCache = new Map<string, CachedVideoStreams>();

  private putCache(entry: CachedVideoStreams): void {
    if (this.streamCache.size >= 10) {
      const oldest = this.streamCache.keys().next().value;
      if (oldest) this.streamCache.delete(oldest);
    }
    this.streamCache.set(entry.videoId, entry);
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

  private async runYtDlpJson(ytdlpPath: string, url: string, extraArgs: string[]): Promise<RawYtDlpInfo> {
    const jsArgs = binManager.getJsRuntimeArgs();
    const args = [
      '--dump-single-json',
      '--no-warnings',
      '--no-playlist',
      '--skip-download',
      ...jsArgs,
      ...extraArgs,
      url,
    ];
    const { stdout } = await runCommandWithOutput(ytdlpPath, args);
    const jsonLine = stdout.split(/\r?\n/).find((line) => line.trim().startsWith('{'));
    if (!jsonLine) {
      throw new Error('Could not parse video metadata from YouTube.');
    }
    return JSON.parse(jsonLine) as RawYtDlpInfo;
  }

  /**
   * Two-phase parallel ultra-fast video load:
   * Launches Phase 1 (android_vr, ~3.5s) and Phase 2 (default,-tv with JS solver, ~7s) IN PARALLEL!
   * - Studio opens immediately (~3.5s) with title, duration, thumbnail & timeline.
   * - ~3.5s later, Phase 2 delivers the playable 200 OK preview stream + all resolutions (2160p..144p) + direct DASH URLs.
   */
  async fetchVideoInfo(
    url: string,
    onFormatsReady?: (update: VideoFormatsUpdate) => void,
  ): Promise<VideoInfo> {
    const maybeId = extractVideoIdFromUrl(url);
    if (maybeId) {
      const cached = this.getValidCache(maybeId);
      if (cached) {
        return cached.info;
      }
    }

    const ytdlpPath = await binManager.ensureYtDlp();
    await streamProxy.start();

    // Launch BOTH fast metadata and full playable stream extraction concurrently at t=0
    const fullPromise = this.runYtDlpJson(ytdlpPath, url, [
      '--extractor-args',
      'youtube:player_client=default,-tv;skip=translated_subs,hls',
    ]);

    const fastPromise = this.runYtDlpJson(ytdlpPath, url, [
      '--extractor-args',
      'youtube:player_client=android_vr;skip=translated_subs',
    ]).catch(() => null);

    // Wait for fast metadata (or full if fast fails)
    const fastRaw = await fastPromise;

    if (fastRaw && fastRaw.id) {
      // Do NOT use android_vr stream URLs for <video> preview (they return 403 without n-sig);
      // fullPromise (already running in parallel!) delivers the valid 200 OK stream seconds later.
      const fastInfo = buildVideoInfo(fastRaw, url, null, false);
      const cacheEntry: CachedVideoStreams = {
        videoId: fastInfo.id,
        fetchedAt: Date.now(),
        info: fastInfo,
        formats: fastRaw.formats || [],
        formatsReady: false,
        hydrationPromise: null,
      };

      cacheEntry.hydrationPromise = fullPromise
        .then((fullRaw) => {
          const fullFormats = fullRaw.formats || [];
          const { availableQualities, qualitySizes } = extractHeightsAndSizes(
            fullFormats,
            fastInfo.duration,
          );

          const fullProg = pickBestProgressive(fullFormats);
          const upgradedPreview = fullProg?.url
            ? streamProxy.register(
                fullProg.url,
                fullProg.http_headers || {},
                fullProg.ext === 'webm' ? 'video/webm' : 'video/mp4',
              )
            : null;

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
          cacheEntry.fetchedAt = Date.now();
          cacheEntry.formatsReady = true;
          cacheEntry.info = {
            ...cacheEntry.info,
            previewUrl: upgradedPreview,
            availableQualities,
            qualitySizes,
            chapters,
            formatsReady: true,
          };

          onFormatsReady?.({
            videoId: cacheEntry.videoId,
            availableQualities,
            qualitySizes,
            previewUrl: upgradedPreview,
            chapters,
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
            previewUrl: null,
            formatsReady: true,
          });
        });

      this.putCache(cacheEntry);
      return fastInfo;
    }

    // Fallback: await the already-started fullPromise directly
    const fullRaw = await fullPromise;
    const prog = pickBestProgressive(fullRaw.formats || []);
    const previewUrl = prog?.url
      ? streamProxy.register(
          prog.url,
          prog.http_headers || {},
          prog.ext === 'webm' ? 'video/webm' : 'video/mp4',
        )
      : null;

    const info = buildVideoInfo(fullRaw, url, previewUrl, true);
    this.putCache({
      videoId: info.id,
      fetchedAt: Date.now(),
      info,
      formats: fullRaw.formats || [],
      formatsReady: true,
      hydrationPromise: null,
    });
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

  /**
   * Fast direct-FFmpeg section clipper using cached YouTube stream URLs.
   * Skips spawning yt-dlp completely -> cuts clips in ~3–7s instead of ~25s!
   */
  private async tryFastDirectClip(
    req: ClipRequest,
    start: number,
    clipDuration: number,
    finalPath: string,
    ffmpegPath: string,
    jobState: { child: ChildProcess | null; cancelled: boolean; tempFiles: string[] },
    emit: (p: Omit<ClipProgress, 'jobId'>) => void,
  ): Promise<boolean> {
    const cached = this.getValidCache(req.videoId);
    if (!cached) return false;

    // Wait for background hydration if still finishing (already mostly done)
    if (!cached.formatsReady && cached.hydrationPromise) {
      emit({ stage: 'preparing', percent: 12 });
      await cached.hydrationPromise;
      if (jobState.cancelled) throw new Error('CANCELLED');
    }

    const { video, audio } = selectDirectStreams(cached.formats, req.quality);
    if (req.format === 'mp3' && !audio?.url) return false;
    if (req.format === 'gif' && !video?.url) return false;
    if (req.format === 'mp4' && (!video?.url || !audio?.url)) return false;

    const defaultUA =
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
    const videoUA = video?.http_headers?.['User-Agent'] || defaultUA;
    const audioUA = audio?.http_headers?.['User-Agent'] || defaultUA;

    const makeInputArgs = (ua: string, streamUrl: string) => [
      '-user_agent',
      ua,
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
      ffArgs.push(
        ...makeInputArgs(audioUA, audio!.url!),
        '-vn',
        '-c:a',
        'libmp3lame',
        '-b:a',
        '192k',
        finalPath,
      );
    } else if (req.format === 'gif') {
      const cropFilter =
        req.aspect === 'vertical' ? 'crop=ih*9/16:ih:(iw-ih*9/16)/2:0,' : '';
      const width = req.aspect === 'vertical' ? 420 : 540;
      ffArgs.push(
        ...makeInputArgs(videoUA, video!.url!),
        '-an',
        '-vf',
        `${cropFilter}fps=15,scale=${width}:-1:flags=lanczos,split[s0][s1];[s0]palettegen=stats_mode=diff[p];[s1][p]paletteuse=dither=bayer:bayer_scale=3`,
        '-loop',
        '0',
        finalPath,
      );
    } else {
      const sameStream = video!.url === audio!.url;
      if (sameStream) {
        ffArgs.push(...makeInputArgs(videoUA, video!.url!));
      } else {
        ffArgs.push(
          ...makeInputArgs(videoUA, video!.url!),
          ...makeInputArgs(audioUA, audio!.url!),
          '-map',
          '0:v:0',
          '-map',
          '1:a:0',
        );
      }

      if (req.aspect === 'vertical') {
        const targetH = Math.min(1920, Math.max(480, (video!.height || 720) >= 720 ? 1920 : 1280));
        const targetW = Math.round((targetH * 9) / 16 / 2) * 2;
        ffArgs.push(
          '-vf',
          `crop=ih*9/16:ih:(iw-ih*9/16)/2:0,scale=${targetW}:${targetH}:force_original_aspect_ratio=decrease,pad=${targetW}:${targetH}:(ow-iw)/2:(oh-ih)/2,setsar=1`,
        );
      }

      ffArgs.push(
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '23',
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-b:a',
        '128k',
        '-movflags',
        '+faststart',
        finalPath,
      );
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
      // Clean partial output before falling back to yt-dlp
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
      const safeTitle = sanitizeFileName(req.title);
      const timeTag = `${formatClock(start)}_${formatClock(end)}`;
      const aspectSuffix = req.format !== 'mp3' && req.aspect === 'vertical' ? ' [9x16]' : '';
      const baseName = `${safeTitle} [${timeTag}]${aspectSuffix}`;
      const finalPath = getUniqueOutputPath(outDir, baseName, req.format);

      // 1) Try ultra-fast direct FFmpeg stream-seek clipping first!
      const fastOk = await this.tryFastDirectClip(
        req,
        start,
        clipDuration,
        finalPath,
        ffmpegPath,
        jobState,
        emit,
      );

      if (!fastOk) {
        // 2) Bulletproof yt-dlp --download-sections fallback
        const ytdlpPath = await binManager.ensureYtDlp();
        const jsArgs = binManager.getJsRuntimeArgs();
        if (jobState.cancelled) throw new Error('CANCELLED');

        const sectionSpec = `*${formatYtDlpSectionTime(start)}-${formatYtDlpSectionTime(end)}`;
        const needsPostFfmpeg =
          req.format === 'gif' || (req.format === 'mp4' && req.aspect === 'vertical');
        const tempRawMp4 = path.join(outDir, `.cutbeam-tmp-${jobId}.mp4`);
        if (needsPostFfmpeg) {
          jobState.tempFiles.push(tempRawMp4);
        }

        const ytdlpTarget = needsPostFfmpeg ? tempRawMp4 : finalPath;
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
            finalPath,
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
            const mapped = Math.round(15 + (rawPct / 100) * (dlCeiling - 17));
            emit({
              stage: 'downloading',
              percent: Math.min(dlCeiling, mapped),
              speed: speedMatch?.[1],
              eta: etaMatch?.[1],
            });
            return;
          }
          const ffSec = parseFfmpegTimeToSeconds(line);
          if (ffSec !== null && clipDuration > 0) {
            const ratio = Math.min(1, ffSec / clipDuration);
            emit({
              stage: 'downloading',
              percent: Math.min(dlCeiling, Math.round(15 + ratio * (dlCeiling - 17))),
            });
          }
        };

        await runCommandWithOutput(ytdlpPath, ytdlpArgs, parseLine, parseLine, (child) => {
          jobState.child = child;
        });

        if (jobState.cancelled) throw new Error('CANCELLED');

        if (needsPostFfmpeg) {
          emit({ stage: 'processing', percent: 62 });
          const ffArgs: string[] = ['-y', '-i', tempRawMp4];
          if (req.format === 'gif') {
            const cropFilter =
              req.aspect === 'vertical' ? 'crop=ih*9/16:ih:(iw-ih*9/16)/2:0,' : '';
            const width = req.aspect === 'vertical' ? 420 : 540;
            ffArgs.push(
              '-vf',
              `${cropFilter}fps=15,scale=${width}:-1:flags=lanczos,split[s0][s1];[s0]palettegen=stats_mode=diff[p];[s1][p]paletteuse=dither=bayer:bayer_scale=3`,
              '-loop',
              '0',
              finalPath,
            );
          } else {
            ffArgs.push(
              '-vf',
              'crop=ih*9/16:ih:(iw-ih*9/16)/2:0,scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2,setsar=1',
              '-c:v',
              'libx264',
              '-preset',
              'veryfast',
              '-crf',
              '23',
              '-pix_fmt',
              'yuv420p',
              '-c:a',
              'aac',
              '-b:a',
              '128k',
              '-movflags',
              '+faststart',
              finalPath,
            );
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
        title: req.title,
        videoId: req.videoId,
        thumbnail: req.thumbnail,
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
   * Full Video Download (no re-encoding, concurrent fragments, fast stream-copy mux).
   * Supports all qualities (Max, 1080p, 720p, 480p, 360p, 240p, 144p) and MP3 audio.
   */
  async downloadFullVideo(
    jobId: string,
    req: FullVideoRequest,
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

      if (jobState.cancelled) throw new Error('CANCELLED');

      const safeTitle = sanitizeFileName(req.title);
      const qualTag =
        req.format === 'mp3'
          ? ''
          : req.quality === 'best'
            ? ''
            : ` [${req.quality}p]`;
      const finalPath = getUniqueOutputPath(req.outputDir, `${safeTitle}${qualTag}`, req.format);

      const ytdlpArgs: string[] = [
        '--no-warnings',
        '--no-playlist',
        '--newline',
        '--concurrent-fragments',
        '4',
        '--ffmpeg-location',
        ffmpegPath,
        ...jsArgs,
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
          finalPath,
          req.url,
        );
      } else {
        const heightCap = QUALITY_HEIGHT_MAP[req.quality];
        const formatExpr = heightCap
          ? `bestvideo[height<=${heightCap}][vcodec^=avc1]+bestaudio[acodec^=mp4a]/bestvideo[height<=${heightCap}]+bestaudio/best[height<=${heightCap}]/best`
          : `bestvideo[vcodec^=avc1]+bestaudio[acodec^=mp4a]/bestvideo+bestaudio/best`;

        ytdlpArgs.push(
          '-f',
          formatExpr,
          '--merge-output-format',
          'mp4',
          '-o',
          finalPath,
          req.url,
        );
      }

      emit({ stage: 'downloading', percent: 6 });

      // Track 2 streams (video + audio) smoothly so progress doesn't jump backwards jarringly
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

          // Weight video stream ~80%, audio stream ~15%, merge ~5%
          const weighted =
            req.format === 'mp3'
              ? Math.round(6 + rawPct * 0.86)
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
          emit({ stage: 'processing', percent: 96 });
        }
      };

      await runCommandWithOutput(ytdlpPath, ytdlpArgs, parseLine, parseLine, (child) => {
        jobState.child = child;
      });

      if (jobState.cancelled) throw new Error('CANCELLED');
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
        title: req.title,
        videoId: req.videoId,
        thumbnail: req.thumbnail,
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
      this.activeJobs.delete(jobId);
    }
  }
}

export const clipEngine = new ClipEngine();
