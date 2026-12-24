import React, { useState } from 'react';
import { ArrowUpRight, Check, Download, FolderOpen, Loader2, RefreshCw, RotateCw, X } from 'lucide-react';
import type {
  AppSettings,
  ClipQuality,
  CookieBrowser,
  DefaultUploadHost,
  EngineStatus,
  UpdateInfo,
} from '../../electron/types';
import type { Translations } from '../i18n/translations';

interface SettingsModalProps {
  t: Translations;
  open: boolean;
  onClose: () => void;
  settings: AppSettings;
  appVersion: string;
  updateInfo: UpdateInfo | null;
  engineStatus: EngineStatus | null;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onUpdateEngine: () => Promise<void>;
  onCheckUpdate: () => Promise<void>;
  onDownloadUpdate: () => void;
  onInstallUpdate: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  t,
  open,
  onClose,
  settings,
  appVersion,
  updateInfo,
  engineStatus,
  onUpdateSettings,
  onUpdateEngine,
  onCheckUpdate,
  onDownloadUpdate,
  onInstallUpdate,
}) => {
  const [updatingEngine, setUpdatingEngine] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);

  if (!open) return null;

  const handlePickClipFolder = async () => {
    const picked = await window.cutbeam.dialog.pickDir(settings.outputDir);
    if (picked) {
      onUpdateSettings({ outputDir: picked });
    }
  };

  const handlePickFullVideoFolder = async () => {
    const picked = await window.cutbeam.dialog.pickDir(
      settings.fullVideoOutputDir || settings.outputDir,
    );
    if (picked) {
      onUpdateSettings({ fullVideoOutputDir: picked });
    }
  };

  const handleUpdateEngine = async () => {
    setUpdatingEngine(true);
    try {
      await onUpdateEngine();
    } finally {
      setUpdatingEngine(false);
    }
  };

  const handleCheckUpdate = async () => {
    setCheckingUpdate(true);
    try {
      await onCheckUpdate();
    } finally {
      setCheckingUpdate(false);
    }
  };

  const qualities: Array<{ id: ClipQuality; label: string }> = [
    { id: 'best', label: 'Max' },
    { id: '1080', label: '1080p' },
    { id: '720', label: '720p' },
    { id: '480', label: '480p' },
    { id: '360', label: '360p' },
    { id: '240', label: '240p' },
    { id: '144', label: '144p' },
  ];

  const hosts: Array<{ id: DefaultUploadHost; label: string }> = [
    { id: 'videy', label: t.hostVidey },
    { id: 'gofile', label: t.hostGofile },
    { id: 'litterbox-72h', label: t.hostLitterbox72 },
    { id: 'litterbox-24h', label: t.hostLitterbox24 },
    { id: 'catbox', label: t.hostCatbox },
  ];

  const browsers: Array<{ id: CookieBrowser; label: string }> = [
    { id: 'none', label: t.cookieBrowserOff },
    { id: 'chrome', label: 'Chrome' },
    { id: 'edge', label: 'Edge' },
    { id: 'firefox', label: 'Firefox' },
    { id: 'brave', label: 'Brave' },
    { id: 'opera', label: 'Opera' },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 animate-fade-in">
      <div className="absolute inset-0 bg-black/65 backdrop-blur-sm" onClick={onClose} />

      <div className="relative w-full max-w-[490px] rounded-2xl bg-[#121216] border border-white/[0.1] shadow-2xl overflow-hidden animate-slide-up">
        <div className="h-13 px-5 py-3.5 flex items-center justify-between border-b border-white/[0.06]">
          <h2 className="text-[15px] font-semibold text-zinc-100">{t.settingsTitle}</h2>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/[0.07] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[80vh] overflow-y-auto">
          {/* Clip Save Directory */}
          <div className="space-y-1.5">
            <label className="text-[11.5px] font-medium text-zinc-400">{t.clipFolder}</label>
            <div className="flex items-center gap-2">
              <div className="flex-1 min-w-0 h-9 px-3 rounded-xl bg-white/[0.04] border border-white/[0.07] flex items-center text-[12px] font-mono text-zinc-300 truncate">
                {settings.outputDir}
              </div>
              <button
                type="button"
                onClick={handlePickClipFolder}
                className="h-9 px-3 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] text-[12px] font-medium text-zinc-200 transition-colors shrink-0"
              >
                {t.chooseFolder}
              </button>
              <button
                type="button"
                onClick={() => window.cutbeam.shell.openOutputDir(settings.outputDir)}
                className="h-9 w-9 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] text-zinc-300 flex items-center justify-center transition-colors shrink-0"
                title={t.openDir}
              >
                <FolderOpen className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Full Video Save Directory */}
          <div className="space-y-1.5">
            <label className="text-[11.5px] font-medium text-zinc-400">{t.fullVideoFolder}</label>
            <div className="flex items-center gap-2">
              <div className="flex-1 min-w-0 h-9 px-3 rounded-xl bg-white/[0.04] border border-white/[0.07] flex items-center text-[12px] font-mono text-zinc-400 truncate">
                {settings.fullVideoOutputDir || t.notSelectedYet}
              </div>
              <button
                type="button"
                onClick={handlePickFullVideoFolder}
                className="h-9 px-3 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] text-[12px] font-medium text-zinc-200 transition-colors shrink-0"
              >
                {t.chooseFolder}
              </button>
              {settings.fullVideoOutputDir && (
                <button
                  type="button"
                  onClick={() => window.cutbeam.shell.openOutputDir(settings.fullVideoOutputDir)}
                  className="h-9 w-9 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] text-zinc-300 flex items-center justify-center transition-colors shrink-0"
                  title={t.openDir}
                >
                  <FolderOpen className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* Default Quality & Host */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-[11.5px] font-medium text-zinc-400">
                {t.defaultQuality}
              </label>
              <select
                value={settings.defaultQuality}
                onChange={(e) =>
                  onUpdateSettings({ defaultQuality: e.target.value as ClipQuality })
                }
                className="w-full h-9 px-3 rounded-xl bg-[#1a1a20] border border-white/[0.08] text-[12.5px] text-zinc-200 outline-none focus:border-[#ff3b5c]/60"
              >
                {qualities.map((q) => (
                  <option key={q.id} value={q.id}>
                    {q.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-[11.5px] font-medium text-zinc-400">
                {t.defaultUploadHost}
              </label>
              <select
                value={settings.defaultShareHost}
                onChange={(e) =>
                  onUpdateSettings({ defaultShareHost: e.target.value as DefaultUploadHost })
                }
                className="w-full h-9 px-3 rounded-xl bg-[#1a1a20] border border-white/[0.08] text-[12.5px] text-zinc-200 outline-none focus:border-[#ff3b5c]/60"
              >
                {hosts.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Browser Cookies (Age / Restricted Videos) */}
          <div className="space-y-1.5">
            <label className="text-[11.5px] font-medium text-zinc-400">{t.cookieBrowser}</label>
            <select
              value={settings.cookieBrowser}
              onChange={(e) =>
                onUpdateSettings({ cookieBrowser: e.target.value as CookieBrowser })
              }
              className="w-full h-9 px-3 rounded-xl bg-[#1a1a20] border border-white/[0.08] text-[12.5px] text-zinc-200 outline-none focus:border-[#ff3b5c]/60"
            >
              {browsers.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.label}
                </option>
              ))}
            </select>
          </div>

          {/* Discord Webhook */}
          <div className="space-y-1.5">
            <label className="text-[11.5px] font-medium text-zinc-400">
              {t.discordWebhook}
            </label>
            <input
              type="text"
              value={settings.discordWebhookUrl}
              onChange={(e) => onUpdateSettings({ discordWebhookUrl: e.target.value.trim() })}
              placeholder={t.discordPlaceholder}
              spellCheck={false}
              className="w-full h-9 px-3 rounded-xl bg-white/[0.04] border border-white/[0.08] focus:border-[#ff3b5c]/60 text-[12px] font-mono text-zinc-200 placeholder:text-zinc-600 outline-none transition-colors"
            />
          </div>

          {/* Toggles */}
          <div className="space-y-2 pt-1">
            <label className="flex items-center justify-between gap-3 cursor-pointer py-1">
              <span className="text-[12.5px] text-zinc-300">{t.autoClipboard}</span>
              <input
                type="checkbox"
                checked={settings.autoDetectClipboard}
                onChange={(e) => onUpdateSettings({ autoDetectClipboard: e.target.checked })}
                className="w-4 h-4 accent-[#ff3b5c] rounded cursor-pointer"
              />
            </label>

            <label className="flex items-center justify-between gap-3 cursor-pointer py-1">
              <span className="text-[12.5px] text-zinc-300">{t.openAfterDownload}</span>
              <input
                type="checkbox"
                checked={settings.openFolderAfterDownload}
                onChange={(e) => onUpdateSettings({ openFolderAfterDownload: e.target.checked })}
                className="w-4 h-4 accent-[#ff3b5c] rounded cursor-pointer"
              />
            </label>
          </div>

          {/* Engine & App Version Footer */}
          <div className="pt-3 border-t border-white/[0.06] space-y-2.5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-[12.5px] font-medium text-zinc-200">{t.engineSection}</div>
                <div className="text-[11px] font-mono text-zinc-500 flex items-center gap-1.5 mt-0.5">
                  {engineStatus?.ytdlpReady && <Check className="w-3 h-3 text-emerald-400" />}
                  <span>
                    {engineStatus?.ytdlpVersion || (engineStatus?.ytdlpReady ? t.ready : '...')}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={handleUpdateEngine}
                disabled={updatingEngine || engineStatus?.downloading}
                className="h-8 px-3 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] text-[12px] font-medium text-zinc-200 flex items-center gap-1.5 transition-colors disabled:opacity-50"
              >
                {updatingEngine || engineStatus?.downloading ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>{t.updatingEngine}</span>
                  </>
                ) : (
                  <>
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>{t.updateEngine}</span>
                  </>
                )}
              </button>
            </div>

            <div className="flex items-center justify-between gap-3 pt-1">
              <span className="text-[11.5px] font-mono text-zinc-500">Cutbeam v{appVersion}</span>
              {updateInfo?.hasUpdate ? (
                <div className="flex items-center gap-1.5">
                  {updateInfo.status === 'ready' ? (
                    <button
                      type="button"
                      onClick={onInstallUpdate}
                      className="h-7.5 py-1 px-2.5 rounded-lg bg-gradient-to-r from-[#ff3b5c] to-[#ff6b4a] hover:brightness-110 text-[11.5px] font-semibold text-white flex items-center gap-1.5 transition-all"
                    >
                      <RotateCw className="w-3 h-3" />
                      <span>{t.restartToUpdate}</span>
                    </button>
                  ) : updateInfo.status === 'downloading' ? (
                    <span className="h-7.5 py-1 px-2.5 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-[11.5px] font-mono text-emerald-300 flex items-center gap-1.5">
                      <Loader2 className="w-3 h-3 animate-spin" />
                      <span>
                        {t.updateDownloading} {updateInfo.downloadPercent ?? 0}%
                      </span>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={onDownloadUpdate}
                      className="h-7.5 py-1 px-2.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-[11.5px] font-medium text-emerald-300 flex items-center gap-1.5 transition-colors"
                    >
                      <Download className="w-3 h-3" />
                      <span>
                        {t.updateAvailable} v{updateInfo.latestVersion}
                      </span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => window.cutbeam.shell.openExternal(updateInfo.releaseUrl)}
                    className="h-7 w-7 rounded-lg bg-white/[0.05] hover:bg-white/[0.11] text-zinc-400 hover:text-zinc-100 flex items-center justify-center transition-colors"
                    title="GitHub Releases"
                    aria-label="GitHub Releases"
                  >
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={handleCheckUpdate}
                  disabled={checkingUpdate || updateInfo?.status === 'checking'}
                  className="h-7 px-2.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] text-[11.5px] text-zinc-400 hover:text-zinc-200 flex items-center gap-1.5 transition-colors disabled:opacity-50"
                >
                  {(checkingUpdate || updateInfo?.status === 'checking') && (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  )}
                  <span>{t.checkUpdate}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
