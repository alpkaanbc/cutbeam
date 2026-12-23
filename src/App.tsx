import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Film, Link2, Loader2, Scissors, X } from 'lucide-react';
import type {
  AppSettings,
  ClipAspect,
  ClipFormat,
  ClipProgress,
  ClipQuality,
  ClipRecord,
  DefaultUploadHost,
  EngineStatus,
  ShareHost,
  VideoInfo,
} from '../electron/types';
import { translations } from './i18n/translations';
import { ActionDock, type StudioMode } from './components/ActionDock';
import { HistoryDrawer } from './components/HistoryDrawer';
import { RangeTimeline } from './components/RangeTimeline';
import { SettingsModal } from './components/SettingsModal';
import { TitleBar } from './components/TitleBar';
import { UrlStage } from './components/UrlStage';
import { VideoPreview } from './components/VideoPreview';
import { buildTimestampLink, extractYouTubeUrl } from './utils/time';

const DEFAULT_SETTINGS: AppSettings = {
  language: 'tr',
  outputDir: '',
  fullVideoOutputDir: '',
  defaultQuality: '1080',
  defaultShareHost: 'videy',
  discordWebhookUrl: '',
  autoDetectClipboard: true,
  openFolderAfterDownload: false,
};

export default function App() {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [history, setHistory] = useState<ClipRecord[]>([]);
  const [engineStatus, setEngineStatus] = useState<EngineStatus | null>(null);
  const [isMaximized, setIsMaximized] = useState(false);

  const [urlInput, setUrlInput] = useState('');
  const [clipboardSuggestion, setClipboardSuggestion] = useState<string | null>(null);
  const [loadingVideo, setLoadingVideo] = useState(false);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [video, setVideo] = useState<VideoInfo | null>(null);

  // Studio mode: Clip vs Full Video
  const [mode, setMode] = useState<StudioMode>('clip');

  // Playback & range state
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [startTime, setStartTime] = useState(0);
  const [endTime, setEndTime] = useState(15);
  const [isPlaying, setIsPlaying] = useState(false);
  const [loopSelection, setLoopSelection] = useState(true);

  // Export options
  const [format, setFormat] = useState<ClipFormat>('mp4');
  const [quality, setQuality] = useState<ClipQuality>('1080');
  const [aspect, setAspect] = useState<ClipAspect>('original');

  // Job progress & results + zero-reencode reuse cache
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<ClipProgress | null>(null);
  const activeJobIdRef = useRef<string | null>(null);
  const [lastResult, setLastResult] = useState<ClipRecord | null>(null);
  const [lastNotice, setLastNotice] = useState<string | null>(null);
  const cachedClipRef = useRef<{ signature: string; record: ClipRecord } | null>(null);

  // Floating toast & overlays
  const [toast, setToast] = useState<{ text: string; tone?: 'normal' | 'error' } | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const t = translations[settings.language];

  const showToast = useCallback((text: string, tone: 'normal' | 'error' = 'normal') => {
    setToast({ text, tone });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  // Hydrate initial state & subscribe to main-process events
  useEffect(() => {
    let mounted = true;

    Promise.all([
      window.cutbeam.settings.get(),
      window.cutbeam.history.get(),
      window.cutbeam.engine.getStatus(),
      window.cutbeam.window.isMaximized(),
    ]).then(([s, h, e, max]) => {
      if (!mounted) return;
      setSettings(s);
      setQuality(s.defaultQuality);
      setHistory(h);
      setEngineStatus(e);
      setIsMaximized(max);
    });

    const offMax = window.cutbeam.window.onMaximizedChange(setIsMaximized);
    const offEngine = window.cutbeam.engine.onStatusChange(setEngineStatus);
    const offProgress = window.cutbeam.clip.onProgress((p) => {
      activeJobIdRef.current = p.jobId;
      setProgress(p);
    });
    const offFormats = window.cutbeam.video.onFormatsReady((update) => {
      setVideo((prev) => {
        if (!prev || prev.id !== update.videoId) return prev;
        return {
          ...prev,
          availableQualities:
            update.availableQualities.length > 0
              ? update.availableQualities
              : prev.availableQualities,
          qualitySizes: update.qualitySizes || prev.qualitySizes,
          previewUrl:
            update.previewUrl !== undefined ? update.previewUrl : prev.previewUrl,
          chapters:
            update.chapters && update.chapters.length > 0 ? update.chapters : prev.chapters,
          formatsReady: update.formatsReady,
        };
      });
    });

    return () => {
      mounted = false;
      offMax();
      offEngine();
      offProgress();
      offFormats();
    };
  }, []);

  // Auto-detect YouTube URL on clipboard when window focuses (landing screen)
  const checkClipboard = useCallback(async () => {
    if (!settings.autoDetectClipboard || video || loadingVideo) return;
    try {
      const text = await window.cutbeam.clipboard.readText();
      const found = extractYouTubeUrl(text);
      if (found && found !== urlInput) {
        setClipboardSuggestion(found);
      }
    } catch {
      // ignore
    }
  }, [settings.autoDetectClipboard, video, loadingVideo, urlInput]);

  useEffect(() => {
    checkClipboard();
    window.addEventListener('focus', checkClipboard);
    return () => window.removeEventListener('focus', checkClipboard);
  }, [checkClipboard]);

  const handleUpdateSettings = useCallback(async (patch: Partial<AppSettings>) => {
    const next = await window.cutbeam.settings.update(patch);
    setSettings(next);
    return next;
  }, []);

  const handleLoadUrl = useCallback(
    async (rawUrl: string) => {
      const valid = extractYouTubeUrl(rawUrl);
      if (!valid) {
        setVideoError(t.invalidUrl);
        return;
      }

      setVideoError(null);
      setLoadingVideo(true);
      setLastResult(null);
      setLastNotice(null);
      setClipboardSuggestion(null);
      cachedClipRef.current = null;

      try {
        const info = await window.cutbeam.video.fetch(valid);
        setVideo(info);
        setUrlInput(info.url);
        setCurrentTime(0);
        setStartTime(0);
        setEndTime(Math.min(info.duration, Math.max(10, Math.min(30, info.duration))));
        setIsPlaying(false);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setVideoError(msg.replace(/^Error:\s*/i, '').slice(0, 140));
      } finally {
        setLoadingVideo(false);
      }
    },
    [t.invalidUrl],
  );

  const seekTo = useCallback((sec: number) => {
    const el = videoRef.current;
    setCurrentTime(sec);
    if (el && Number.isFinite(sec)) {
      el.currentTime = sec;
    }
  }, []);

  const togglePlay = useCallback(() => {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) {
      if (mode === 'clip' && loopSelection && (el.currentTime < startTime || el.currentTime >= endTime)) {
        el.currentTime = startTime;
      }
      el.play().catch(() => {});
    } else {
      el.pause();
    }
  }, [mode, loopSelection, startTime, endTime]);

  const previewClip = useCallback(() => {
    const el = videoRef.current;
    if (!el) return;
    el.currentTime = startTime;
    setCurrentTime(startTime);
    el.play().catch(() => {});
  }, [startTime]);

  const handleRangeChange = useCallback(
    (nextStart: number, nextEnd: number) => {
      setStartTime(nextStart);
      setEndTime(nextEnd);
      if (lastResult) {
        setLastResult(null);
        setLastNotice(null);
      }
    },
    [lastResult],
  );

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT');

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v' && !isTyping && !settingsOpen) {
        window.cutbeam.clipboard.readText().then((txt) => {
          const valid = extractYouTubeUrl(txt);
          if (valid && !busy) {
            setUrlInput(valid);
            handleLoadUrl(valid);
          }
        });
        return;
      }

      if (!video || isTyping || settingsOpen || historyOpen) return;

      if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        const step = e.shiftKey ? 5 : 1;
        seekTo(Math.max(0, currentTime - step));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        const step = e.shiftKey ? 5 : 1;
        seekTo(Math.min(video.duration, currentTime + step));
      } else if (mode === 'clip' && e.key.toLowerCase() === 'i') {
        e.preventDefault();
        const now = Math.floor(currentTime);
        if (now < endTime) handleRangeChange(Math.max(0, now), endTime);
      } else if (mode === 'clip' && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        const now = Math.ceil(currentTime);
        if (now > startTime) handleRangeChange(startTime, Math.min(video.duration, now));
      } else if (mode === 'clip' && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        setLoopSelection((v) => !v);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    video,
    mode,
    busy,
    settingsOpen,
    historyOpen,
    currentTime,
    startTime,
    endTime,
    togglePlay,
    seekTo,
    handleRangeChange,
    handleLoadUrl,
  ]);

  // Core clip runner (with instant zero-reencode reuse if the same clip was just rendered!)
  const runClipAndThen = useCallback(
    async (
      actionMode: 'download' | 'upload' | 'copy-file' | 'discord',
      shareHostOverride?: ShareHost,
    ) => {
      if (!video || busy) return;

      videoRef.current?.pause();
      setBusy(true);
      setLastResult(null);
      setLastNotice(null);

      const sig = `${video.id}|${startTime}|${endTime}|${format}|${quality}|${aspect}`;
      const canReuse =
        actionMode !== 'download' &&
        cachedClipRef.current &&
        cachedClipRef.current.signature === sig;

      try {
        let record: ClipRecord;
        if (canReuse && cachedClipRef.current) {
          record = cachedClipRef.current.record;
        } else {
          setProgress({ jobId: '', stage: 'preparing', percent: 5 });
          record = await window.cutbeam.clip.create({
            url: video.url,
            videoId: video.id,
            title: video.title,
            thumbnail: video.thumbnail,
            startTime,
            endTime,
            format,
            quality,
            aspect,
          });
          cachedClipRef.current = { signature: sig, record };
        }

        let finalRecord = record;

        if (actionMode === 'upload' || actionMode === 'discord') {
          setProgress({ jobId: record.id, stage: 'uploading', percent: 90 });
          const host: ShareHost =
            actionMode === 'discord' ? 'discord' : shareHostOverride || settings.defaultShareHost;
          const shareRes = await window.cutbeam.share.upload({
            filePath: record.filePath,
            host,
            recordId: record.id,
            caption: `${video.title} (${format.toUpperCase()})`,
          });

          if (shareRes.shareUrl) {
            finalRecord = { ...record, shareUrl: shareRes.shareUrl, shareHost: shareRes.host };
            cachedClipRef.current = { signature: sig, record: finalRecord };
          }
          setLastNotice(actionMode === 'discord' ? t.sentDiscord : t.linkReady);
          showToast(actionMode === 'discord' ? t.sentDiscord : t.linkReady);
        } else if (actionMode === 'copy-file') {
          await window.cutbeam.share.copyFile(record.filePath);
          setLastNotice(t.copiedFile);
          showToast(t.copiedFile);
        } else {
          setLastNotice(t.clipSaved);
          showToast(t.clipSaved);
        }

        setLastResult(finalRecord);
        const updatedHistory = await window.cutbeam.history.get();
        setHistory(updatedHistory);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (!msg.includes('CANCELLED')) {
          showToast(msg.replace(/^Error:\s*/i, '').slice(0, 140), 'error');
        }
      } finally {
        setBusy(false);
        setProgress(null);
        activeJobIdRef.current = null;
      }
    },
    [
      video,
      busy,
      startTime,
      endTime,
      format,
      quality,
      aspect,
      settings.defaultShareHost,
      t,
      showToast,
    ],
  );

  // Pick & remember Full Video folder
  const handlePickFullVideoDir = useCallback(async (): Promise<string | null> => {
    const picked = await window.cutbeam.dialog.pickDir(
      settings.fullVideoOutputDir || settings.outputDir,
    );
    if (picked) {
      await handleUpdateSettings({ fullVideoOutputDir: picked });
      return picked;
    }
    return null;
  }, [settings.fullVideoOutputDir, settings.outputDir, handleUpdateSettings]);

  // Full Video Download (prompts for folder once, then remembers forever; NO share)
  const handleDownloadFullVideo = useCallback(async () => {
    if (!video || busy) return;

    let targetDir = settings.fullVideoOutputDir;
    if (!targetDir) {
      const picked = await handlePickFullVideoDir();
      if (!picked) return; // User cancelled folder picker
      targetDir = picked;
    }

    videoRef.current?.pause();
    setBusy(true);
    setLastResult(null);
    setLastNotice(null);
    setProgress({ jobId: '', stage: 'preparing', percent: 4 });

    try {
      const fullFormat: 'mp4' | 'mp3' = format === 'mp3' ? 'mp3' : 'mp4';
      const record = await window.cutbeam.video.downloadFull({
        url: video.url,
        videoId: video.id,
        title: video.title,
        thumbnail: video.thumbnail,
        duration: video.duration,
        format: fullFormat,
        quality,
        outputDir: targetDir,
      });

      setLastResult(record);
      setLastNotice(t.videoSaved);
      showToast(t.videoSaved);
      const updatedHistory = await window.cutbeam.history.get();
      setHistory(updatedHistory);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (!msg.includes('CANCELLED')) {
        showToast(msg.replace(/^Error:\s*/i, '').slice(0, 140), 'error');
      }
    } finally {
      setBusy(false);
      setProgress(null);
      activeJobIdRef.current = null;
    }
  }, [
    video,
    busy,
    settings.fullVideoOutputDir,
    handlePickFullVideoDir,
    format,
    quality,
    t.videoSaved,
    showToast,
  ]);

  const handleCancel = useCallback(async () => {
    if (activeJobIdRef.current) {
      await window.cutbeam.clip.cancel(activeJobIdRef.current);
    }
  }, []);

  const handleUploadExisting = useCallback(
    async (record: ClipRecord) => {
      if (busy) return;
      setBusy(true);
      setProgress({ jobId: record.id, stage: 'uploading', percent: 65 });
      try {
        const res = await window.cutbeam.share.upload({
          filePath: record.filePath,
          host: settings.defaultShareHost,
          recordId: record.id,
        });
        const updatedHistory = await window.cutbeam.history.get();
        setHistory(updatedHistory);
        if (lastResult?.id === record.id && res.shareUrl) {
          setLastResult({ ...record, shareUrl: res.shareUrl, shareHost: res.host });
          setLastNotice(t.linkReady);
        }
        showToast(t.linkReady);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        showToast(msg.replace(/^Error:\s*/i, '').slice(0, 120), 'error');
      } finally {
        setBusy(false);
        setProgress(null);
      }
    },
    [busy, settings.defaultShareHost, lastResult, t.linkReady, showToast],
  );

  const handleCopyExistingFile = useCallback(
    async (record: ClipRecord) => {
      try {
        await window.cutbeam.share.copyFile(record.filePath);
        showToast(t.copiedFile);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        showToast(msg, 'error');
      }
    },
    [t.copiedFile, showToast],
  );

  const handleCopyLink = useCallback(
    async (url: string) => {
      await window.cutbeam.clipboard.writeText(url);
      showToast(t.copiedLink);
    },
    [t.copiedLink, showToast],
  );

  const handleCopyTimestampLink = useCallback(async () => {
    if (!video) return;
    const url = buildTimestampLink(video.id, startTime);
    await window.cutbeam.clipboard.writeText(url);
    showToast(t.copiedLink);
  }, [video, startTime, t.copiedLink, showToast]);

  const handleShareDiscord = useCallback(() => {
    if (!settings.discordWebhookUrl) {
      setSettingsOpen(true);
      return;
    }
    runClipAndThen('discord', 'discord');
  }, [settings.discordWebhookUrl, runClipAndThen]);

  const resetToHome = () => {
    if (busy) return;
    setVideo(null);
    setUrlInput('');
    setVideoError(null);
    setLastResult(null);
    setLastNotice(null);
    cachedClipRef.current = null;
  };

  const handleSwitchMode = (nextMode: StudioMode) => {
    if (busy) return;
    setMode(nextMode);
    setLastResult(null);
    setLastNotice(null);
    if (nextMode === 'full' && format === 'gif') {
      setFormat('mp4');
    }
  };

  return (
    <div className="h-screen w-screen flex flex-col bg-[#09090b] ambient-glow overflow-hidden relative">
      <TitleBar
        t={t}
        language={settings.language}
        onSelectLanguage={(lang) => handleUpdateSettings({ language: lang })}
        historyCount={history.length}
        onOpenHistory={() => setHistoryOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
        onGoHome={resetToHome}
        showHomeClick={Boolean(video) && !busy}
        engineStatus={engineStatus}
        isMaximized={isMaximized}
      />

      {!video ? (
        <UrlStage
          t={t}
          inputValue={urlInput}
          onInputChange={(val) => {
            setUrlInput(val);
            if (videoError) setVideoError(null);
          }}
          onSubmitUrl={handleLoadUrl}
          loading={loadingVideo}
          error={videoError}
          clipboardSuggestion={clipboardSuggestion}
          onDismissClipboard={() => setClipboardSuggestion(null)}
        />
      ) : (
        <main className="flex-1 min-h-0 flex flex-col gap-3 px-4 py-3.5 max-w-[1060px] w-full mx-auto animate-fade-in">
          {/* Compact Top Bar: Back, Title, Mode Switch (Klip / Tam Video), Quick Link */}
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={resetToHome}
              disabled={busy}
              className="h-9 w-9 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.07] flex items-center justify-center text-zinc-400 hover:text-zinc-100 transition-colors shrink-0 disabled:opacity-40"
              title={t.newLink}
            >
              <ArrowLeft className="w-4 h-4" />
            </button>

            <div className="flex-1 min-w-0">
              <div className="text-[13.5px] font-medium text-zinc-100 truncate leading-tight">
                {video.title}
              </div>
              <div className="text-[11.5px] text-zinc-500 truncate mt-0.5">{video.channel}</div>
            </div>

            {/* Clean Mode Switcher: Klip vs Tam Video */}
            <div className="flex items-center h-9 p-0.5 rounded-xl bg-white/[0.04] border border-white/[0.08] shrink-0">
              <button
                type="button"
                onClick={() => handleSwitchMode('clip')}
                disabled={busy}
                className={`h-7.5 py-1 px-3 rounded-[9px] text-[12px] font-medium flex items-center gap-1.5 transition-all ${
                  mode === 'clip'
                    ? 'bg-[#ff3b5c] text-white shadow-sm'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                <Scissors className="w-3.5 h-3.5" />
                <span>{t.modeClip}</span>
              </button>
              <button
                type="button"
                onClick={() => handleSwitchMode('full')}
                disabled={busy}
                className={`h-7.5 py-1 px-3 rounded-[9px] text-[12px] font-medium flex items-center gap-1.5 transition-all ${
                  mode === 'full'
                    ? 'bg-[#ff3b5c] text-white shadow-sm'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                <Film className="w-3.5 h-3.5" />
                <span>{t.modeFullVideo}</span>
              </button>
            </div>

            {/* Subtle Quick Link Paste Box */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!busy && !loadingVideo) handleLoadUrl(urlInput);
              }}
              className="hidden md:flex items-center gap-1.5 h-9 px-2.5 rounded-xl bg-white/[0.03] border border-white/[0.07] focus-within:border-[#ff3b5c]/50 w-[200px] transition-colors shrink-0"
            >
              {loadingVideo ? (
                <Loader2 className="w-3.5 h-3.5 text-[#ff3b5c] animate-spin shrink-0" />
              ) : (
                <Link2 className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
              )}
              <input
                type="text"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                onPaste={(e) => {
                  const pasted = e.clipboardData.getData('text');
                  const valid = extractYouTubeUrl(pasted);
                  if (valid && !busy) {
                    e.preventDefault();
                    setUrlInput(valid);
                    handleLoadUrl(valid);
                  }
                }}
                onFocus={(e) => e.currentTarget.select()}
                placeholder={t.pastePlaceholder}
                disabled={busy || loadingVideo}
                spellCheck={false}
                className="flex-1 min-w-0 bg-transparent text-[11.5px] font-mono text-zinc-400 focus:text-zinc-100 outline-none"
              />
              {urlInput && !busy && (
                <button
                  type="button"
                  onClick={() => setUrlInput('')}
                  className="text-zinc-600 hover:text-zinc-300"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </form>
          </div>

          {/* Ad-Free Interactive Video Player */}
          <VideoPreview
            t={t}
            video={video}
            videoRef={videoRef}
            currentTime={currentTime}
            startTime={startTime}
            endTime={endTime}
            isPlaying={isPlaying}
            loopSelection={mode === 'clip' && loopSelection}
            aspect={mode === 'clip' ? aspect : 'original'}
            format={format}
            onTogglePlay={togglePlay}
            onToggleLoop={() => setLoopSelection((v) => !v)}
            onTimeUpdate={setCurrentTime}
            onPlayingChange={setIsPlaying}
          />

          {/* Interactive Range Timeline (Only in Clip Mode) */}
          {mode === 'clip' && (
            <RangeTimeline
              t={t}
              duration={video.duration}
              currentTime={currentTime}
              startTime={startTime}
              endTime={endTime}
              loopSelection={loopSelection}
              chapters={video.chapters}
              onChangeRange={handleRangeChange}
              onSeek={seekTo}
              onPreviewClip={previewClip}
              onToggleLoop={() => setLoopSelection((v) => !v)}
            />
          )}

          {/* Minimal Action Dock */}
          <ActionDock
            t={t}
            mode={mode}
            format={format}
            quality={quality}
            aspect={aspect}
            availableQualities={video.availableQualities}
            qualitySizes={video.qualitySizes}
            videoDuration={video.duration}
            clipDuration={Math.max(1, endTime - startTime)}
            formatsReady={video.formatsReady}
            fullVideoOutputDir={settings.fullVideoOutputDir}
            onPickFullVideoDir={handlePickFullVideoDir}
            onChangeFormat={setFormat}
            onChangeQuality={setQuality}
            onChangeAspect={setAspect}
            busy={busy}
            progress={progress}
            lastResult={lastResult}
            lastNotice={lastNotice}
            onDismissResult={() => {
              setLastResult(null);
              setLastNotice(null);
            }}
            onDownload={() => runClipAndThen('download')}
            onDownloadFull={handleDownloadFullVideo}
            onCancel={handleCancel}
            uploadHost={settings.defaultShareHost}
            onChangeUploadHost={(host: DefaultUploadHost) =>
              handleUpdateSettings({ defaultShareHost: host })
            }
            hasDiscordWebhook={Boolean(settings.discordWebhookUrl)}
            onShareUpload={(host) => runClipAndThen('upload', host)}
            onShareCopyFile={() => runClipAndThen('copy-file')}
            onShareDiscord={handleShareDiscord}
            onCopyTimestampLink={handleCopyTimestampLink}
            onUploadExisting={handleUploadExisting}
            onCopyExistingFile={handleCopyExistingFile}
            onCopyExistingLink={handleCopyLink}
          />
        </main>
      )}

      {/* Floating Minimal Toast */}
      {toast && (
        <div
          className={`fixed bottom-5 left-1/2 -translate-x-1/2 px-4 py-2 rounded-full text-[12.5px] font-medium shadow-2xl border backdrop-blur-xl z-50 animate-slide-up ${
            toast.tone === 'error'
              ? 'bg-red-950/90 border-red-500/35 text-red-200'
              : 'bg-zinc-900/95 border-white/[0.12] text-zinc-100'
          }`}
        >
          {toast.text}
        </div>
      )}

      {/* Recent Clips Drawer */}
      <HistoryDrawer
        t={t}
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        records={history}
        onCopyFile={handleCopyExistingFile}
        onUpload={(rec) => {
          setHistoryOpen(false);
          handleUploadExisting(rec);
        }}
        onCopyLink={handleCopyLink}
        onRemove={async (id) => {
          const next = await window.cutbeam.history.remove(id);
          setHistory(next);
        }}
        onClearAll={async () => {
          const next = await window.cutbeam.history.clear();
          setHistory(next);
        }}
      />

      {/* Minimal Settings Modal */}
      <SettingsModal
        t={t}
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        engineStatus={engineStatus}
        onUpdateSettings={handleUpdateSettings}
        onUpdateEngine={async () => {
          const next = await window.cutbeam.engine.ensure(true);
          setEngineStatus(next);
          showToast(`yt-dlp ${next.ytdlpVersion || t.ready}`);
        }}
      />
    </div>
  );
}
