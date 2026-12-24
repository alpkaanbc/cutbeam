import React, { useEffect, useRef, useState } from 'react';
import { Loader2, Pause, Play, Repeat, Volume2, VolumeX } from 'lucide-react';
import type { ClipAspect, ClipFormat, VideoInfo } from '../../electron/types';
import type { Translations } from '../i18n/translations';
import { formatTime } from '../utils/time';

interface VideoPreviewProps {
  t: Translations;
  video: VideoInfo;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  pendingPlayRef: React.MutableRefObject<{ time: number; autoPlay: boolean } | null>;
  hlsOffset: number;
  hlsSrcOverride: string | null;
  isClipMode: boolean;
  currentTime: number;
  startTime: number;
  endTime: number;
  isPlaying: boolean;
  loopSelection: boolean;
  aspect: ClipAspect;
  format: ClipFormat;
  onTogglePlay: () => void;
  onToggleLoop: () => void;
  onTimeUpdate: (time: number) => void;
  onPlayingChange: (playing: boolean) => void;
  onHlsLoopRestart: () => void;
}

export const VideoPreview: React.FC<VideoPreviewProps> = ({
  t,
  video,
  videoRef,
  pendingPlayRef,
  hlsOffset,
  hlsSrcOverride,
  isClipMode,
  currentTime,
  startTime,
  endTime,
  isPlaying,
  loopSelection,
  aspect,
  format,
  onTogglePlay,
  onToggleLoop,
  onTimeUpdate,
  onPlayingChange,
  onHlsLoopRestart,
}) => {
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(0.85);
  const [streamError, setStreamError] = useState(false);
  const [mediaDuration, setMediaDuration] = useState(video.duration);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const hasSeparateAudio = Boolean(video.previewAudioUrl);
  const activeVideoSrc = hlsSrcOverride || video.previewUrl;
  const isHlsStream = Boolean(video.previewUrl && video.previewUrl.includes('hls=1'));

  useEffect(() => {
    setStreamError(false);
    setMediaDuration(video.duration);
  }, [video.id, video.duration, video.previewUrl, video.previewAudioUrl, hlsSrcOverride]);

  useEffect(() => {
    const el = videoRef.current;
    const audio = audioRef.current;
    if (el) {
      el.muted = hasSeparateAudio ? true : muted;
      el.volume = volume;
    }
    if (audio) {
      audio.muted = muted;
      audio.volume = volume;
    }
  }, [muted, volume, videoRef, hasSeparateAudio, video.id, activeVideoSrc, video.previewAudioUrl]);

  useEffect(() => {
    const audio = audioRef.current;
    return () => {
      if (audio) {
        audio.pause();
      }
    };
  }, [video.id, video.previewAudioUrl]);

  const syncAudioPlay = () => {
    const el = videoRef.current;
    const audio = audioRef.current;
    if (!el || !audio || !hasSeparateAudio) return;
    if (Math.abs(audio.currentTime - el.currentTime) > 0.2) {
      audio.currentTime = el.currentTime;
    }
    audio.muted = muted;
    audio.volume = volume;
    audio.play().catch(() => {});
  };

  const syncAudioPause = () => {
    const audio = audioRef.current;
    if (audio) audio.pause();
  };

  const handleTimeUpdate = () => {
    const el = videoRef.current;
    if (!el) return;
    const rawNow = el.currentTime;
    const now = isHlsStream ? hlsOffset + rawNow : rawNow;
    onTimeUpdate(now);

    const audio = audioRef.current;

    // Enforce selected clip end boundary in Clip mode:
    // - Loop ON: seamlessly restart from startTime
    // - Loop OFF: cleanly stop right at endTime (unless user explicitly scrubbed well past endTime)
    if (isClipMode && !el.paused && now >= endTime && now < endTime + 2.5) {
      if (loopSelection) {
        if (isHlsStream) {
          el.pause();
          onHlsLoopRestart();
        } else {
          el.currentTime = startTime;
          if (audio && hasSeparateAudio) {
            audio.currentTime = startTime;
          }
        }
      } else {
        el.pause();
        if (!isHlsStream) {
          el.currentTime = endTime;
        }
        onTimeUpdate(endTime);
        if (audio && hasSeparateAudio) {
          audio.pause();
          audio.currentTime = endTime;
        }
      }
      return;
    }

    // Keep separate DASH audio track tightly in sync with video playhead
    if (audio && hasSeparateAudio && !el.paused) {
      if (audio.paused && audio.readyState >= 2) {
        audio.currentTime = now;
        audio.play().catch(() => {});
      } else if (Math.abs(audio.currentTime - now) > 0.25) {
        audio.currentTime = now;
      }
    }
  };

  const effectiveDuration = Math.max(video.duration, mediaDuration);
  const showVerticalGuide = aspect === 'vertical' && format !== 'mp3' && !video.isVertical;
  const forceHours = effectiveDuration >= 3600;

  return (
    <div className="relative w-full flex-1 min-h-0 flex items-center justify-center overflow-hidden">
      <div className="relative h-full max-h-full aspect-video max-w-full rounded-2xl overflow-hidden bg-black border border-white/[0.08] shadow-[0_20px_50px_-15px_rgba(0,0,0,0.85)] group">
        {activeVideoSrc && !streamError ? (
          <>
            <video
              ref={videoRef}
              src={activeVideoSrc}
              poster={video.thumbnail}
              muted={hasSeparateAudio ? true : muted}
              playsInline
              preload="auto"
              onClick={onTogglePlay}
              onLoadedMetadata={() => {
                const el = videoRef.current;
                if (!el) return;
                if (Number.isFinite(el.duration) && el.duration > 0) {
                  setMediaDuration(isHlsStream ? Math.max(video.duration, hlsOffset + el.duration) : el.duration);
                }
                const pending = pendingPlayRef.current;
                if (pending) {
                  pendingPlayRef.current = null;
                  if (!isHlsStream) {
                    el.currentTime = pending.time;
                  }
                  if (pending.autoPlay) {
                    el.play().catch(() => {});
                  }
                } else if (!isHlsStream && currentTime > 0 && Math.abs(el.currentTime - currentTime) > 0.5) {
                  el.currentTime = currentTime;
                }
              }}
              onTimeUpdate={handleTimeUpdate}
              onPlay={() => {
                onPlayingChange(true);
                syncAudioPlay();
              }}
              onPlaying={() => {
                syncAudioPlay();
              }}
              onWaiting={() => {
                syncAudioPause();
              }}
              onSeeked={() => {
                const el = videoRef.current;
                const audio = audioRef.current;
                if (el && audio && hasSeparateAudio) {
                  audio.currentTime = el.currentTime;
                  if (!el.paused) {
                    audio.play().catch(() => {});
                  }
                }
              }}
              onPause={() => {
                onPlayingChange(false);
                syncAudioPause();
              }}
              onEnded={() => {
                onPlayingChange(false);
                syncAudioPause();
              }}
              onError={() => setStreamError(true)}
              className="w-full h-full object-contain cursor-pointer bg-black"
            />

            {/* Paired audio stream for DASH-only platforms (Instagram Reels, Reddit, etc.) */}
            {video.previewAudioUrl && (
              <audio
                ref={audioRef}
                src={video.previewAudioUrl}
                preload="metadata"
                onLoadedMetadata={() => {
                  const el = videoRef.current;
                  const audio = audioRef.current;
                  if (!el || !audio) return;
                  audio.muted = muted;
                  audio.volume = volume;
                  if (el.currentTime > 0) {
                    audio.currentTime = el.currentTime;
                  }
                  if (!el.paused) {
                    audio.play().catch(() => {});
                  }
                }}
                className="hidden"
              />
            )}

            {/* Optional 9:16 Vertical Crop Guide Overlay */}
            {showVerticalGuide && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="flex-1 h-full bg-black/60 backdrop-blur-[1px]" />
                <div className="h-full aspect-[9/16] border-x border-[#ff3b5c]/80 relative">
                  <span className="absolute top-2.5 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-full bg-black/70 border border-[#ff3b5c]/40 text-[10px] font-medium text-[#ff8fa2] tracking-wide whitespace-nowrap">
                    {t.verticalHint}
                  </span>
                </div>
                <div className="flex-1 h-full bg-black/60 backdrop-blur-[1px]" />
              </div>
            )}

            {/* Center Play Flash when paused */}
            {!isPlaying && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onTogglePlay();
                }}
                className="absolute inset-0 flex items-center justify-center bg-black/15 transition-opacity"
                aria-label="Play"
              >
                <span className="w-13 h-13 p-3.5 rounded-full bg-black/60 backdrop-blur-md border border-white/15 text-white shadow-2xl group-hover:scale-105 group-hover:bg-[#ff3b5c]/90 transition-all">
                  <Play className="w-5 h-5 fill-white translate-x-[1px]" />
                </span>
              </button>
            )}

            {/* Minimal Bottom Overlay Controls */}
            <div
              onClick={(e) => e.stopPropagation()}
              className="absolute inset-x-0 bottom-0 px-3.5 pb-3 pt-10 bg-gradient-to-t from-black/85 via-black/35 to-transparent opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity duration-200 flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onTogglePlay();
                  }}
                  aria-label={isPlaying ? 'Pause' : 'Play'}
                  className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center text-white transition-colors"
                >
                  {isPlaying ? (
                    <Pause className="w-3.5 h-3.5 fill-white" />
                  ) : (
                    <Play className="w-3.5 h-3.5 fill-white translate-x-[0.5px]" />
                  )}
                </button>

                <span className="font-mono text-[12px] tabular-nums text-zinc-200">
                  {formatTime(currentTime, forceHours)}
                  <span className="text-zinc-500"> / {formatTime(effectiveDuration, forceHours)}</span>
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onToggleLoop}
                  className={`h-8 px-2.5 rounded-lg flex items-center gap-1.5 text-[11.5px] font-medium transition-colors ${
                    loopSelection
                      ? 'bg-[#ff3b5c]/25 text-[#ff8fa2] border border-[#ff3b5c]/40'
                      : 'bg-white/10 text-zinc-300 hover:bg-white/15'
                  }`}
                  title={t.loopSelection}
                >
                  <Repeat className="w-3.5 h-3.5" />
                </button>

                <div className="flex items-center gap-1.5 bg-white/10 rounded-lg px-2 h-8">
                  <button
                    type="button"
                    onClick={() => setMuted((m) => !m)}
                    className="text-zinc-200 hover:text-white transition-colors"
                  >
                    {muted || volume === 0 ? (
                      <VolumeX className="w-3.5 h-3.5" />
                    ) : (
                      <Volume2 className="w-3.5 h-3.5" />
                    )}
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={muted ? 0 : volume}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setVolume(val);
                      if (val > 0 && muted) setMuted(false);
                    }}
                    className="w-16 h-1 accent-[#ff3b5c] cursor-pointer"
                  />
                </div>
              </div>
            </div>
          </>
        ) : (
          <div className="relative w-full h-full">
            <img
              src={video.thumbnail}
              alt={video.title}
              className="w-full h-full object-cover opacity-80"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent flex items-end justify-center p-4">
              {!video.formatsReady ? (
                <span className="px-3.5 py-1.5 rounded-full bg-black/75 backdrop-blur-md border border-white/10 text-[12px] text-zinc-200 flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#ff3b5c]" />
                  <span>{t.previewLoading}</span>
                </span>
              ) : (
                <span className="px-3 py-1 rounded-full bg-black/70 border border-white/10 text-[12px] text-zinc-300">
                  {t.previewUnavailable}
                </span>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
