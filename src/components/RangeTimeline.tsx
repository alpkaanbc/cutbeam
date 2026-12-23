import React, { useEffect, useRef, useState } from 'react';
import { Crosshair, Minus, Play, Plus, Repeat } from 'lucide-react';
import type { VideoChapter } from '../../electron/types';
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
  loopSelection: boolean;
  chapters: VideoChapter[];
  onChangeRange: (start: number, end: number) => void;
  onSeek: (time: number) => void;
  onPreviewClip: () => void;
  onToggleLoop: () => void;
}

type DragMode = 'start' | 'end' | 'move' | 'seek' | null;

export const RangeTimeline: React.FC<RangeTimelineProps> = ({
  t,
  duration,
  currentTime,
  startTime,
  endTime,
  loopSelection,
  chapters,
  onChangeRange,
  onSeek,
  onPreviewClip,
  onToggleLoop,
}) => {
  const trackRef = useRef<HTMLDivElement>(null);
  const [dragMode, setDragMode] = useState<DragMode>(null);
  const [hoverTime, setHoverTime] = useState<number | null>(null);
  const [hoverX, setHoverX] = useState<number>(0);

  const dragOriginRef = useRef<{
    clientX: number;
    initStart: number;
    initEnd: number;
  }>({ clientX: 0, initStart: 0, initEnd: 0 });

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

  const clientXToSeconds = (clientX: number): number => {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return 0;
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    return Math.round(ratio * duration);
  };

  useEffect(() => {
    if (!dragMode) return;

    const handleMove = (e: MouseEvent) => {
      const rect = trackRef.current?.getBoundingClientRect();
      if (!rect || rect.width <= 0) return;

      if (dragMode === 'start') {
        const nextStart = Math.min(clientXToSeconds(e.clientX), endTime - minGap);
        const clamped = Math.max(0, nextStart);
        onChangeRange(clamped, endTime);
        onSeek(clamped);
      } else if (dragMode === 'end') {
        const nextEnd = Math.max(clientXToSeconds(e.clientX), startTime + minGap);
        const clamped = Math.min(duration, nextEnd);
        onChangeRange(startTime, clamped);
        onSeek(clamped);
      } else if (dragMode === 'move') {
        const dx = e.clientX - dragOriginRef.current.clientX;
        const deltaSec = Math.round((dx / rect.width) * duration);
        const span = dragOriginRef.current.initEnd - dragOriginRef.current.initStart;
        let nextStart = dragOriginRef.current.initStart + deltaSec;
        nextStart = Math.max(0, Math.min(duration - span, nextStart));
        onChangeRange(nextStart, nextStart + span);
        onSeek(nextStart);
      } else if (dragMode === 'seek') {
        onSeek(clientXToSeconds(e.clientX));
      }
    };

    const handleUp = () => setDragMode(null);

    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);
    return () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
    };
  }, [dragMode, duration, startTime, endTime, minGap, onChangeRange, onSeek]);

  /**
   * Smartly applies a user-typed Start timestamp:
   * Never rejects or snaps back when Start >= current End — automatically shifts End forward
   * preserving clip duration so typing "02:00" then "02:30" works effortlessly!
   */
  const applyParsedStart = (parsed: number, shouldSeek: boolean) => {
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
    onChangeRange(nextStart, nextEnd);
    if (shouldSeek) onSeek(nextStart);
    return nextStart;
  };

  /**
   * Smartly applies a user-typed End timestamp:
   * Automatically pulls Start earlier if user types an End <= current Start.
   */
  const applyParsedEnd = (parsed: number, shouldSeek: boolean) => {
    const nextEnd = Math.min(duration, Math.max(minGap, parsed));
    let nextStart = startTime;
    if (nextEnd <= startTime) {
      const prevSpan = Math.max(15, endTime - startTime);
      nextStart = Math.max(0, nextEnd - prevSpan);
      if (nextStart >= nextEnd) {
        nextStart = Math.max(0, nextEnd - minGap);
      }
    }
    onChangeRange(nextStart, nextEnd);
    if (shouldSeek) onSeek(nextEnd);
    return nextEnd;
  };

  const commitStartDraft = () => {
    setEditingField(null);
    const parsed = parseTimeInput(startDraft);
    if (parsed === null) {
      setStartDraft(formatTime(startTime, forceHours));
      return;
    }
    const applied = applyParsedStart(parsed, true);
    setStartDraft(formatTime(applied, forceHours));
  };

  const commitEndDraft = () => {
    setEditingField(null);
    const parsed = parseTimeInput(endDraft);
    if (parsed === null) {
      setEndDraft(formatTime(endTime, forceHours));
      return;
    }
    const applied = applyParsedEnd(parsed, true);
    setEndDraft(formatTime(applied, forceHours));
  };

  const handleStartChange = (val: string) => {
    // Allow digits, colons, dots, spaces while typing
    const filtered = val.replace(/[^0-9:.\s]/g, '');
    setStartDraft(filtered);
    if (isCompleteTimeDraft(filtered)) {
      const parsed = parseTimeInput(filtered);
      if (parsed !== null && parsed <= duration) {
        applyParsedStart(parsed, true);
      }
    }
  };

  const handleEndChange = (val: string) => {
    const filtered = val.replace(/[^0-9:.\s]/g, '');
    setEndDraft(filtered);
    if (isCompleteTimeDraft(filtered)) {
      const parsed = parseTimeInput(filtered);
      if (parsed !== null && parsed > 0) {
        applyParsedEnd(parsed, true);
      }
    }
  };

  const nudgeStart = (delta: number) => {
    const next = Math.max(0, Math.min(endTime - minGap, startTime + delta));
    onChangeRange(next, endTime);
    onSeek(next);
  };

  const nudgeEnd = (delta: number) => {
    const next = Math.min(duration, Math.max(startTime + minGap, endTime + delta));
    onChangeRange(startTime, next);
    onSeek(next);
  };

  const setStartToCurrent = () => {
    applyParsedStart(Math.floor(currentTime), false);
  };

  const setEndToCurrent = () => {
    applyParsedEnd(Math.ceil(currentTime), false);
  };

  const startPct = duration > 0 ? (startTime / duration) * 100 : 0;
  const endPct = duration > 0 ? (endTime / duration) * 100 : 100;
  const playheadPct =
    duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;
  const clipLength = Math.max(0, endTime - startTime);

  const hoveredChapter =
    hoverTime !== null && chapters.length > 0
      ? chapters.find((c) => hoverTime >= c.startTime && hoverTime <= c.endTime)
      : null;

  return (
    <div className="w-full glass-panel rounded-2xl px-4 py-3.5 space-y-3 shrink-0">
      {/* Visual Dual-Handle Scrubber Track */}
      <div
        ref={trackRef}
        className="relative h-10 flex items-center cursor-pointer select-none"
        onMouseMove={(e) => {
          const rect = trackRef.current?.getBoundingClientRect();
          if (!rect) return;
          setHoverX(Math.min(rect.width, Math.max(0, e.clientX - rect.left)));
          setHoverTime(clientXToSeconds(e.clientX));
        }}
        onMouseLeave={() => setHoverTime(null)}
        onMouseDown={(e) => {
          if (e.button !== 0) return;
          const sec = clientXToSeconds(e.clientX);
          onSeek(sec);
          setDragMode('seek');
        }}
      >
        {/* Hover Tooltip */}
        {hoverTime !== null && !dragMode && (
          <div
            style={{ left: `${hoverX}px` }}
            className="pointer-events-none absolute -top-7 -translate-x-1/2 px-2 py-0.5 rounded-md bg-zinc-900/95 border border-white/10 text-[11px] font-mono tabular-nums text-zinc-200 whitespace-nowrap shadow-lg z-20 flex items-center gap-1.5"
          >
            <span>{formatTime(hoverTime, forceHours)}</span>
            {hoveredChapter?.title && (
              <span className="font-sans text-zinc-400 max-w-[160px] truncate">
                · {hoveredChapter.title}
              </span>
            )}
          </div>
        )}

        {/* Base Rail */}
        <div className="relative w-full h-7 rounded-xl bg-white/[0.04] border border-white/[0.06] overflow-hidden">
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
                  onChangeRange(Math.floor(ch.startTime), Math.min(duration, Math.ceil(ch.endTime)));
                  onSeek(Math.floor(ch.startTime));
                }}
                title={ch.title}
                className="absolute top-0 bottom-0 w-[2px] bg-white/25 hover:bg-white/70 z-10"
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
            style={{
              left: `${startPct}%`,
              width: `${Math.max(0.5, endPct - startPct)}%`,
            }}
            onMouseDown={(e) => {
              e.stopPropagation();
              dragOriginRef.current = {
                clientX: e.clientX,
                initStart: startTime,
                initEnd: endTime,
              };
              setDragMode('move');
            }}
            className="absolute top-0 bottom-0 bg-gradient-to-r from-[#ff3b5c]/25 via-[#ff3b5c]/18 to-[#ff3b5c]/25 border-y-2 border-[#ff3b5c] cursor-grab active:cursor-grabbing z-10"
          />
        </div>

        {/* Playhead Indicator */}
        <div
          style={{ left: `${playheadPct}%` }}
          className="pointer-events-none absolute top-0.5 bottom-0.5 w-[2px] -translate-x-1/2 bg-white shadow-[0_0_8px_rgba(255,255,255,0.85)] z-20"
        >
          <div className="w-2 h-2 rounded-full bg-white -translate-x-[3px] -translate-y-0.5 shadow" />
        </div>

        {/* Left (Start) Handle */}
        <div
          style={{ left: `${startPct}%` }}
          onMouseDown={(e) => {
            e.stopPropagation();
            setDragMode('start');
          }}
          className="absolute top-1 bottom-1 w-3.5 -translate-x-1/2 rounded-md bg-[#ff3b5c] hover:bg-[#ff5270] shadow-[0_0_12px_rgba(255,59,92,0.55)] cursor-ew-resize z-30 flex items-center justify-center transition-transform active:scale-110"
        >
          <span className="w-[2px] h-3 rounded-full bg-white/90" />
        </div>

        {/* Right (End) Handle */}
        <div
          style={{ left: `${endPct}%` }}
          onMouseDown={(e) => {
            e.stopPropagation();
            setDragMode('end');
          }}
          className="absolute top-1 bottom-1 w-3.5 -translate-x-1/2 rounded-md bg-[#ff3b5c] hover:bg-[#ff5270] shadow-[0_0_12px_rgba(255,59,92,0.55)] cursor-ew-resize z-30 flex items-center justify-center transition-transform active:scale-110"
        >
          <span className="w-[2px] h-3 rounded-full bg-white/90" />
        </div>
      </div>

      {/* Precise Editable Minute & Second Controls Row */}
      <div className="flex items-center justify-between gap-3">
        {/* Start Time Control */}
        <div className="flex items-center gap-1.5">
          <span className="text-[11px] font-medium text-zinc-500 uppercase tracking-wider mr-1">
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
              className="w-[74px] bg-transparent text-center font-mono text-[13px] font-medium tabular-nums text-zinc-100 outline-none select-text"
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
            onClick={setStartToCurrent}
            className="h-8 w-8 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.07] flex items-center justify-center text-zinc-400 hover:text-[#ff7088] transition-colors"
            title={`${t.setToCurrent} (I)`}
          >
            <Crosshair className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Center Duration + Preview Pill */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onPreviewClip}
            className="h-8 px-3 rounded-xl bg-[#ff3b5c]/12 hover:bg-[#ff3b5c]/22 border border-[#ff3b5c]/30 text-[#ff8fa2] flex items-center gap-1.5 text-[12px] font-mono font-medium tabular-nums transition-colors"
            title={t.previewClip}
          >
            <Play className="w-3 h-3 fill-current" />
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
        </div>

        {/* End Time Control */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={setEndToCurrent}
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
              className="w-[74px] bg-transparent text-center font-mono text-[13px] font-medium tabular-nums text-zinc-100 outline-none select-text"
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
          <span className="text-[11px] font-medium text-zinc-500 uppercase tracking-wider ml-1">
            {t.end}
          </span>
        </div>
      </div>
    </div>
  );
};
