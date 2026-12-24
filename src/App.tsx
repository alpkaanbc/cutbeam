import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Film, Link2, Loader2, Pencil, Scissors, X } from 'lucide-react';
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
  UpdateInfo,
  VideoInfo,
} from '../electron/types';
import { getLanguageOption, getTranslations } from './i18n/translations';
import { ActionDock, type StudioMode } from './components/ActionDock';
import { HistoryDrawer } from './components/HistoryDrawer';
import { RangeTimeline } from './components/RangeTimeline';
import { SettingsModal } from './components/SettingsModal';
import { TitleBar } from './components/TitleBar';
import { UrlStage } from './components/UrlStage';
import { VideoPreview } from './components/VideoPreview';
import { buildTimestampLink, extractClipboardVideoUrl, extractVideoUrl } from './utils/time';

const DEFAULT_SETTINGS: AppSettings = {
  language: 'tr',
  outputDir: '',
  fullVideoOutputDir: '',
  defaultQuality: '1080',
  defaultShareHost: 'videy',
  discordWebhookUrl: '',
  cookieBrowser: 'none',
  autoDetectClipboard: true,
  openFolderAfterDownload: false,
};

export default function App() {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [history, setHistory] = useState<ClipRecord[]>([]);
  const [engineStatus, setEngineStatus] = useState<EngineStatus | null>(null);
  const [appVersion, setAppVersion] = useState('1.0.0');
  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(null);
  const [isMaximized, setIsMaximized] = useState(false);

  const [urlInput, setUrlInput] = useState('');
  const [clipboardSuggestion, setClipboardSuggestion] = useState<string | null>(null);
  const [loadingVideo, setLoadingVideo] = useState(false);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [video, setVideo] = useState<VideoInfo | null>(null);

  // Drag & Drop YouTube URL state
  const [isDraggingLink, setIsDraggingLink] = useState(false);
  const dragDepthRef = useRef(0);

  // Studio mode & inline custom file name
  const [mode, setMode] = useState<StudioMode>('clip');
  const [customFileName, setCustomFileName] = useState('');
  const [editingTitle, setEditingTitle] = useState(false);

  // Playback & range state
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const pendingPlayRef = useRef<{ time: number; autoPlay: boolean } | null>(null);
  const hlsNonceRef = useRef(0);
  const [hlsOffset, setHlsOffset] = useState(0);
  const [hlsSrcOverride, setHlsSrcOverride] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [startTime, setStartTime] = useState(0);
  const [endTime, setEndTime] = useState(15);
  const [isPlaying, setIsPlaying] = useState(false);
  const [loopSelection, setLoopSelection] = useState(true);

  // Export options
  const [format, setFormat] = useState<ClipFormat>('mp4');
  const [quality, setQuality] = useState<ClipQuality>('1080');
  const [aspect, setAspect] = useState<ClipAspect>('original');
  const [mute, setMute] = useState(false);
  const [discordCompress, setDiscordCompress] = useState(false);
  const [subtitleLang, setSubtitleLang] = useState<string | null>(null);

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

  const t = getTranslations(settings.language);
  const langOption = getLanguageOption(settings.language);

  useEffect(() => {
    document.documentElement.lang = settings.language;
    document.documentElement.dir = langOption.rtl ? 'rtl' : 'ltr';
  }, [settings.language, langOption.rtl]);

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
      window.cutbeam.window.isMaximized(),
      window.cutbeam.app.getVersion(),
      window.cutbeam.app.getUpdateState(),
    ]).then(([s, h, max, ver, upd]) => {
      if (!mounted) return;
      setSettings(s);
      setQuality(s.defaultQuality);
      setHistory(h);
      setIsMaximized(max);
      setAppVersion(ver);
      if (upd.hasUpdate || upd.status !== 'idle') {
        setUpdateInfo(upd);
      }
    });

    window.cutbeam.engine.getStatus().then((e) => {
      if (mounted) setEngineStatus(e);
    });

    const offMax = window.cutbeam.window.onMaximizedChange(setIsMaximized);
    const offEngine = window.cutbeam.engine.onStatusChange(setEngineStatus);
    const offUpdate = window.cutbeam.app.onUpdateStatus(setUpdateInfo);
    const offProgress = window.cutbeam.clip.onProgress((p) => {
      activeJobIdRef.current = p.jobId;
      setProgress(p);
    });
    const offFormats = window.cutbeam.video.onFormatsReady((update) => {
      if (update.previewUrl && !update.previewUrl.includes('hls=1')) {
        setHlsOffset(0);
        setHlsSrcOverride(null);
      }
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
          previewAudioUrl:
            update.previewAudioUrl !== undefined ? update.previewAudioUrl : prev.previewAudioUrl,
          chapters:
            update.chapters && update.chapters.length > 0 ? update.chapters : prev.chapters,
          storyboard:
            update.storyboard !== undefined ? update.storyboard : prev.storyboard,
          subtitles:
            update.subtitles && update.subtitles.length > 0 ? update.subtitles : prev.subtitles,
          formatsReady: update.formatsReady,
        };
      });
    });

    return () => {
      mounted = false;
      offMax();
      offEngine();
      offUpdate();
      offProgress();
      offFormats();
    };
  }, []);

  // Auto-detect video URL on clipboard when window focuses (landing screen)
  const checkClipboard = useCallback(async () => {
    if (!settings.autoDetectClipboard || video || loadingVideo) return;
    try {
      const text = await window.cutbeam.clipboard.readText();
      const found = extractClipboardVideoUrl(text);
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
      const valid = extractVideoUrl(rawUrl);
      if (!valid) {
        setVideoError(t.invalidUrl);
        return;
      }

      setVideoError(null);
      setLoadingVideo(true);
      setLastResult(null);
      setLastNotice(null);
      setClipboardSuggestion(null);
      setCustomFileName('');
      setEditingTitle(false);
      setSubtitleLang(null);
      cachedClipRef.current = null;

      try {
        const info = await window.cutbeam.video.fetch(valid);
        const supportsClip = info.platform === 'YouTube';
        setVideo(info);
        setUrlInput(info.url);
        setCurrentTime(0);
        setStartTime(0);
        setEndTime(Math.min(info.duration, Math.max(10, Math.min(30, info.duration))));
        setIsPlaying(false);
        setHlsOffset(0);
        setHlsSrcOverride(null);
        pendingPlayRef.current = null;
        if (!supportsClip) {
          setMode('full');
          if (format === 'gif') setFormat('mp4');
          setQuality('best');
          setAspect('original');
        } else {
          setMode('clip');
          setQuality(settings.defaultQuality);
          if (info.isVertical) setAspect('original');
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setVideoError(
          msg
            .replace(/^Error invoking remote method '[^']+':\s*/i, '')
            .replace(/^Error:\s*/i, '')
            .slice(0, 150),
        );
      } finally {
        setLoadingVideo(false);
      }
    },
    [t.invalidUrl, format, settings.defaultQuality],
  );

  // Drag & Drop handlers for dropping YouTube URLs straight onto Cutbeam window
  const handleDragEnter = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (busy || loadingVideo) return;
    dragDepthRef.current += 1;
    setIsDraggingLink(true);
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDraggingLink(false);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragDepthRef.current = 0;
    setIsDraggingLink(false);
    if (busy || loadingVideo) return;

    const raw =
      e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain') || '';
    const firstLine = raw
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find((l) => l && !l.startsWith('#'));

    if (!firstLine) return;
    const valid = extractVideoUrl(firstLine);
    if (valid) {
      setUrlInput(valid);
      handleLoadUrl(valid);
    } else {
      showToast(t.invalidUrl, 'error');
    }
  };

  const isHlsPreview = Boolean(video?.previewUrl && video.previewUrl.includes('hls=1'));

  const reloadHlsAt = useCallback(
    (sec: number, autoPlay: boolean) => {
      if (!video?.previewUrl) return;
      const safeSec = Math.max(0, Math.floor(sec));
      hlsNonceRef.current += 1;
      setHlsOffset(safeSec);
      setCurrentTime(safeSec);
      pendingPlayRef.current = { time: safeSec, autoPlay };
      const sep = video.previewUrl.includes('?') ? '&' : '?';
      setHlsSrcOverride(`${video.previewUrl}${sep}start=${safeSec}&r=${hlsNonceRef.current}`);
    },
    [video?.previewUrl],
  );

  const seekTo = useCallback(
    (sec: number) => {
      const el = videoRef.current;
      if (!Number.isFinite(sec)) return;
      if (isHlsPreview) {
        reloadHlsAt(sec, Boolean(el && !el.paused));
        return;
      }
      setCurrentTime(sec);
      if (el) {
        if (el.readyState >= 1) {
          el.currentTime = sec;
        } else {
          pendingPlayRef.current = { time: sec, autoPlay: false };
        }
      } else {
        pendingPlayRef.current = { time: sec, autoPlay: false };
      }
    },
    [isHlsPreview, reloadHlsAt],
  );

  const playFrom = useCallback(
    (sec: number) => {
      const el = videoRef.current;
      if (!Number.isFinite(sec)) return;
      if (isHlsPreview) {
        reloadHlsAt(sec, true);
        return;
      }
      setCurrentTime(sec);
      if (el) {
        if (el.readyState >= 1) {
          pendingPlayRef.current = null;
          el.currentTime = sec;
          el.play().catch(() => {});
        } else {
          pendingPlayRef.current = { time: sec, autoPlay: true };
        }
      } else {
        pendingPlayRef.current = { time: sec, autoPlay: true };
      }
    },
    [isHlsPreview, reloadHlsAt],
  );

  const togglePlay = useCallback(() => {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) {
      const effectiveNow = isHlsPreview ? hlsOffset + el.currentTime : el.currentTime;
      if (
        mode === 'clip' &&
        effectiveNow >= endTime - 0.15 &&
        effectiveNow <= endTime + 0.5
      ) {
        if (isHlsPreview) {
          reloadHlsAt(startTime, true);
        } else {
          el.currentTime = startTime;
          setCurrentTime(startTime);
          el.play().catch(() => {});
        }
        return;
      }
      el.play().catch(() => {});
    } else {
      el.pause();
    }
  }, [mode, isHlsPreview, hlsOffset, startTime, endTime, reloadHlsAt]);

  const previewClip = useCallback(() => {
    const el = videoRef.current;
    if (el && !el.paused) {
      el.pause();
      return;
    }
    playFrom(startTime);
  }, [playFrom, startTime]);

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

  const handleRangeCommit = useCallback(
    (nextStart: number, nextEnd: number) => {
      setStartTime(nextStart);
      setEndTime(nextEnd);
      if (lastResult) {
        setLastResult(null);
        setLastNotice(null);
      }
      playFrom(nextStart);
    },
    [lastResult, playFrom],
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
          const valid = extractVideoUrl(txt);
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
        if (target && target.tagName === 'BUTTON') {
          target.blur();
        }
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
        if (now < endTime) handleRangeCommit(Math.max(0, now), endTime);
      } else if (mode === 'clip' && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        const now = Math.ceil(currentTime);
        if (now > startTime) handleRangeCommit(startTime, Math.min(video.duration, now));
      } else if (mode === 'clip' && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        setLoopSelection((v) => !v);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || !video || settingsOpen || historyOpen) return;
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT');
      if (!isTyping) {
        e.preventDefault();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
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
    handleRangeCommit,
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

      const sig = `${video.id}|${startTime}|${endTime}|${format}|${quality}|${aspect}|${mute}|${discordCompress}|${subtitleLang || ''}|${customFileName.trim()}`;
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
            platform: video.platform,
            title: video.title,
            channel: video.channel,
            customFileName: customFileName.trim() || undefined,
            thumbnail: video.thumbnail,
            startTime,
            endTime,
            format,
            quality,
            aspect,
            mute: format === 'mp4' ? mute : false,
            discordCompress: format === 'mp4' ? discordCompress : false,
            subtitleLang: format !== 'mp3' ? subtitleLang : null,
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
            caption: `${customFileName.trim() || video.title} (${format.toUpperCase()})`,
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
      mute,
      discordCompress,
      subtitleLang,
      customFileName,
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
      if (!picked) return;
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
        platform: video.platform,
        title: video.title,
        channel: video.channel,
        customFileName: customFileName.trim() || undefined,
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
    customFileName,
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
    const url = buildTimestampLink(video, startTime);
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
    setCustomFileName('');
    setEditingTitle(false);
    setSubtitleLang(null);
    setHlsOffset(0);
    setHlsSrcOverride(null);
    pendingPlayRef.current = null;
    cachedClipRef.current = null;
  };

  const handleSwitchMode = (nextMode: StudioMode) => {
    if (busy) return;
    if (nextMode === 'clip' && video && video.platform !== 'YouTube') return;
    setMode(nextMode);
    setLastResult(null);
    setLastNotice(null);
    if (nextMode === 'full' && format === 'gif') {
      setFormat('mp4');
    }
  };

  const handleDownloadUpdate = useCallback(async () => {
    const res = await window.cutbeam.app.downloadUpdate();
    setUpdateInfo(res);
    if (res.status === 'error') {
      showToast(t.updateFailed, 'error');
    }
  }, [showToast, t.updateFailed]);

  const handleCancelUpdateDownload = useCallback(async () => {
    await window.cutbeam.app.cancelUpdateDownload();
  }, []);

  const handleInstallUpdate = useCallback(async () => {
    await window.cutbeam.app.installUpdate();
  }, []);

  return (
    <div
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="h-screen w-screen flex flex-col bg-[#09090b] ambient-glow overflow-hidden relative"
    >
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
        updateInfo={updateInfo}
        onDownloadUpdate={handleDownloadUpdate}
        onCancelUpdateDownload={handleCancelUpdateDownload}
        onInstallUpdate={handleInstallUpdate}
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
        <main className="flex-1 min-h-0 flex flex-col gap-3 px-4 py-3.5 max-w-[1080px] w-full mx-auto animate-fade-in">
          {/* Compact Top Bar: Back, Inline-Editable Filename/Title, Mode Switch, Quick Link */}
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
              {editingTitle ? (
                <input
                  type="text"
                  value={customFileName}
                  onChange={(e) => setCustomFileName(e.target.value)}
                  onBlur={() => setEditingTitle(false)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      setEditingTitle(false);
                    } else if (e.key === 'Escape') {
                      setCustomFileName('');
                      setEditingTitle(false);
                    }
                  }}
                  placeholder={video.title}
                  autoFocus
                  className="w-full h-7 px-2 rounded-lg bg-white/[0.07] border border-[#ff3b5c]/60 text-[13.5px] font-medium text-zinc-100 outline-none select-text"
                />
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    if (busy) return;
                    if (!customFileName) setCustomFileName(video.title);
                    setEditingTitle(true);
                  }}
                  className="group flex items-center gap-1.5 max-w-full text-left rounded-md hover:text-white transition-colors"
                  title={t.renameFileHint}
                >
                  <span className="text-[13.5px] font-medium text-zinc-100 truncate leading-tight">
                    {customFileName.trim() || video.title}
                  </span>
                  <Pencil className="w-3 h-3 text-zinc-500 opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
                </button>
              )}
              <div className="text-[11.5px] text-zinc-500 truncate mt-0.5 flex items-center gap-1.5">
                <span className="text-zinc-400 font-medium shrink-0">{video.platform}</span>
                {video.channel && video.channel !== video.platform && (
                  <>
                    <span className="text-zinc-600">·</span>
                    <span className="truncate">{video.channel}</span>
                  </>
                )}
              </div>
            </div>

            {/* Clean Mode Switcher: Clip vs Full Video (YouTube only; social platforms go straight to Full Video) */}
            {video.platform === 'YouTube' && (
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
            )}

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
                  const valid = extractVideoUrl(pasted);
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
            pendingPlayRef={pendingPlayRef}
            hlsOffset={hlsOffset}
            hlsSrcOverride={hlsSrcOverride}
            isClipMode={mode === 'clip'}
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
            onHlsLoopRestart={() => reloadHlsAt(startTime, true)}
          />

          {/* Interactive Range Timeline (Only in Clip Mode) */}
          {mode === 'clip' && (
            <RangeTimeline
              t={t}
              duration={video.duration}
              currentTime={currentTime}
              startTime={startTime}
              endTime={endTime}
              isPlaying={isPlaying}
              loopSelection={loopSelection}
              isLiveSeekable={!isHlsPreview}
              chapters={video.chapters}
              storyboard={video.storyboard}
              onChangeRange={handleRangeChange}
              onCommitRange={handleRangeCommit}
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
            mute={mute}
            discordCompress={discordCompress}
            subtitleLang={subtitleLang}
            subtitles={video.subtitles}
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
            onToggleMute={() => setMute((v) => !v)}
            onToggleDiscordCompress={() => setDiscordCompress((v) => !v)}
            onChangeSubtitleLang={setSubtitleLang}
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

      {/* Drag & Drop Link Overlay (invisible until dragging a URL over window) */}
      {isDraggingLink && (
        <div className="pointer-events-none fixed inset-3 top-14 rounded-2xl bg-[#09090b]/85 backdrop-blur-md border-2 border-dashed border-[#ff3b5c] z-50 flex flex-col items-center justify-center gap-3 animate-fade-in">
          <span className="w-12 h-12 rounded-2xl bg-[#ff3b5c]/20 text-[#ff5b76] flex items-center justify-center">
            <Link2 className="w-6 h-6" />
          </span>
          <span className="text-[15px] font-medium text-white">{t.dropLinkHint}</span>
        </div>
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
          showToast(t.historyEmpty);
        }}
      />

      {/* Minimal Settings Modal */}
      <SettingsModal
        t={t}
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        appVersion={appVersion}
        updateInfo={updateInfo}
        engineStatus={engineStatus}
        onUpdateSettings={handleUpdateSettings}
        onUpdateEngine={async () => {
          const next = await window.cutbeam.engine.ensure(true);
          setEngineStatus(next);
          showToast(`yt-dlp ${next.ytdlpVersion || t.ready}`);
        }}
        onCheckUpdate={async () => {
          const info = await window.cutbeam.app.checkUpdate();
          setUpdateInfo(info);
          showToast(
            info.hasUpdate ? `${t.updateAvailable}: v${info.latestVersion}` : t.upToDate,
          );
        }}
        onDownloadUpdate={handleDownloadUpdate}
        onInstallUpdate={handleInstallUpdate}
      />
    </div>
  );
}
