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

const tr: Translations = {
  pastePlaceholder: 'YouTube linkini yapıştır...',
  pasteBtn: 'Yapıştır',
  openClipboardLink: 'Panodaki videoyu aç',
  dropLinkHint: 'YouTube linkini buraya bırak',
  loadingVideo: 'Video yükleniyor...',
  enginePreparing: 'Motor hazırlanıyor',
  invalidUrl: 'Geçerli bir YouTube linki girin',
  newLink: 'Yeni link',
  modeClip: 'Klip',
  modeFullVideo: 'Tam Video',
  start: 'Başlangıç',
  end: 'Bitiş',
  duration: 'Süre',
  setToCurrent: 'Şu anki saniye',
  loopSelection: 'Aralığı döngüye al',
  previewClip: 'Aralığı oynat',
  download: 'İndir',
  downloadFullVideo: 'Videoyu İndir',
  chooseSaveFolder: 'Klasör seç...',
  changeSaveFolder: 'İndirme klasörünü değiştir',
  share: 'Paylaş',
  cancel: 'İptal',
  stagePreparing: 'Hazırlanıyor...',
  stageDownloading: 'İndiriliyor...',
  stageProcessing: 'İşleniyor...',
  stageUploading: 'İzleme linki oluşturuluyor...',
  clipSaved: 'Klip kaydedildi',
  videoSaved: 'Video kaydedildi',
  linkReady: 'İzleme linki kopyalandı',
  copiedFile: 'Dosya panoya kopyalandı (Ctrl+V)',
  copiedLink: 'Link kopyalandı',
  sentDiscord: 'Discord’a gönderildi',
  openFolder: 'Klasörde aç',
  playClip: 'Oynat',
  copyFile: 'Panoya kopyala',
  createLink: 'İzleme linki al',
  copyLink: 'Linki kopyala',
  watchPage: 'İzle',
  shareUploadLink: 'İzleme Linki Oluştur',
  shareUploadSub: 'Klibi izlenebilir video sayfasına yükler ve linki kopyalar',
  shareCopyFile: 'Dosyayı Panoya Kopyala',
  shareCopyFileSub: 'Discord, WhatsApp veya Telegram’a Ctrl+V ile yapıştır',
  shareDiscord: 'Discord’a Gönder',
  shareDiscordSub: 'Webhook kanalına doğrudan yükle',
  shareDiscordSetup: 'Ayarlardan Webhook ekle',
  shareTimestamp: 'YouTube Zamanlı Linki',
  shareTimestampSub: 'İndirmeden başlangıç saniyesini kopyala',
  hostVidey: 'Videy (İzleme)',
  hostGofile: 'Gofile (Oynatıcı)',
  hostLitterbox72: 'Litterbox 72s',
  hostLitterbox24: 'Litterbox 24s',
  hostCatbox: 'Catbox (Kalıcı)',
  historyTitle: 'Son Klipler',
  historyShort: 'Geçmiş',
  historyEmpty: 'Henüz kayıt yok',
  clearAll: 'Temizle',
  settingsTitle: 'Ayarlar',
  clipFolder: 'Klip Kayıt Klasörü',
  fullVideoFolder: 'Tam Video Kayıt Klasörü',
  notSelectedYet: 'İlk indirmede sorulur',
  chooseFolder: 'Değiştir',
  openDir: 'Aç',
  defaultQuality: 'Varsayılan Kalite',
  defaultUploadHost: 'Paylaşım Sitesi',
  discordWebhook: 'Discord Webhook URL',
  discordPlaceholder: 'https://discord.com/api/webhooks/...',
  cookieBrowser: 'Tarayıcı Çerezi (Yaş / Kısıtlı Videolar)',
  cookieBrowserOff: 'Kapalı',
  autoClipboard: 'Panodaki YouTube linkini otomatik algıla',
  openAfterDownload: 'İndirme bitince klasörü aç',
  engineSection: 'İndirme Motoru (yt-dlp)',
  updateEngine: 'Güncelle',
  updatingEngine: 'Güncelleniyor...',
  checkUpdate: 'Güncelleme kontrolü',
  upToDate: 'Uygulama güncel',
  updateAvailable: 'Yeni sürüm',
  ready: 'Hazır',
  close: 'Kapat',
  verticalHint: '9:16 Dikey',
  previewLoading: 'Önizleme hazırlanıyor...',
  previewUnavailable: 'Önizleme akışı yok — süre aralığını seçip klip alabilirsiniz',
  loadingQualities: 'Kaliteler yükleniyor...',
  fullVideoBadge: 'Tam',
  muteClip: 'Sessiz klip (sesi kaldır)',
  discordCompact: 'Discord (<10 MB sıkıştır)',
  subtitlesLabel: 'Altyazı göm (CC)',
  subtitlesOff: 'Kapalı',
  renameFileHint: 'Kaydedilecek dosya adını düzenle',
};

const en: Translations = {
  pastePlaceholder: 'Paste a YouTube link...',
  pasteBtn: 'Paste',
  openClipboardLink: 'Open link from clipboard',
  dropLinkHint: 'Drop YouTube link here',
  loadingVideo: 'Loading video...',
  enginePreparing: 'Preparing engine',
  invalidUrl: 'Enter a valid YouTube link',
  newLink: 'New link',
  modeClip: 'Clip',
  modeFullVideo: 'Full Video',
  start: 'Start',
  end: 'End',
  duration: 'Length',
  setToCurrent: 'Set to current time',
  loopSelection: 'Loop selection',
  previewClip: 'Preview selection',
  download: 'Download',
  downloadFullVideo: 'Download Video',
  chooseSaveFolder: 'Pick folder...',
  changeSaveFolder: 'Change download folder',
  share: 'Share',
  cancel: 'Cancel',
  stagePreparing: 'Preparing...',
  stageDownloading: 'Downloading...',
  stageProcessing: 'Processing...',
  stageUploading: 'Creating watch link...',
  clipSaved: 'Clip saved',
  videoSaved: 'Video saved',
  linkReady: 'Watch link copied',
  copiedFile: 'File copied to clipboard (Ctrl+V)',
  copiedLink: 'Link copied',
  sentDiscord: 'Sent to Discord',
  openFolder: 'Show in folder',
  playClip: 'Play',
  copyFile: 'Copy file',
  createLink: 'Get watch link',
  copyLink: 'Copy link',
  watchPage: 'Watch',
  shareUploadLink: 'Create Watch Link',
  shareUploadSub: 'Uploads clip to a watchable video page and copies the URL',
  shareCopyFile: 'Copy File to Clipboard',
  shareCopyFileSub: 'Paste directly into Discord, WhatsApp, or Telegram',
  shareDiscord: 'Send to Discord',
  shareDiscordSub: 'Upload straight to your webhook channel',
  shareDiscordSetup: 'Add Webhook in Settings',
  shareTimestamp: 'YouTube Timestamp Link',
  shareTimestampSub: 'Copy start-time link without rendering',
  hostVidey: 'Videy (Watch)',
  hostGofile: 'Gofile (Player)',
  hostLitterbox72: 'Litterbox 72h',
  hostLitterbox24: 'Litterbox 24h',
  hostCatbox: 'Catbox (Perm)',
  historyTitle: 'Recent',
  historyShort: 'Recent',
  historyEmpty: 'No downloads yet',
  clearAll: 'Clear',
  settingsTitle: 'Settings',
  clipFolder: 'Clip Save Folder',
  fullVideoFolder: 'Full Video Save Folder',
  notSelectedYet: 'Asked on first download',
  chooseFolder: 'Change',
  openDir: 'Open',
  defaultQuality: 'Default Quality',
  defaultUploadHost: 'Watch / Share Host',
  discordWebhook: 'Discord Webhook URL',
  discordPlaceholder: 'https://discord.com/api/webhooks/...',
  cookieBrowser: 'Browser Cookies (Age / Restricted Videos)',
  cookieBrowserOff: 'Off',
  autoClipboard: 'Auto-detect YouTube links in clipboard',
  openAfterDownload: 'Reveal folder after download',
  engineSection: 'Clip Engine (yt-dlp)',
  updateEngine: 'Update',
  updatingEngine: 'Updating...',
  checkUpdate: 'Check for updates',
  upToDate: 'Up to date',
  updateAvailable: 'Update',
  ready: 'Ready',
  close: 'Close',
  verticalHint: '9:16 Vertical',
  previewLoading: 'Preparing preview...',
  previewUnavailable: 'Preview stream unavailable — set timestamps below to clip',
  loadingQualities: 'Loading qualities...',
  fullVideoBadge: 'Full',
  muteClip: 'Mute audio',
  discordCompact: 'Discord (<10 MB compress)',
  subtitlesLabel: 'Burn-in subtitles (CC)',
  subtitlesOff: 'Off',
  renameFileHint: 'Edit output file name',
};

export const translations: Record<AppLanguage, Translations> = { tr, en };
