import React from 'react';
import { ArrowUpRight, Clock, Copy, Globe, Loader2, Minus, Settings, Square, X } from 'lucide-react';
import type { AppLanguage, EngineStatus, UpdateInfo } from '../../electron/types';
import type { Translations } from '../i18n/translations';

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
  isMaximized,
}) => {
  return (
    <header className="app-drag h-[52px] shrink-0 flex items-center justify-between px-4 border-b border-white/[0.06] bg-[#09090b]/85 backdrop-blur-md z-30">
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

        {updateInfo?.hasUpdate && (
          <button
            type="button"
            onClick={() => window.cutbeam.shell.openExternal(updateInfo.releaseUrl)}
            className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-[11.5px] font-medium text-emerald-300 transition-colors animate-fade-in"
            title={`${t.updateAvailable}: v${updateInfo.latestVersion}`}
          >
            <span>v{updateInfo.latestVersion}</span>
            <ArrowUpRight className="w-3 h-3" />
          </button>
        )}
      </div>

      {/* Right: Spacious Utility Pills & Window Controls */}
      <div className="flex items-center gap-2 app-no-drag">
        {/* Language Segmented Pill */}
        <div className="flex items-center h-9 p-0.5 rounded-xl bg-white/[0.04] border border-white/[0.08]">
          <span className="pl-2 pr-1 text-zinc-500 flex items-center">
            <Globe className="w-3.5 h-3.5" />
          </span>
          {(['tr', 'en'] as AppLanguage[]).map((lang) => (
            <button
              key={lang}
              type="button"
              onClick={() => onSelectLanguage(lang)}
              className={`h-7 px-2.5 rounded-[9px] text-[12px] font-semibold tracking-wide transition-all ${
                language === lang
                  ? 'bg-white/[0.13] text-white shadow-xs'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {lang.toUpperCase()}
            </button>
          ))}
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
