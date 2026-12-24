import type { AppLanguage } from '../../electron/types';

export interface Translations {
  pastePlaceholder: string;
  pasteBtn: string;
  openClipboardLink: string;
  dropLinkHint: string;
  loadingVideo: string;
  enginePreparing: string;
  invalidUrl: string;
  newLink: string;
  modeClip: string;
  modeFullVideo: string;
  start: string;
  end: string;
  duration: string;
  setToCurrent: string;
  loopSelection: string;
  previewClip: string;
  download: string;
  downloadFullVideo: string;
  chooseSaveFolder: string;
  changeSaveFolder: string;
  share: string;
  cancel: string;
  stagePreparing: string;
  stageDownloading: string;
  stageProcessing: string;
  stageUploading: string;
  clipSaved: string;
  videoSaved: string;
  linkReady: string;
  copiedFile: string;
  copiedLink: string;
  sentDiscord: string;
  openFolder: string;
  playClip: string;
  copyFile: string;
  createLink: string;
  copyLink: string;
  watchPage: string;
  shareUploadLink: string;
  shareUploadSub: string;
  shareCopyFile: string;
  shareCopyFileSub: string;
  shareDiscord: string;
  shareDiscordSub: string;
  shareDiscordSetup: string;
  shareTimestamp: string;
  shareTimestampSub: string;
  hostVidey: string;
  hostGofile: string;
  hostLitterbox72: string;
  hostLitterbox24: string;
  hostCatbox: string;
  historyTitle: string;
  historyShort: string;
  historyEmpty: string;
  clearAll: string;
  settingsTitle: string;
  clipFolder: string;
  fullVideoFolder: string;
  notSelectedYet: string;
  chooseFolder: string;
  openDir: string;
  defaultQuality: string;
  defaultUploadHost: string;
  discordWebhook: string;
  discordPlaceholder: string;
  cookieBrowser: string;
  cookieBrowserOff: string;
  autoClipboard: string;
  openAfterDownload: string;
  engineSection: string;
  updateEngine: string;
  updatingEngine: string;
  checkUpdate: string;
  upToDate: string;
  updateAvailable: string;
  updateDownloading: string;
  restartToUpdate: string;
  updateFailed: string;
  ready: string;
  close: string;
  verticalHint: string;
  previewLoading: string;
  previewUnavailable: string;
  loadingQualities: string;
  fullVideoBadge: string;
  muteClip: string;
  discordCompact: string;
  subtitlesLabel: string;
  subtitlesOff: string;
  renameFileHint: string;
}

export interface LanguageOption {
  code: AppLanguage;
  short: string;
  nativeName: string;
  rtl?: boolean;
}

export const LANGUAGE_OPTIONS: LanguageOption[] = [
  { code: 'tr', short: 'TR', nativeName: 'Türkçe' },
  { code: 'en', short: 'EN', nativeName: 'English' },
  { code: 'es', short: 'ES', nativeName: 'Español' },
  { code: 'pt', short: 'PT', nativeName: 'Português' },
  { code: 'de', short: 'DE', nativeName: 'Deutsch' },
  { code: 'fr', short: 'FR', nativeName: 'Français' },
  { code: 'it', short: 'IT', nativeName: 'Italiano' },
  { code: 'nl', short: 'NL', nativeName: 'Nederlands' },
  { code: 'pl', short: 'PL', nativeName: 'Polski' },
  { code: 'ru', short: 'RU', nativeName: 'Русский' },
  { code: 'uk', short: 'UK', nativeName: 'Українська' },
  { code: 'ar', short: 'AR', nativeName: 'العربية', rtl: true },
  { code: 'hi', short: 'HI', nativeName: 'हिन्दी' },
  { code: 'id', short: 'ID', nativeName: 'Bahasa Indonesia' },
  { code: 'vi', short: 'VI', nativeName: 'Tiếng Việt' },
  { code: 'th', short: 'TH', nativeName: 'ไทย' },
  { code: 'ja', short: 'JA', nativeName: '日本語' },
  { code: 'ko', short: 'KO', nativeName: '한국어' },
  { code: 'zh', short: 'ZH', nativeName: '简体中文' },
  { code: 'zh-TW', short: '繁中', nativeName: '繁體中文' },
];
