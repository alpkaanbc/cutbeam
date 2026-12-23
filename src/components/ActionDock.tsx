import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ClipboardCopy,
  CloudUpload,
  Download,
  ExternalLink,
  FolderOpen,
  HardDrive,
  Minimize2,
  Play,
  RectangleHorizontal,
  RectangleVertical,
  Share2,
  Subtitles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  ClipAspect,
  ClipFormat,
  ClipProgress,
  ClipQuality,
  ClipRecord,
  DefaultUploadHost,
  ShareHost,
  SubtitleTrack,
} from '../../electron/types';
import type { Translations } from '../i18n/translations';
import { formatBytes, getFolderShortName } from '../utils/time';
import { ShareMenu } from './ShareMenu';

export type StudioMode = 'clip' | 'full';

interface ActionDockProps {
  t: Translations;
  mode: StudioMode;
  format: ClipFormat;
  quality: ClipQuality;
  aspect: ClipAspect;
  mute: boolean;
  discordCompress: boolean;
  subtitleLang: string | null;
  subtitles: SubtitleTrack[];
  availableQualities: number[];
  qualitySizes: Record<number, number>;
  videoDuration: number;
  clipDuration: number;
  formatsReady: boolean;
  fullVideoOutputDir: string;
  onPickFullVideoDir: () => void;
  onChangeFormat: (f: ClipFormat) => void;
  onChangeQuality: (q: ClipQuality) => void;
  onChangeAspect: (a: ClipAspect) => void;
  onToggleMute: () => void;
  onToggleDiscordCompress: () => void;
  onChangeSubtitleLang: (lang: string | null) => void;
  busy: boolean;
  progress: ClipProgress | null;
  lastResult: ClipRecord | null;
  lastNotice: string | null;
  onDismissResult: () => void;
  onDownload: () => void;
  onDownloadFull: () => void;
  onCancel: () => void;
  uploadHost: DefaultUploadHost;
  onChangeUploadHost: (host: DefaultUploadHost) => void;
  hasDiscordWebhook: boolean;
  onShareUpload: (host: ShareHost) => void;
  onShareCopyFile: () => void;
  onShareDiscord: () => void;
  onCopyTimestampLink: () => void;
  onUploadExisting: (record: ClipRecord) => void;
  onCopyExistingFile: (record: ClipRecord) => void;
  onCopyExistingLink: (url: string) => void;
}

const ALL_QUALITIES: Array<{ id: ClipQuality; label: string; height?: number }> = [
  { id: 'best', label: 'Max' },
  { id: '1080', label: '1080p', height: 1080 },
  { id: '720', label: '720p', height: 720 },
  { id: '480', label: '480p', height: 480 },
  { id: '360', label: '360p', height: 360 },
  { id: '240', label: '240p', height: 240 },
  { id: '144', label: '144p', height: 144 },
];

export const ActionDock: React.FC<ActionDockProps> = ({
  t,
  mode,
  format,
  quality,
  aspect,
  mute,
  discordCompress,
  subtitleLang,
  subtitles,
  availableQualities,
  qualitySizes,
  videoDuration,
  clipDuration,
  formatsReady,
  fullVideoOutputDir,
  onPickFullVideoDir,
  onChangeFormat,
  onChangeQuality,
  onChangeAspect,
  onToggleMute,
  onToggleDiscordCompress,
  onChangeSubtitleLang,
  busy,
  progress,
  lastResult,
  lastNotice,
  onDismissResult,
  onDownload,
  onDownloadFull,
  onCancel,
  uploadHost,
  onChangeUploadHost,
  hasDiscordWebhook,
  onShareUpload,
  onShareCopyFile,
  onShareDiscord,
  onCopyTimestampLink,
  onUploadExisting,
  onCopyExistingFile,
  onCopyExistingLink,
}) => {
  const [shareMenuOpen, setShareMenuOpen] = useState(false);
  const [qualityMenuOpen, setQualityMenuOpen] = useState(false);
  const [subMenuOpen, setSubMenuOpen] = useState(false);
  const qualityMenuRef = useRef<HTMLDivElement>(null);
  const subMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!qualityMenuOpen && !subMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (
        qualityMenuOpen &&
        qualityMenuRef.current &&
        !qualityMenuRef.current.contains(e.target as Node)
      ) {
        setQualityMenuOpen(false);
      }
      if (subMenuOpen && subMenuRef.current && !subMenuRef.current.contains(e.target as Node)) {
        setSubMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setQualityMenuOpen(false);
        setSubMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [qualityMenuOpen, subMenuOpen]);

  const stageLabel = (() => {
    if (!progress) return t.stagePreparing;
    switch (progress.stage) {
      case 'downloading':
        return t.stageDownloading;
      case 'processing':
        return t.stageProcessing;
      case 'uploading':
        return t.stageUploading;
      default:
        return t.stagePreparing;
    }
  })();

  // Busy / Progress View
  if (busy) {
    const pct = Math.max(4, Math.min(100, progress?.percent ?? 8));
    return (
      <div className="w-full glass-panel rounded-2xl px-4 py-3 flex items-center gap-4 shrink-0 animate-fade-in">
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between text-[12.5px] mb-2">
            <span className="font-medium text-zinc-200">{stageLabel}</span>
            <div className="flex items-center gap-2.5 font-mono text-[12px] tabular-nums text-zinc-400">
              {progress?.speed && <span>{progress.speed}</span>}
              {progress?.eta && <span>ETA {progress.eta}</span>}
              <span className="text-zinc-200 font-semibold">{pct}%</span>
            </div>
          </div>
          <div className="relative h-2 rounded-full bg-white/[0.07] overflow-hidden">
            <div
              style={{ width: `${pct}%` }}
              className="relative h-full rounded-full bg-gradient-to-r from-[#ff3b5c] to-[#ff6b4a] transition-all duration-300 progress-shimmer"
            />
          </div>
        </div>

        <button
          type="button"
          onClick={onCancel}
          className="h-9 px-3.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.08] text-[12.5px] font-medium text-zinc-300 hover:text-white transition-colors shrink-0"
        >
          {t.cancel}
        </button>
      </div>
    );
  }

  // Completed Result View
  if (lastResult) {
    const isFull = Boolean(lastResult.isFullVideo);
    const shareUrl = lastResult.shareUrl;
    const shareEncoded = shareUrl ? encodeURIComponent(shareUrl) : '';
    const titleEncoded = encodeURIComponent(lastResult.title);

    return (
      <div className="w-full glass-panel rounded-2xl px-4 py-2.5 flex items-center justify-between gap-3 shrink-0 border-emerald-500/25 animate-slide-up">
        <div className="flex items-center gap-3 min-w-0">
          <span className="w-8 h-8 rounded-xl bg-emerald-500/15 border border-emerald-500/25 text-emerald-400 flex items-center justify-center shrink-0">
            <Check className="w-4 h-4" />
          </span>

          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-[13px] font-medium text-zinc-100 truncate max-w-[260px]">
                {lastNotice || (isFull ? t.videoSaved : t.clipSaved)}
              </span>
              <span className="text-[11px] font-mono text-zinc-500 shrink-0">
                {formatBytes(lastResult.sizeBytes)}
              </span>
            </div>

            {shareUrl ? (
              <button
                type="button"
                onClick={() => onCopyExistingLink(shareUrl)}
                className="text-[11.5px] font-mono text-[#ff8fa2] hover:text-[#ff5270] truncate max-w-[300px] block text-left transition-colors"
                title={t.copyLink}
              >
                {shareUrl}
              </button>
            ) : (
              <div className="text-[11.5px] text-zinc-500 truncate max-w-[300px]">
                {lastResult.fileName}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => window.cutbeam.shell.openFile(lastResult.filePath)}
            className="h-8 px-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-[12px] font-medium text-zinc-200 flex items-center gap-1.5 transition-colors"
            title={t.playClip}
          >
            <Play className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{t.playClip}</span>
          </button>

          <button
            type="button"
            onClick={() => window.cutbeam.shell.showInFolder(lastResult.filePath)}
            className="h-8 px-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-[12px] font-medium text-zinc-200 flex items-center gap-1.5 transition-colors"
            title={t.openFolder}
          >
            <FolderOpen className="w-3.5 h-3.5" />
            {isFull && <span className="hidden sm:inline">{t.openFolder}</span>}
          </button>

          {!isFull && (
            <>
              <button
                type="button"
                onClick={() => onCopyExistingFile(lastResult)}
                className="h-8 px-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-[12px] font-medium text-zinc-200 flex items-center gap-1.5 transition-colors"
                title={t.copyFile}
              >
                <ClipboardCopy className="w-3.5 h-3.5" />
              </button>

              {!shareUrl ? (
                <button
                  type="button"
                  onClick={() => onUploadExisting(lastResult)}
                  className="h-8 px-3 rounded-xl bg-[#ff3b5c] hover:bg-[#ff5270] text-[12px] font-medium text-white flex items-center gap-1.5 transition-colors"
                  title={t.createLink}
                >
                  <CloudUpload className="w-3.5 h-3.5" />
                  <span>{t.createLink}</span>
                </button>
              ) : (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => window.cutbeam.shell.openExternal(shareUrl)}
                    className="h-8 px-2.5 rounded-xl bg-[#ff3b5c] hover:bg-[#ff5270] text-white text-[12px] font-medium flex items-center gap-1.5 transition-colors"
                    title={t.watchPage}
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>{t.watchPage}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      window.cutbeam.shell.openExternal(`https://wa.me/?text=${shareEncoded}`)
                    }
                    className="h-8 px-2.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 text-[11.5px] font-medium transition-colors"
                    title="WhatsApp"
                  >
                    WA
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      window.cutbeam.shell.openExternal(
                        `https://t.me/share/url?url=${shareEncoded}&text=${titleEncoded}`,
                      )
                    }
                    className="h-8 px-2.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 text-[11.5px] font-medium transition-colors"
                    title="Telegram"
                  >
                    TG
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      window.cutbeam.shell.openExternal(
                        `https://x.com/intent/tweet?url=${shareEncoded}`,
                      )
                    }
                    className="h-8 px-2.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-zinc-200 text-[11.5px] font-medium transition-colors"
                    title="X"
                  >
                    X
                  </button>
                </div>
              )}
            </>
          )}

          <button
            type="button"
            onClick={onDismissResult}
            className="h-8 w-8 rounded-xl text-zinc-500 hover:text-zinc-200 hover:bg-white/[0.07] flex items-center justify-center transition-colors"
            title={t.close}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    );
  }

  const qualityOptions = ALL_QUALITIES.filter((q) => {
    if (!q.height) return true;
    if (!formatsReady || availableQualities.length === 0) return true;
    return availableQualities.some((h) => h >= q.height!);
  });

  const activeQualityLabel = ALL_QUALITIES.find((q) => q.id === quality)?.label || quality;

  const activeFormat: ClipFormat = mode === 'full' && format === 'gif' ? 'mp4' : format;
  const formats: Array<{ id: ClipFormat; label: string }> =
    mode === 'full'
      ? [
          { id: 'mp4', label: 'MP4' },
          { id: 'mp3', label: 'MP3' },
        ]
      : [
          { id: 'mp4', label: 'MP4' },
          { id: 'mp3', label: 'MP3' },
          { id: 'gif', label: 'GIF' },
        ];

  const maxAvailHeight = availableQualities[0];

  const resolveHeightForQuality = (qId: ClipQuality): number | undefined => {
    const targetCap = ALL_QUALITIES.find((q) => q.id === qId)?.height;
    if (!targetCap) return maxAvailHeight;
    const matched = availableQualities.find((h) => h <= targetCap);
    return matched ?? availableQualities[availableQualities.length - 1];
  };

  const estimateBytes = (qId: ClipQuality): number | null => {
    const dur = mode === 'full' ? Math.max(1, videoDuration) : Math.max(1, clipDuration);

    if (activeFormat === 'mp3') {
      return Math.round(dur * 24_000) + 18_000;
    }

    if (activeFormat === 'gif') {
      return Math.round(dur * (aspect === 'vertical' ? 500_000 : 750_000));
    }

    const h = resolveHeightForQuality(qId);
    const fullBytes = h ? qualitySizes[h] : undefined;
    if (!fullBytes || fullBytes <= 0) return null;

    if (mode === 'full') {
      return fullBytes;
    }

    const totalDur = Math.max(1, videoDuration);
    const ratio = Math.min(1, dur / totalDur);
    const approxAudioFull = Math.min(fullBytes * 0.45, totalDur * 16_000);
    const approxVideoFull = Math.max(0, fullBytes - approxAudioFull);
    const aspectFactor = aspect === 'vertical' ? 0.92 : 0.85;
    const audioPart = mute ? 0 : dur * 16_000;
    const rawEst = Math.max(
      40_000,
      Math.round(approxVideoFull * ratio * aspectFactor + audioPart),
    );

    if (discordCompress) {
      return Math.min(rawEst, Math.round(9.4 * 1024 * 1024));
    }
    return rawEst;
  };

  const getSizeHint = (q: { id: ClipQuality; height?: number }): string | null => {
    const bytes = estimateBytes(q.id);
    return bytes && bytes > 0 ? `~${formatBytes(bytes)}` : null;
  };

  const currentEstimatedSize = estimateBytes(quality);
  const activeSubtitle = subtitles.find((s) => s.lang === subtitleLang) || null;

  return (
    <div className="w-full glass-panel rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-2.5 shrink-0">
      {/* Left: Format, Quality, Aspect, Mute, <10MB, CC, Size Badge */}
      <div className="flex items-center gap-1.5 flex-wrap">
        {/* Format Segmented Control */}
        <div className="flex items-center p-0.5 rounded-xl bg-white/[0.04] border border-white/[0.07]">
          {formats.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => onChangeFormat(f.id)}
              className={`h-8 px-2.5 rounded-[9px] text-[12px] font-medium transition-all ${
                activeFormat === f.id
                  ? 'bg-white/[0.12] text-white shadow-sm'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {/* Sleek Quality Popover Selector */}
        {activeFormat === 'mp4' && (
          <div className="relative" ref={qualityMenuRef}>
            <button
              type="button"
              onClick={() => {
                setSubMenuOpen(false);
                setQualityMenuOpen((v) => !v);
              }}
              className={`h-9 px-2.5 rounded-xl border flex items-center gap-1.5 text-[12px] font-medium transition-all ${
                qualityMenuOpen
                  ? 'bg-white/[0.13] border-white/[0.2] text-white'
                  : 'bg-white/[0.04] hover:bg-white/[0.09] border-white/[0.08] text-zinc-200'
              }`}
            >
              <span className="font-mono">{activeQualityLabel}</span>
              <ChevronDown
                className={`w-3.5 h-3.5 text-zinc-400 transition-transform ${
                  qualityMenuOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {qualityMenuOpen && (
              <div className="absolute left-0 bottom-full mb-2 w-[176px] rounded-2xl bg-[#131317]/[0.98] backdrop-blur-2xl border border-white/[0.11] shadow-[0_20px_50px_-12px_rgba(0,0,0,0.92)] p-1.5 z-50 animate-slide-up">
                {qualityOptions.map((q) => {
                  const selected = quality === q.id;
                  const sizeHint = getSizeHint(q);
                  return (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => {
                        onChangeQuality(q.id);
                        setQualityMenuOpen(false);
                      }}
                      className={`w-full h-8.5 py-1.5 px-2.5 rounded-xl flex items-center justify-between text-[12.5px] transition-colors ${
                        selected
                          ? 'bg-[#ff3b5c]/20 text-[#ff8fa2] font-semibold'
                          : 'text-zinc-300 hover:bg-white/[0.07] hover:text-white'
                      }`}
                    >
                      <span className="font-mono">{q.label}</span>
                      <div className="flex items-center gap-1.5">
                        {sizeHint && (
                          <span className="text-[10.5px] font-mono text-zinc-500">
                            {sizeHint}
                          </span>
                        )}
                        {selected && <Check className="w-3.5 h-3.5" />}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Clip Mode: 16:9 / 9:16 Aspect Toggle */}
        {mode === 'clip' && activeFormat !== 'mp3' && (
          <button
            type="button"
            onClick={() => onChangeAspect(aspect === 'original' ? 'vertical' : 'original')}
            className={`h-9 px-2.5 rounded-xl border flex items-center gap-1.5 text-[12px] font-medium transition-all ${
              aspect === 'vertical'
                ? 'bg-[#ff3b5c]/15 border-[#ff3b5c]/40 text-[#ff8fa2]'
                : 'bg-white/[0.04] border-white/[0.07] text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.07]'
            }`}
            title={aspect === 'vertical' ? '9:16' : '16:9'}
          >
            {aspect === 'vertical' ? (
              <>
                <RectangleVertical className="w-3.5 h-3.5" />
                <span>9:16</span>
              </>
            ) : (
              <>
                <RectangleHorizontal className="w-3.5 h-3.5" />
                <span>16:9</span>
              </>
            )}
          </button>
        )}

        {/* Clip Mode (MP4): Mute Toggle */}
        {mode === 'clip' && activeFormat === 'mp4' && (
          <button
            type="button"
            onClick={onToggleMute}
            className={`h-9 w-9 rounded-xl border flex items-center justify-center transition-all ${
              mute
                ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                : 'bg-white/[0.04] border-white/[0.07] text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.08]'
            }`}
            title={t.muteClip}
            aria-label={t.muteClip}
          >
            {mute ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
          </button>
        )}

        {/* Clip Mode (MP4): Discord <10 MB Compress Toggle */}
        {mode === 'clip' && activeFormat === 'mp4' && (
          <button
            type="button"
            onClick={onToggleDiscordCompress}
            className={`h-9 px-2.5 rounded-xl border flex items-center gap-1 text-[11.5px] font-mono font-medium transition-all ${
              discordCompress
                ? 'bg-indigo-500/20 border-indigo-400/45 text-indigo-300'
                : 'bg-white/[0.04] border-white/[0.07] text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.08]'
            }`}
            title={t.discordCompact}
          >
            <Minimize2 className="w-3 h-3" />
            <span>&lt;10MB</span>
          </button>
        )}

        {/* Clip Mode (MP4/GIF): Optional Burn-in Subtitles (only when video has subtitles) */}
        {mode === 'clip' && activeFormat !== 'mp3' && subtitles.length > 0 && (
          <div className="relative" ref={subMenuRef}>
            <button
              type="button"
              onClick={() => {
                setQualityMenuOpen(false);
                setSubMenuOpen((v) => !v);
              }}
              className={`h-9 px-2.5 rounded-xl border flex items-center gap-1 text-[11.5px] font-medium transition-all ${
                activeSubtitle
                  ? 'bg-[#ff3b5c]/15 border-[#ff3b5c]/40 text-[#ff8fa2]'
                  : 'bg-white/[0.04] border-white/[0.07] text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.08]'
              }`}
              title={t.subtitlesLabel}
            >
              <Subtitles className="w-3.5 h-3.5" />
              <span className="uppercase font-mono text-[11px]">
                {activeSubtitle ? activeSubtitle.lang.split('-')[0] : 'CC'}
              </span>
            </button>

            {subMenuOpen && (
              <div className="absolute left-0 bottom-full mb-2 w-[196px] max-h-[240px] overflow-y-auto rounded-2xl bg-[#131317]/[0.98] backdrop-blur-2xl border border-white/[0.11] shadow-[0_20px_50px_-12px_rgba(0,0,0,0.92)] p-1.5 z-50 animate-slide-up">
                <button
                  type="button"
                  onClick={() => {
                    onChangeSubtitleLang(null);
                    setSubMenuOpen(false);
                  }}
                  className={`w-full py-1.5 px-2.5 rounded-xl flex items-center justify-between text-[12px] transition-colors ${
                    !subtitleLang
                      ? 'bg-white/[0.1] text-white font-medium'
                      : 'text-zinc-400 hover:bg-white/[0.06] hover:text-white'
                  }`}
                >
                  <span>{t.subtitlesOff}</span>
                  {!subtitleLang && <Check className="w-3.5 h-3.5" />}
                </button>
                <div className="h-px bg-white/[0.06] my-1 mx-1.5" />
                {subtitles.map((sub) => {
                  const selected = subtitleLang === sub.lang;
                  return (
                    <button
                      key={sub.lang}
                      type="button"
                      onClick={() => {
                        onChangeSubtitleLang(sub.lang);
                        setSubMenuOpen(false);
                      }}
                      className={`w-full py-1.5 px-2.5 rounded-xl flex items-center justify-between gap-2 text-[12px] transition-colors ${
                        selected
                          ? 'bg-[#ff3b5c]/20 text-[#ff8fa2] font-medium'
                          : 'text-zinc-300 hover:bg-white/[0.06] hover:text-white'
                      }`}
                    >
                      <span className="truncate">{sub.label}</span>
                      {selected && <Check className="w-3.5 h-3.5 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Full Video Mode: Remembered Save Folder Pill */}
        {mode === 'full' && (
          <button
            type="button"
            onClick={onPickFullVideoDir}
            className="h-9 px-3 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] flex items-center gap-2 text-[12px] text-zinc-300 hover:text-white transition-colors max-w-[200px]"
            title={fullVideoOutputDir || t.changeSaveFolder}
          >
            <FolderOpen className="w-3.5 h-3.5 text-[#ff6b81] shrink-0" />
            <span className="truncate">
              {fullVideoOutputDir ? getFolderShortName(fullVideoOutputDir) : t.chooseSaveFolder}
            </span>
          </button>
        )}

        {/* Live Estimated File Size Badge */}
        <div
          className="h-9 px-2.5 rounded-xl bg-white/[0.03] border border-white/[0.07] flex items-center gap-1.5 text-[12px] font-mono tabular-nums text-zinc-400"
          title={currentEstimatedSize ? `~${formatBytes(currentEstimatedSize)}` : t.loadingQualities}
        >
          <HardDrive className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
          <span className={currentEstimatedSize ? 'text-zinc-200 font-medium' : 'text-zinc-500'}>
            {currentEstimatedSize
              ? `${discordCompress && mode === 'clip' && activeFormat === 'mp4' ? '≤' : '~'}${formatBytes(currentEstimatedSize)}`
              : '...'}
          </span>
        </div>
      </div>

      {/* Right: Actions */}
      {mode === 'full' ? (
        <button
          type="button"
          onClick={onDownloadFull}
          className="h-10 px-5 rounded-xl bg-[#ff3b5c] hover:bg-[#ff5270] active:scale-[0.98] text-white text-[13.5px] font-semibold flex items-center gap-2 shadow-[0_8px_24px_-6px_rgba(255,59,92,0.7)] transition-all shrink-0"
        >
          <Download className="w-4 h-4" />
          <span>{t.downloadFullVideo}</span>
        </button>
      ) : (
        <div className="flex items-center gap-2 relative shrink-0">
          <button
            type="button"
            onClick={onDownload}
            className="h-10 px-4.5 px-4 rounded-xl bg-[#ff3b5c] hover:bg-[#ff5270] active:scale-[0.98] text-white text-[13.5px] font-semibold flex items-center gap-2 shadow-[0_8px_24px_-6px_rgba(255,59,92,0.7)] transition-all"
          >
            <Download className="w-4 h-4" />
            <span>{t.download}</span>
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setShareMenuOpen((v) => !v)}
              className={`h-10 px-3.5 rounded-xl border text-[13.5px] font-medium flex items-center gap-1.5 active:scale-[0.98] transition-all ${
                shareMenuOpen
                  ? 'bg-white/[0.14] border-white/[0.2] text-white'
                  : 'bg-white/[0.07] hover:bg-white/[0.12] border-white/[0.1] text-zinc-100'
              }`}
            >
              <Share2 className="w-4 h-4" />
              <span>{t.share}</span>
              <ChevronDown
                className={`w-3.5 h-3.5 text-zinc-400 transition-transform ${
                  shareMenuOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            <ShareMenu
              t={t}
              open={shareMenuOpen}
              onClose={() => setShareMenuOpen(false)}
              uploadHost={uploadHost}
              onChangeUploadHost={onChangeUploadHost}
              hasDiscordWebhook={hasDiscordWebhook}
              onShareUpload={onShareUpload}
              onShareCopyFile={onShareCopyFile}
              onShareDiscord={onShareDiscord}
              onCopyTimestampLink={onCopyTimestampLink}
            />
          </div>
        </div>
      )}
    </div>
  );
};
