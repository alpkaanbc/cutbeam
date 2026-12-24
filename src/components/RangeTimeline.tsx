import React, { useEffect, useRef, useState } from 'react';
import { Crosshair, Minus, Pause, Play, Plus, Repeat } from 'lucide-react';
import type { VideoChapter, VideoStoryboard } from '../../electron/types';
import type { Translations } from '../i18n/translations';
import {
  formatDurationShort,
  formatTime,
  isCompleteTimeDraft,
  parseTimeInput,
} from '../utils/time';

interface RangeTimelineProps {
  t: Translations;
  duration: number;
  currentTime: number;
  startTime: number;
  endTime: number;
  isPlaying: boolean;
  loopSelection: boolean;
  isLiveSeekable?: boolean;
  chapters: VideoChapter[];
  storyboard: VideoStoryboard | null;
  onChangeRange: (start: number, end: number) => void;
  onCommitRange: (start: number, end: number) => void;
  onSeek: (time: number) => void;
  onPreviewClip: () => void;
  onToggleLoop: () => void;
}

type DragMode = 'start' | 'end' | 'move' | 'seek' | null;

const PREVIEW_W = 152;
const PREVIEW_H = 86;

function computeStoryboardSprite(
  storyboard: VideoStoryboard | null,
  timeSeconds: number,
): { url: string; bgSize: string; bgPos: string } | null {
  if (!storyboard || storyboard.fragments.length === 0) return null;
  const { rows, cols, fragments } = storyboard;
  if (rows <= 0 || cols <= 0) return null;

  let elapsed = 0;
  let chosen = fragments[fragments.length - 1];
  let fragStart = 0;

  for (const frag of fragments) {
    if (timeSeconds < elapsed + frag.duration) {
      chosen = frag;
      fragStart = elapsed;
      break;
    }
    elapsed += frag.duration;
    fragStart = elapsed - frag.duration;
  }

  const localRatio = Math.min(0.999, Math.max(0, (timeSeconds - fragStart) / chosen.duration));
  const totalFrames = rows * cols;
  const frameIdx = Math.min(totalFrames - 1, Math.floor(localRatio * totalFrames));
  const col = frameIdx % cols;
  const row = Math.floor(frameIdx / cols);

  return {
    url: chosen.url,
    bgSize: `${cols * PREVIEW_W}px ${rows * PREVIEW_H}px`,
    bgPos: `-${col * PREVIEW_W}px -${row * PREVIEW_H}px`,
  };
}

export const RangeTimeline: React.FC<RangeTimelineProps> = ({
  t,
  duration,
  currentTime,
  startTime,
  endTime,
  isPlaying,
  loopSelection,
  isLiveSeekable = true,
  chapters,
  storyboard,
  onChangeRange,
  onCommitRange,
  onSeek,
  onPreviewClip,
  onToggleLoop,
}) => {
  const trackRef = useRef<HTMLDivElement>(null);
  const [dragMode, setDragMode] = useState<DragMode>(null);
  const [scrubTime, setScrubTime] = useState<number | null>(null);
  const [hoverTime, setHoverTime] = useState<number | null>(null);
  const [hoverX, setHoverX] = useState<number>(0);
  const [trackWidth, setTrackWidth] = useState<number>(600);

  const dragOriginRef = useRef<{
    clientX: number;
    initStart: number;
    initEnd: number;
  }>({ clientX: 0, initStart: 0, initEnd: 0 });
  const latestRangeRef = useRef<{ start: number; end: number }>({
    start: startTime,
    end: endTime,
  });
  const seekGrabOffsetRef = useRef<number>(0);
  const latestScrubRef = useRef<number | null>(null);
  const seekMovedRef = useRef<boolean>(false);
  const seekJumpedRef = useRef<boolean>(false);
  const lastSeekMsRef = useRef<number>(0);
  const debounceCommitRef = useRef<number | null>(null);

  latestRangeRef.current = { start: startTime, end: endTime };

  useEffect(() => {
    return () => {
      if (debounceCommitRef.current) window.clearTimeout(debounceCommitRef.current);
    };
  }, []);

  const scheduleCommitRange = (nextStart: number, nextEnd: number, delayMs = 300) => {
    if (debounceCommitRef.current) window.clearTimeout(debounceCommitRef.current);
    debounceCommitRef.current = window.setTimeout(() => {
      debounceCommitRef.current = null;
      onCommitRange(nextStart, nextEnd);
    }, delayMs);
  };

  const forceHours = duration >= 3600;
  const [startDraft, setStartDraft] = useState(() => formatTime(startTime, forceHours));
  const [endDraft, setEndDraft] = useState(() => formatTime(endTime, forceHours));
  const [editingField, setEditingField] = useState<'start' | 'end' | null>(null);

  useEffect(() => {
    if (editingField !== 'start') {
      setStartDraft(formatTime(startTime, forceHours));
    }
  }, [startTime, forceHours, editingField]);

  useEffect(() => {
    if (editingField !== 'end') {
      setEndDraft(formatTime(endTime, forceHours));
    }
  }, [endTime, forceHours, editingField]);

  const minGap = Math.min(1, duration);

  const clientXToSeconds = (clientX: number, fractional = false): number => {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || duration <= 0) return 0;
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    return fractional ? Math.round(ratio * duration * 10) / 10 : Math.round(ratio * duration);
  };

  const startSeekDrag = (e: React.MouseEvent, jumpToCursor: boolean) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const rect = trackRef.current?.getBoundingClientRect();
    if (rect && rect.width > 0) {
      setTrackWidth(rect.width);
    }

    seekMovedRef.current = false;
    seekJumpedRef.current = jumpToCursor;

    if (jumpToCursor || !rect || rect.width <= 0 || duration <= 0) {
      seekGrabOffsetRef.current = 0;
      const sec = clientXToSeconds(e.clientX, true);
      latestScrubRef.current = sec;
      setScrubTime(sec);
      if (rect && rect.width > 0) {
        setHoverX((sec / duration) * rect.width);
      }
      if (isLiveSeekable) {
        lastSeekMsRef.current = Date.now();
        onSeek(sec);
      }
    } else {
      const playheadPx = rect.left + (Math.min(duration, Math.max(0, currentTime)) / duration) * rect.width;
      seekGrabOffsetRef.current = e.clientX - playheadPx;
      latestScrubRef.current = currentTime;
      setScrubTime(currentTime);
      setHoverX((Math.min(duration, Math.max(0, currentTime)) / duration) * rect.width);
    }

    setDragMode('seek');
  };

  useEffect(() => {
    if (!dragMode) return;

    const handleMove = (e: MouseEvent) => {
      const rect = trackRef.current?.getBoundingClientRect();
      if (!rect || rect.width <= 0) return;

      if (dragMode === 'start') {
        const nextStart = Math.min(clientXToSeconds(e.clientX), latestRangeRef.current.end - minGap);
        const clamped = Math.max(0, nextStart);
        latestRangeRef.current = { start: clamped, end: latestRangeRef.current.end };
        onChangeRange(clamped, latestRangeRef.current.end);
      } else if (dragMode === 'end') {
        const nextEnd = Math.max(clientXToSeconds(e.clientX), latestRangeRef.current.start + minGap);
        const clamped = Math.min(duration, nextEnd);
        latestRangeRef.current = { start: latestRangeRef.current.start, end: clamped };
        onChangeRange(latestRangeRef.current.start, clamped);
      } else if (dragMode === 'move') {
        const dx = e.clientX - dragOriginRef.current.clientX;
        const deltaSec = Math.round((dx / rect.width) * duration);
        const span = dragOriginRef.current.initEnd - dragOriginRef.current.initStart;
        let nextStart = dragOriginRef.current.initStart + deltaSec;
        nextStart = Math.max(0, Math.min(duration - span, nextStart));
        latestRangeRef.current = { start: nextStart, end: nextStart + span };
        onChangeRange(nextStart, nextStart + span);
      } else if (dragMode === 'seek') {
        const sec = clientXToSeconds(e.clientX - seekGrabOffsetRef.current, true);
        seekMovedRef.current = true;
        latestScrubRef.current = sec;
        setScrubTime(sec);
        setTrackWidth(rect.width);
        if (duration > 0) {
          setHoverX((sec / duration) * rect.width);
        }
        if (isLiveSeekable) {
          const now = Date.now();
          if (now - lastSeekMsRef.current >= 100) {
            lastSeekMsRef.current = now;
            onSeek(sec);
          }
        }
      }
    };

    const handleUp = (e: MouseEvent) => {
      const finishedMode = dragMode;
      setDragMode(null);
      if (finishedMode === 'start' || finishedMode === 'end' || finishedMode === 'move') {
        if (debounceCommitRef.current) {
          window.clearTimeout(debounceCommitRef.current);
          debounceCommitRef.current = null;
        }
        onCommitRange(latestRangeRef.current.start, latestRangeRef.current.end);
      } else if (finishedMode === 'seek') {
        const finalSec =
          latestScrubRef.current ?? clientXToSeconds(e.clientX - seekGrabOffsetRef.current, true);
        latestScrubRef.current = null;
        setScrubTime(null);
        if (seekMovedRef.current || seekJumpedRef.current) {
          onSeek(finalSec);
        }
      }
    };

    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);
    return () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
    };
  }, [dragMode, duration, minGap, isLiveSeekable, onChangeRange, onCommitRange, onSeek]);

  const applyParsedStart = (parsed: number, commitMode: 'now' | 'debounce' | 'none') => {
    const maxStart = Math.max(0, duration - minGap);
    const nextStart = Math.max(0, Math.min(parsed, maxStart));
    let nextEnd = endTime;
    if (nextStart >= endTime) {
      const prevSpan = Math.max(15, endTime - startTime);
      nextEnd = Math.min(duration, nextStart + prevSpan);
      if (nextEnd <= nextStart) {
        nextEnd = Math.min(duration, nextStart + minGap);
      }
    }
    if (commitMode === 'now') {
      if (debounceCommitRef.current) {
        window.clearTimeout(debounceCommitRef.current);
        debounceCommitRef.current = null;
      }
      onCommitRange(nextStart, nextEnd);
    } else {
      onChangeRange(nextStart, nextEnd);
      if (commitMode === 'debounce') {
        scheduleCommitRange(nextStart, nextEnd, 450);
      }
    }
    return nextStart;
  };

  const applyParsedEnd = (parsed: number, commitMode: 'now' | 'debounce' | 'none') => {
    const nextEnd = Math.min(duration, Math.max(minGap, parsed));
    let nextStart = startTime;
    if (nextEnd <= startTime) {
      const prevSpan = Math.max(15, endTime - startTime);
      nextStart = Math.max(0, nextEnd - prevSpan);
      if (nextStart >= nextEnd) {
        nextStart = Math.max(0, nextEnd - minGap);
      }
    }
    if (commitMode === 'now') {
      if (debounceCommitRef.current) {
        window.clearTimeout(debounceCommitRef.current);
        debounceCommitRef.current = null;
      }
      onCommitRange(nextStart, nextEnd);
    } else {
      onChangeRange(nextStart, nextEnd);
      if (commitMode === 'debounce') {
        scheduleCommitRange(nextStart, nextEnd, 450);
      }
    }
    return nextEnd;
  };

  const commitStartDraft = () => {
    setEditingField(null);
    const parsed = parseTimeInput(startDraft);
    if (parsed === null) {
      setStartDraft(formatTime(startTime, forceHours));
      return;
    }
    const applied = applyParsedStart(parsed, 'now');
    setStartDraft(formatTime(applied, forceHours));
  };

  const commitEndDraft = () => {
    setEditingField(null);
    const parsed = parseTimeInput(endDraft);
    if (parsed === null) {
      setEndDraft(formatTime(endTime, forceHours));
      return;
    }
    const applied = applyParsedEnd(parsed, 'now');
    setEndDraft(formatTime(applied, forceHours));
  };

  const handleStartChange = (val: string) => {
    const filtered = val.replace(/[^0-9:.\s]/g, '');
    setStartDraft(filtered);
    if (isCompleteTimeDraft(filtered)) {
      const parsed = parseTimeInput(filtered);
      if (parsed !== null && parsed <= duration) {
        applyParsedStart(parsed, 'debounce');
      }
    }
  };

  const handleEndChange = (val: string) => {
    const filtered = val.replace(/[^0-9:.\s]/g, '');
    setEndDraft(filtered);
    if (isCompleteTimeDraft(filtered)) {
      const parsed = parseTimeInput(filtered);
      if (parsed !== null && parsed > 0) {
        applyParsedEnd(parsed, 'debounce');
      }
    }
  };

  const nudgeStart = (delta: number) => {
    const next = Math.max(0, Math.min(endTime - minGap, startTime + delta));
    onChangeRange(next, endTime);
    scheduleCommitRange(next, endTime, 280);
  };

  const nudgeEnd = (delta: number) => {
    const next = Math.min(duration, Math.max(startTime + minGap, endTime + delta));
    onChangeRange(startTime, next);
    scheduleCommitRange(startTime, next, 280);
  };

  const applyPresetLength = (seconds: number) => {
    const clampedLen = Math.min(duration, seconds);
    if (startTime + clampedLen <= duration) {
      onCommitRange(startTime, startTime + clampedLen);
    } else {
      const nextStart = Math.max(0, duration - clampedLen);
      onCommitRange(nextStart, duration);
    }
  };

  const startPct = duration > 0 ? (startTime / duration) * 100 : 0;
  const endPct = duration > 0 ? (endTime / duration) * 100 : 100;
  const displayedTime = scrubTime !== null ? scrubTime : currentTime;
  const playheadPct =
    duration > 0 ? Math.min(100, Math.max(0, (displayedTime / duration) * 100)) : 0;
  const clipLength = Math.max(0, endTime - startTime);

  const previewTime = dragMode === 'seek' && scrubTime !== null ? scrubTime : hoverTime;
  const previewX =
    dragMode === 'seek' && scrubTime !== null ? (playheadPct / 100) * trackWidth : hoverX;

  const hoveredChapter =
    previewTime !== null && chapters.length > 0
      ? chapters.find((c) => previewTime >= c.startTime && previewTime <= c.endTime)
      : null;

  const hoverSprite = previewTime !== null ? computeStoryboardSprite(storyboard, previewTime) : null;
  const clampedPreviewX = Math.min(
    Math.max(PREVIEW_W / 2 + 4, previewX),
    Math.max(PREVIEW_W / 2 + 4, trackWidth - PREVIEW_W / 2 - 4),
  );
  const clampedTooltipX = Math.min(
    Math.max(32, previewX),
    Math.max(32, trackWidth - 32),
  );

  const presetLengths = [15, 30, 60].filter((sec) => duration >= sec);

  return (
    <div dir="ltr" className="w-full glass-panel rounded-2xl px-4 pt-2.5 pb-3.5 space-y-3 shrink-0">
      {/* Visual Dual-Handle Scrubber Track + Dedicated Top Playhead Lane */}
      <div
        ref={trackRef}
        className="relative h-12 select-none"
        onMouseMove={(e) => {
          const rect = trackRef.current?.getBoundingClientRect();
          if (!rect) return;
          setTrackWidth(rect.width);
          setHoverX(Math.min(rect.width, Math.max(0, e.clientX - rect.left)));
          setHoverTime(clientXToSeconds(e.clientX));
        }}
        onMouseLeave={() => setHoverTime(null)}
        onMouseDown={(e) => startSeekDrag(e, true)}
      >
        {/* YouTube-style Hover / Scrub Thumbnail Preview Card (or compact timestamp tooltip) */}
        {previewTime !== null && (!dragMode || dragMode === 'seek') && (
          hoverSprite ? (
            <div
              style={{ left: `${clampedPreviewX}px` }}
              className="pointer-events-none absolute bottom-full mb-2 -translate-x-1/2 rounded-xl overflow-hidden bg-zinc-950 border border-white/15 shadow-[0_14px_34px_rgba(0,0,0,0.85)] z-[50]"
            >
              <div
                style={{
                  width: `${PREVIEW_W}px`,
                  height: `${PREVIEW_H}px`,
                  backgroundImage: `url("${hoverSprite.url}")`,
                  backgroundSize: hoverSprite.bgSize,
                  backgroundPosition: hoverSprite.bgPos,
                  backgroundRepeat: 'no-repeat',
                }}
                className="relative bg-black"
              >
                <div className="absolute inset-x-0 bottom-0 px-2 py-1 bg-gradient-to-t from-black/90 via-black/50 to-transparent flex items-center justify-center gap-1.5">
                  <span className="font-mono text-[11px] font-medium tabular-nums text-white">
                    {formatTime(previewTime, forceHours)}
                  </span>
                </div>
              </div>
              {hoveredChapter?.title && (
                <div
                  style={{ maxWidth: `${PREVIEW_W}px` }}
                  className="px-2 py-1 bg-zinc-950/95 text-[10.5px] text-zinc-300 truncate text-center border-t border-white/[0.06]"
                >
                  {hoveredChapter.title}
                </div>
              )}
            </div>
          ) : (
            <div
              style={{ left: `${clampedTooltipX}px` }}
              className="pointer-events-none absolute bottom-full mb-1.5 -translate-x-1/2 px-2 py-0.5 rounded-md bg-zinc-900/95 border border-white/10 text-[11px] font-mono tabular-nums text-zinc-200 whitespace-nowrap shadow-lg z-[50] flex items-center gap-1.5"
            >
              <span>{formatTime(previewTime, forceHours)}</span>
              {hoveredChapter?.title && (
                <span className="font-sans text-zinc-400 max-w-[160px] truncate">
                  · {hoveredChapter.title}
                </span>
              )}
            </div>
          )
        )}

        {/* Dedicated Top Playhead Scrubber Lane (click or drag anywhere above the red bar) */}
        <div
          data-testid="playhead-ruler"
          onMouseDown={(e) => startSeekDrag(e, true)}
          className="group/ruler absolute inset-x-0 top-0 h-[20px] flex items-center cursor-pointer z-[35]"
        >
          <div className="w-full h-[3px] rounded-full bg-white/[0.06] group-hover/ruler:bg-white/[0.12] transition-colors relative overflow-hidden">
            <div
              style={{
                left: `${startPct}%`,
                width: `${Math.max(0.5, endPct - startPct)}%`,
              }}
              className="absolute inset-y-0 bg-[#ff3b5c]/35"
            />
          </div>
        </div>

        {/* Subtle Hover Position Hairline */}
        {hoverTime !== null && !dragMode && (
          <div
            style={{ left: `${hoverX}px` }}
            className="pointer-events-none absolute top-[6px] bottom-0 w-[1px] -translate-x-1/2 bg-white/25 z-[22]"
          />
        )}

        {/* Base Clip Rail (Bottom 28px) */}
        <div className="absolute inset-x-0 bottom-0 h-7 rounded-xl bg-white/[0.04] border border-white/[0.06] overflow-hidden cursor-pointer">
          <div
            className="absolute inset-0 opacity-20 pointer-events-none"
            style={{
              backgroundImage:
                'repeating-linear-gradient(to right, rgba(255,255,255,0.22) 0px, rgba(255,255,255,0.22) 1px, transparent 1px, transparent 14px)',
            }}
          />

          {/* Chapter markers */}
          {chapters.map((ch, idx) => {
            if (ch.startTime <= 0 || ch.startTime >= duration) return null;
            const left = (ch.startTime / duration) * 100;
            return (
              <div
                key={`${ch.startTime}-${idx}`}
                style={{ left: `${left}%` }}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  onCommitRange(
                    Math.floor(ch.startTime),
                    Math.min(duration, Math.ceil(ch.endTime)),
                  );
                }}
                title={ch.title}
                className="absolute top-0 bottom-0 w-[2px] bg-white/25 hover:bg-white/70 z-[15]"
              />
            );
          })}

          {/* Dimmed Excluded Areas */}
          <div
            style={{ width: `${startPct}%` }}
            className="absolute left-0 top-0 bottom-0 bg-black/55 pointer-events-none"
          />
          <div
            style={{ width: `${Math.max(0, 100 - endPct)}%` }}
            className="absolute right-0 top-0 bottom-0 bg-black/55 pointer-events-none"
          />

          {/* Active Selected Clip Region */}
          <div
            data-testid="clip-range-region"
            style={{
              left: `${startPct}%`,
              width: `${Math.max(0.5, endPct - startPct)}%`,
            }}
            onMouseDown={(e) => {
              if (e.button !== 0) return;
              e.stopPropagation();
              dragOriginRef.current = {
                clientX: e.clientX,
                initStart: startTime,
                initEnd: endTime,
              };
              setDragMode('move');
            }}
            className="absolute top-0 bottom-0 bg-gradient-to-r from-[#ff3b5c]/25 via-[#ff3b5c]/18 to-[#ff3b5c]/25 border-y-2 border-[#ff3b5c] cursor-grab active:cursor-grabbing z-[10]"
          />
        </div>

        {/* Grabbable Vertical Playhead Stem (sits above red region so it's easy to drag inside selection too) */}
        <div
          data-testid="playhead-stem"
          style={{ left: `${playheadPct}%` }}
          onMouseDown={(e) => startSeekDrag(e, false)}
          className="absolute top-[18px] bottom-0 w-3.5 -translate-x-1/2 flex justify-center cursor-ew-resize z-[25]"
        >
          <div className="w-[2px] h-full bg-white shadow-[0_0_8px_rgba(255,255,255,0.85)] rounded-b-full" />
        </div>

        {/* Left (Start) Trim Handle (aligned cleanly to bottom rail, never blocking top playhead knob) */}
        <div
          data-testid="start-handle"
          style={{ left: `${startPct}%` }}
          onMouseDown={(e) => {
            if (e.button !== 0) return;
            e.stopPropagation();
            setDragMode('start');
          }}
          className="absolute bottom-0 h-7 w-3.5 -translate-x-1/2 rounded-md bg-[#ff3b5c] hover:bg-[#ff5270] shadow-[0_0_12px_rgba(255,59,92,0.55)] cursor-ew-resize z-[30] flex items-center justify-center transition-transform active:scale-110"
        >
          <span className="w-[2px] h-3 rounded-full bg-white/90" />
        </div>

        {/* Right (End) Trim Handle (aligned cleanly to bottom rail, never blocking top playhead knob) */}
        <div
          data-testid="end-handle"
          style={{ left: `${endPct}%` }}
          onMouseDown={(e) => {
            if (e.button !== 0) return;
            e.stopPropagation();
            setDragMode('end');
          }}
          className="absolute bottom-0 h-7 w-3.5 -translate-x-1/2 rounded-md bg-[#ff3b5c] hover:bg-[#ff5270] shadow-[0_0_12px_rgba(255,59,92,0.55)] cursor-ew-resize z-[30] flex items-center justify-center transition-transform active:scale-110"
        >
          <span className="w-[2px] h-3 rounded-full bg-white/90" />
        </div>

        {/* Prominent Grabbable Top Playhead Handle (highest z-index, generous 36x22px grab target above red bar) */}
        <div
          data-testid="playhead-handle"
          style={{ left: `${playheadPct}%` }}
          onMouseDown={(e) => startSeekDrag(e, false)}
          className="group/playhead absolute top-0 h-[22px] w-9 -translate-x-1/2 z-[40] flex flex-col items-center justify-start pt-[1px] cursor-grab active:cursor-grabbing"
          title={formatTime(displayedTime, forceHours)}
        >
          <div
            className={`relative flex items-center justify-center w-[16px] h-[13px] rounded-t-[5px] rounded-b-[2px] bg-white shadow-[0_2px_10px_rgba(255,255,255,0.55),0_2px_6px_rgba(0,0,0,0.65)] transition-transform duration-100 ${
              dragMode === 'seek'
                ? 'scale-[1.15] ring-2 ring-white/40'
                : 'group-hover/playhead:scale-110'
            }`}
          >
            <span className="w-[2px] h-[6px] rounded-full bg-zinc-900/45" />
            <span className="absolute left-1/2 -bottom-[4px] -translate-x-1/2 w-0 h-0 border-l-[5px] border-r-[5px] border-t-[5px] border-l-transparent border-r-transparent border-t-white" />
          </div>
        </div>
      </div>

      {/* Precise Editable Minute & Second Controls + Quick Duration Presets */}
      <div className="flex items-center justify-between gap-2">
        {/* Start Time Control */}
        <div className="flex items-center gap-1.5">
          <span className="text-[11px] font-medium text-zinc-500 uppercase tracking-wider mr-0.5">
            {t.start}
          </span>
          <div className="flex items-center bg-white/[0.04] border border-white/[0.09] focus-within:border-[#ff3b5c]/70 focus-within:bg-white/[0.07] rounded-xl p-0.5 transition-colors">
            <button
              type="button"
              onClick={() => nudgeStart(-1)}
              className="w-6 h-7 rounded-lg flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/[0.07] transition-colors"
              title="-1s"
            >
              <Minus className="w-3 h-3" />
            </button>
            <input
              type="text"
              inputMode="numeric"
              value={startDraft}
              onFocus={(e) => {
                setEditingField('start');
                e.currentTarget.select();
              }}
              onChange={(e) => handleStartChange(e.target.value)}
              onBlur={commitStartDraft}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  commitStartDraft();
                  (e.target as HTMLInputElement).blur();
                } else if (e.key === 'Escape') {
                  setEditingField(null);
                  setStartDraft(formatTime(startTime, forceHours));
                  (e.target as HTMLInputElement).blur();
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  nudgeStart(1);
                } else if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  nudgeStart(-1);
                }
              }}
              className="w-[70px] bg-transparent text-center font-mono text-[13px] font-medium tabular-nums text-zinc-100 outline-none select-text"
              aria-label={t.start}
              placeholder="00:00"
            />
            <button
              type="button"
              onClick={() => nudgeStart(1)}
              className="w-6 h-7 rounded-lg flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/[0.07] transition-colors"
              title="+1s"
            >
              <Plus className="w-3 h-3" />
            </button>
          </div>
          <button
            type="button"
            onClick={() => applyParsedStart(Math.floor(currentTime), 'now')}
            className="h-8 w-8 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.07] flex items-center justify-center text-zinc-400 hover:text-[#ff7088] transition-colors"
            title={`${t.setToCurrent} (I)`}
          >
            <Crosshair className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Center Duration + Loop + Quick Presets (15s / 30s / 60s) */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onPreviewClip}
            data-testid="clip-preview-toggle"
            className="h-8 px-3 rounded-xl bg-[#ff3b5c]/12 hover:bg-[#ff3b5c]/22 border border-[#ff3b5c]/30 text-[#ff8fa2] flex items-center gap-1.5 text-[12px] font-mono font-medium tabular-nums transition-colors"
            title={t.previewClip}
          >
            {isPlaying ? (
              <Pause className="w-3 h-3 fill-current" />
            ) : (
              <Play className="w-3 h-3 fill-current" />
            )}
            <span>{formatDurationShort(clipLength)}</span>
          </button>

          <button
            type="button"
            onClick={onToggleLoop}
            className={`h-8 w-8 rounded-xl border flex items-center justify-center transition-colors ${
              loopSelection
                ? 'bg-white/[0.09] border-white/[0.16] text-zinc-100'
                : 'bg-white/[0.03] border-white/[0.06] text-zinc-500 hover:text-zinc-300'
            }`}
            title={`${t.loopSelection} (L)`}
          >
            <Repeat className="w-3.5 h-3.5" />
          </button>

          {presetLengths.length > 0 && (
            <div className="hidden sm:flex items-center p-0.5 rounded-xl bg-white/[0.03] border border-white/[0.06]">
              {presetLengths.map((sec) => {
                const active = clipLength === sec;
                return (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => applyPresetLength(sec)}
                    className={`h-7 px-2 rounded-lg font-mono text-[11px] font-medium transition-colors ${
                      active
                        ? 'bg-white/[0.12] text-white'
                        : 'text-zinc-500 hover:text-zinc-200'
                    }`}
                  >
                    {sec}s
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* End Time Control */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => applyParsedEnd(Math.ceil(currentTime), 'now')}
            className="h-8 w-8 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.07] flex items-center justify-center text-zinc-400 hover:text-[#ff7088] transition-colors"
            title={`${t.setToCurrent} (O)`}
          >
            <Crosshair className="w-3.5 h-3.5" />
          </button>
          <div className="flex items-center bg-white/[0.04] border border-white/[0.09] focus-within:border-[#ff3b5c]/70 focus-within:bg-white/[0.07] rounded-xl p-0.5 transition-colors">
            <button
              type="button"
              onClick={() => nudgeEnd(-1)}
              className="w-6 h-7 rounded-lg flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/[0.07] transition-colors"
              title="-1s"
            >
              <Minus className="w-3 h-3" />
            </button>
            <input
              type="text"
              inputMode="numeric"
              value={endDraft}
              onFocus={(e) => {
                setEditingField('end');
                e.currentTarget.select();
              }}
              onChange={(e) => handleEndChange(e.target.value)}
              onBlur={commitEndDraft}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  commitEndDraft();
                  (e.target as HTMLInputElement).blur();
                } else if (e.key === 'Escape') {
                  setEditingField(null);
                  setEndDraft(formatTime(endTime, forceHours));
                  (e.target as HTMLInputElement).blur();
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  nudgeEnd(1);
                } else if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  nudgeEnd(-1);
                }
              }}
              className="w-[70px] bg-transparent text-center font-mono text-[13px] font-medium tabular-nums text-zinc-100 outline-none select-text"
              aria-label={t.end}
              placeholder="00:30"
            />
            <button
              type="button"
              onClick={() => nudgeEnd(1)}
              className="w-6 h-7 rounded-lg flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/[0.07] transition-colors"
              title="+1s"
            >
              <Plus className="w-3 h-3" />
            </button>
          </div>
          <span className="text-[11px] font-medium text-zinc-500 uppercase tracking-wider ml-0.5">
            {t.end}
          </span>
        </div>
      </div>
    </div>
  );
};
