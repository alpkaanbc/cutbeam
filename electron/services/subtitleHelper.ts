import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

interface SubtitleCue {
  start: number;
  end: number;
  text: string;
}

function parseVttTimestamp(raw: string): number {
  const clean = raw.trim().replace(',', '.');
  const parts = clean.split(':');
  if (parts.length === 3) {
    return Number(parts[0]) * 3600 + Number(parts[1]) * 60 + Number(parts[2]);
  }
  if (parts.length === 2) {
    return Number(parts[0]) * 60 + Number(parts[1]);
  }
  return Number(parts[0]) || 0;
}

function formatSrtTimestamp(sec: number): string {
  const safe = Math.max(0, sec);
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = Math.floor(safe % 60);
  const ms = Math.round((safe - Math.floor(safe)) * 1000);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(Math.min(999, ms)).padStart(3, '0')}`;
}

function cleanVttLine(line: string): string {
  return line
    .replace(/<\d{2}:\d{2}:\d{2}\.\d{3}>/g, '')
    .replace(/<\/?c(?:\.[^>]*)?>/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .trim();
}

function parseWebVtt(vttContent: string): SubtitleCue[] {
  const blocks = vttContent.replace(/\r\n/g, '\n').split(/\n\n+/);
  const cues: SubtitleCue[] = [];

  for (const block of blocks) {
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
    const timeIdx = lines.findIndex((l) => l.includes('-->'));
    if (timeIdx === -1) continue;

    const timeLine = lines[timeIdx];
    const [rawStart, rawEndPart] = timeLine.split('-->');
    if (!rawStart || !rawEndPart) continue;

    const rawEnd = rawEndPart.trim().split(/\s+/)[0];
    const start = parseVttTimestamp(rawStart);
    const end = parseVttTimestamp(rawEnd);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;

    const textLines = lines
      .slice(timeIdx + 1)
      .map(cleanVttLine)
      .filter(Boolean);

    if (textLines.length === 0) continue;

    // Deduplicate identical consecutive lines inside a YouTube ASR cue
    const deduped: string[] = [];
    for (const tl of textLines) {
      if (deduped[deduped.length - 1] !== tl) {
        deduped.push(tl);
      }
    }

    const text = deduped.join('\n').trim();
    if (!text) continue;

    // Skip ultra-short 10ms YouTube duplicate flush frames
    if (end - start < 0.08 && cues.length > 0 && cues[cues.length - 1].text === text) {
      continue;
    }

    // Merge identical consecutive cues
    const prev = cues[cues.length - 1];
    if (prev && prev.text === text && start - prev.end < 0.25) {
      prev.end = end;
      continue;
    }

    cues.push({ start, end, text });
  }

  return cues;
}

/**
 * Fetches a YouTube VTT subtitle URL, trims & shifts cues into [0, clipDuration],
 * and writes a temporary UTF-8 .srt file ready for FFmpeg burn-in.
 * Returns the temp .srt file path, or null if no cues overlap the selected range.
 */
export async function prepareClipSubtitlesSrt(
  vttUrl: string,
  startTime: number,
  endTime: number,
  jobId: string,
): Promise<string | null> {
  const res = await fetch(vttUrl, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    },
    signal: AbortSignal.timeout(15000),
  });

  if (!res.ok) return null;
  const vtt = await res.text();
  const allCues = parseWebVtt(vtt);
  const clipDuration = Math.max(0.5, endTime - startTime);

  const shifted: SubtitleCue[] = [];
  for (const cue of allCues) {
    if (cue.end <= startTime || cue.start >= endTime) continue;
    const relStart = Math.max(0, cue.start - startTime);
    const relEnd = Math.min(clipDuration, cue.end - startTime);
    if (relEnd - relStart < 0.05) continue;
    shifted.push({ start: relStart, end: relEnd, text: cue.text });
  }

  if (shifted.length === 0) return null;

  const srtBody = shifted
    .map(
      (c, i) =>
        `${i + 1}\n${formatSrtTimestamp(c.start)} --> ${formatSrtTimestamp(c.end)}\n${c.text}`,
    )
    .join('\n\n');

  const outPath = path.join(os.tmpdir(), `cutbeam-sub-${jobId}.srt`);
  fs.writeFileSync(outPath, srtBody, 'utf-8');
  return outPath;
}

/**
 * Formats an FFmpeg libass subtitles filter string with proper Windows drive-letter escaping.
 */
export function buildFfmpegSubtitleFilter(srtPath: string, vertical = false): string {
  const escaped = srtPath
    .replace(/\\/g, '/')
    .replace(/:/g, '\\:')
    .replace(/'/g, "\\'");

  const fontSize = vertical ? 17 : 20;
  const marginV = vertical ? 46 : 22;
  const style = `FontName=Arial,FontSize=${fontSize},Bold=1,PrimaryColour=&H00FFFFFF,OutlineColour=&H00000000,BackColour=&H64000000,BorderStyle=1,Outline=2,Shadow=1,MarginV=${marginV},Alignment=2`;
  return `subtitles='${escaped}':charenc=UTF-8:force_style='${style}'`;
}
