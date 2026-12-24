export type ClipFormat = 'mp4' | 'mp3' | 'gif';
export type ClipQuality = 'best' | '1080' | '720' | '480' | '360' | '240' | '144';
export type ClipAspect = 'original' | 'vertical';
export type ShareHost = 'videy' | 'gofile' | 'litterbox-72h' | 'litterbox-24h' | 'catbox' | 'discord';
export type DefaultUploadHost = 'videy' | 'gofile' | 'litterbox-72h' | 'litterbox-24h' | 'catbox';
export type AppLanguage =
  | 'tr'
  | 'en'
  | 'es'
  | 'pt'
  | 'de'
  | 'fr'
  | 'it'
  | 'nl'
  | 'pl'
  | 'ru'
  | 'uk'
  | 'ar'
  | 'hi'
  | 'id'
  | 'vi'
  | 'th'
  | 'ja'
  | 'ko'
  | 'zh'
  | 'zh-TW';
export type CookieBrowser = 'none' | 'chrome' | 'edge' | 'firefox' | 'brave' | 'opera';

export interface VideoChapter {
  title: string;
  startTime: number;
  endTime: number;
}

export interface StoryboardFragment {
  url: string;
  duration: number;
}

export interface VideoStoryboard {
  width: number;
  height: number;
  rows: number;
  cols: number;
  fragments: StoryboardFragment[];
}

export interface SubtitleTrack {
  lang: string;
  label: string;
  url: string;
  isAuto: boolean;
}

export interface VideoInfo {
  id: string;
  url: string;
  platform: string;
  isVertical: boolean;
  title: string;
  channel: string;
  duration: number;
  thumbnail: string;
  previewUrl: string | null;
  previewAudioUrl?: string | null;
  availableQualities: number[];
  qualitySizes: Record<number, number>;
  chapters: VideoChapter[];
  storyboard: VideoStoryboard | null;
  subtitles: SubtitleTrack[];
  formatsReady: boolean;
}

export interface VideoFormatsUpdate {
  videoId: string;
  availableQualities: number[];
  qualitySizes: Record<number, number>;
  previewUrl?: string | null;
  previewAudioUrl?: string | null;
  chapters?: VideoChapter[];
  storyboard?: VideoStoryboard | null;
  subtitles?: SubtitleTrack[];
  formatsReady: boolean;
}

export interface ClipRequest {
  url: string;
  videoId: string;
  platform?: string;
  title: string;
  channel?: string;
  customFileName?: string;
  thumbnail: string;
  startTime: number;
  endTime: number;
  format: ClipFormat;
  quality: ClipQuality;
  aspect: ClipAspect;
  mute?: boolean;
  discordCompress?: boolean;
  subtitleLang?: string | null;
  outputDir?: string;
}

export interface FullVideoRequest {
  url: string;
  videoId: string;
  platform?: string;
  title: string;
  channel?: string;
  customFileName?: string;
  thumbnail?: string;
  duration: number;
  format: 'mp4' | 'mp3';
  quality: ClipQuality;
  outputDir: string;
}

export interface ClipProgress {
  jobId: string;
  stage: 'preparing' | 'downloading' | 'processing' | 'uploading' | 'done' | 'error' | 'cancelled';
  percent: number;
  speed?: string;
  eta?: string;
  message?: string;
}

export interface ClipRecord {
  id: string;
  filePath: string;
  fileName: string;
  sizeBytes: number;
  duration: number;
  format: ClipFormat;
  title: string;
  videoId: string;
  thumbnail: string;
  startTime: number;
  endTime: number;
  createdAt: number;
  shareUrl?: string;
  shareHost?: ShareHost;
  isFullVideo?: boolean;
}

export interface ShareResult {
  success: boolean;
  shareUrl?: string;
  host: ShareHost;
  copiedToClipboard?: boolean;
  message?: string;
}

export interface EngineStatus {
  ytdlpReady: boolean;
  ytdlpVersion: string | null;
  ffmpegReady: boolean;
  downloading: boolean;
  downloadPercent: number;
  error?: string;
}

export type UpdateStatus =
  | 'idle'
  | 'checking'
  | 'available'
  | 'downloading'
  | 'ready'
  | 'up-to-date'
  | 'error';

export interface UpdateInfo {
  status: UpdateStatus;
  currentVersion: string;
  latestVersion: string;
  releaseUrl: string;
  hasUpdate: boolean;
  assetName?: string | null;
  assetSize?: number | null;
  downloadUrl?: string | null;
  canAutoInstall?: boolean;
  downloadPercent?: number;
  downloadedPath?: string | null;
  error?: string | null;
}

export interface AppSettings {
  language: AppLanguage;
  outputDir: string;
  fullVideoOutputDir: string;
  defaultQuality: ClipQuality;
  defaultShareHost: DefaultUploadHost;
  discordWebhookUrl: string;
  cookieBrowser: CookieBrowser;
  autoDetectClipboard: boolean;
  openFolderAfterDownload: boolean;
}
