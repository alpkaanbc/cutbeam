import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  Clock,
  Copy,
  Download,
  Globe,
  Loader2,
  Minus,
  RotateCw,
  Settings,
  Square,
  X,
} from 'lucide-react';
import type { AppLanguage, EngineStatus, UpdateInfo } from '../../electron/types';
import {
  getLanguageOption,
  LANGUAGE_OPTIONS,
  type Translations,
} from '../i18n/translations';

interface TitleBarProps {
  t: Translations;
  language: AppLanguage;
  onSelectLanguage: (lang: AppLanguage) => void;
  historyCount: number;
  onOpenHistory: () => void;
  onOpenSettings: () => void;
  onGoHome?: () => void;
  showHomeClick: boolean;
  engineStatus: EngineStatus | null;
  updateInfo: UpdateInfo | null;
  onDownloadUpdate: () => void;
  onCancelUpdateDownload: () => void;
  onInstallUpdate: () => void;
  isMaximized: boolean;
}

export const TitleBar: React.FC<TitleBarProps> = ({
  t,
  language,
  onSelectLanguage,
  historyCount,
  onOpenHistory,
  onOpenSettings,
  onGoHome,
  showHomeClick,
  engineStatus,
  updateInfo,
  onDownloadUpdate,
  onCancelUpdateDownload,
  onInstallUpdate,
  isMaximized,
}) => {
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const langMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!langMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (langMenuRef.current && !langMenuRef.current.contains(e.target as Node)) {
        setLangMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLangMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [langMenuOpen]);

  const currentLangOpt = getLanguageOption(language);

  return (
    <header
      dir="ltr"
      className="app-drag h-[52px] shrink-0 flex items-center justify-between px-4 border-b border-white/[0.06] bg-[#09090b]/85 backdrop-blur-md z-40"
    >
      {/* Left: Brand & Silent Status Badges */}
      <div className="flex items-center gap-3 app-no-drag">
        <button
          type="button"
          onClick={showHomeClick ? onGoHome : undefined}
          className={`flex items-center gap-2.5 rounded-xl px-2 py-1.5 transition-colors ${
            showHomeClick ? 'hover:bg-white/[0.06] cursor-pointer' : 'cursor-default'
          }`}
          title={showHomeClick ? t.newLink : 'Cutbeam'}
        >
          <span className="w-6 h-6 rounded-lg bg-gradient-to-br from-[#ff3b5c] to-[#ff6b4a] flex items-center justify-center shadow-[0_0_14px_rgba(255,59,92,0.45)]">
            <svg viewBox="0 0 24 24" className="w-4 h-4 text-white" fill="none">
              <path d="M8.5 6.8L17.2 12L8.5 17.2V6.8Z" fill="currentColor" />
              <path
                d="M4.5 5V19"
                stroke="currentColor"
                strokeWidth="2.3"
                strokeLinecap="round"
                opacity="0.75"
              />
            </svg>
          </span>
          <span className="text-[14.5px] font-semibold tracking-tight text-zinc-100">
            Cutbeam
          </span>
        </button>

        {engineStatus?.downloading && (
          <div className="flex items-center gap-2 px-3 py-1 rounded-full bg-white/[0.05] border border-white/[0.08] text-[12px] text-zinc-300">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#ff3b5c]" />
            <span>
              {t.enginePreparing}
              {engineStatus.downloadPercent > 0 ? ` %${engineStatus.downloadPercent}` : '...'}
            </span>
          </div>
        )}

        {updateInfo?.hasUpdate && updateInfo.status === 'ready' && (
          <button
            type="button"
            onClick={onInstallUpdate}
            data-testid="update-btn-restart"
            className="h-8 px-3 rounded-full bg-gradient-to-r from-[#ff3b5c] to-[#ff6b4a] hover:brightness-110 text-white text-[12px] font-semibold flex items-center gap-1.5 shadow-[0_0_16px_rgba(255,59,92,0.45)] transition-all active:scale-[0.98] animate-fade-in"
            title={`v${updateInfo.latestVersion}`}
          >
            <RotateCw className="w-3.5 h-3.5" />
            <span>{t.restartToUpdate}</span>
          </button>
        )}

        {updateInfo?.hasUpdate && updateInfo.status === 'downloading' && (
          <div
            data-testid="update-btn-downloading"
            className="relative h-8 pl-3 pr-1.5 rounded-full bg-emerald-500/12 border border-emerald-500/35 text-[12px] font-medium text-emerald-200 flex items-center gap-1.5 overflow-hidden animate-fade-in"
            title={`v${updateInfo.latestVersion}`}
          >
            <div
              style={{ width: `${Math.max(4, updateInfo.downloadPercent || 0)}%` }}
              className="absolute inset-y-0 left-0 bg-emerald-500/25 transition-all duration-200 pointer-events-none"
            />
            <Loader2 className="relative w-3.5 h-3.5 animate-spin text-emerald-300" />
            <span className="relative font-mono text-[11.5px] tabular-nums">
              {t.updateDownloading} {updateInfo.downloadPercent ?? 0}%
            </span>
            <button
              type="button"
              onClick={onCancelUpdateDownload}
              className="relative w-5 h-5 rounded-full hover:bg-white/15 flex items-center justify-center text-emerald-200/80 hover:text-white transition-colors"
              title={t.cancel}
              aria-label={t.cancel}
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        )}

        {updateInfo?.hasUpdate && updateInfo.status === 'error' && (
          <button
            type="button"
            onClick={() => window.cutbeam.shell.openExternal(updateInfo.releaseUrl)}
            data-testid="update-btn-error"
            className="h-8 px-3 rounded-full bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-[12px] font-medium text-amber-200 flex items-center gap-1.5 transition-colors animate-fade-in"
            title={updateInfo.error || updateInfo.releaseUrl}
          >
            <span>{t.updateFailed}</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        )}

        {updateInfo?.hasUpdate &&
          updateInfo.status !== 'ready' &&
          updateInfo.status !== 'downloading' &&
          updateInfo.status !== 'error' && (
            <button
              type="button"
              onClick={onDownloadUpdate}
              data-testid="update-btn-available"
              className="h-8 px-3 rounded-full bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-[12px] font-semibold text-emerald-300 hover:text-emerald-200 flex items-center gap-1.5 transition-all active:scale-[0.98] animate-fade-in"
              title={`${t.updateAvailable}: v${updateInfo.latestVersion}`}
            >
              {updateInfo.canAutoInstall ? (
                <Download className="w-3.5 h-3.5" />
              ) : (
                <ArrowUpRight className="w-3.5 h-3.5" />
              )}
              <span>{t.updateAvailable}</span>
              <span className="font-mono text-[11px] opacity-85">v{updateInfo.latestVersion}</span>
            </button>
          )}
      </div>

      {/* Right: Sleek Language Picker, Utility Pills & Window Controls */}
      <div className="flex items-center gap-2 app-no-drag">
        {/* Compact 20-Language Dropdown Picker */}
        <div className="relative" ref={langMenuRef}>
          <button
            type="button"
            onClick={() => setLangMenuOpen((v) => !v)}
            className={`h-9 px-3 rounded-xl border flex items-center gap-1.5 text-[12.5px] font-medium transition-colors ${
              langMenuOpen
                ? 'bg-white/[0.12] border-white/[0.18] text-white'
                : 'bg-white/[0.04] hover:bg-white/[0.09] border-white/[0.08] text-zinc-300 hover:text-white'
            }`}
            title={currentLangOpt.nativeName}
            aria-label="Language"
          >
            <Globe className="w-3.5 h-3.5 text-zinc-400" />
            <span className="font-mono text-[12px] font-semibold tracking-wide">
              {currentLangOpt.short}
            </span>
            <ChevronDown
              className={`w-3.5 h-3.5 text-zinc-400 transition-transform ${
                langMenuOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {langMenuOpen && (
            <div className="absolute right-0 top-full mt-2 w-[210px] max-h-[360px] overflow-y-auto rounded-2xl bg-[#131317]/[0.98] backdrop-blur-2xl border border-white/[0.11] shadow-[0_24px_60px_-14px_rgba(0,0,0,0.92)] p-1.5 z-50 animate-fade-in">
              {LANGUAGE_OPTIONS.map((opt) => {
                const selected = opt.code === language;
                return (
                  <button
                    key={opt.code}
                    type="button"
                    onClick={() => {
                      onSelectLanguage(opt.code);
                      setLangMenuOpen(false);
                    }}
                    className={`w-full py-1.5 px-2.5 rounded-xl flex items-center justify-between gap-2 text-[12.5px] transition-colors ${
                      selected
                        ? 'bg-[#ff3b5c]/20 text-[#ff8fa2] font-semibold'
                        : 'text-zinc-300 hover:bg-white/[0.07] hover:text-white'
                    }`}
                  >
                    <span className="truncate">{opt.nativeName}</span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="font-mono text-[10.5px] text-zinc-500 uppercase">
                        {opt.short}
                      </span>
                      {selected && <Check className="w-3.5 h-3.5 text-[#ff5b76]" />}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* History Pill */}
        <button
          type="button"
          onClick={onOpenHistory}
          className="relative h-9 px-3 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] flex items-center gap-2 text-[12.5px] font-medium text-zinc-300 hover:text-white transition-colors"
          title={t.historyTitle}
        >
          <Clock className="w-4 h-4 text-zinc-400" />
          <span>{t.historyShort}</span>
          {historyCount > 0 && (
            <span className="px-1.5 py-0.2 rounded-md bg-[#ff3b5c]/20 text-[#ff8fa2] font-mono text-[11px] font-semibold">
              {historyCount}
            </span>
          )}
        </button>

        {/* Settings Pill */}
        <button
          type="button"
          onClick={onOpenSettings}
          className="h-9 px-3 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] flex items-center gap-2 text-[12.5px] font-medium text-zinc-300 hover:text-white transition-colors"
          title={t.settingsTitle}
        >
          <Settings className="w-4 h-4 text-zinc-400" />
          <span>{t.settingsTitle}</span>
        </button>

        <div className="w-px h-5 bg-white/[0.09] mx-1" />

        {/* Native-feel Window Controls */}
        <button
          type="button"
          onClick={() => window.cutbeam.window.minimize()}
          className="h-9 w-9 rounded-lg flex items-center justify-center text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.08] transition-colors"
          aria-label="Minimize"
        >
          <Minus className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => window.cutbeam.window.toggleMaximize()}
          className="h-9 w-9 rounded-lg flex items-center justify-center text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.08] transition-colors"
          aria-label="Maximize"
        >
          {isMaximized ? (
            <Copy className="w-3.5 h-3.5 rotate-90" />
          ) : (
            <Square className="w-3.5 h-3.5" />
          )}
        </button>

        <button
          type="button"
          onClick={() => window.cutbeam.window.close()}
          className="h-9 w-9 rounded-lg flex items-center justify-center text-zinc-400 hover:text-white hover:bg-[#ff3b5c] transition-colors"
          aria-label="Close"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </header>
  );
};
