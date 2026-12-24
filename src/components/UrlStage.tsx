import React, { useRef } from 'react';
import { ArrowRight, Clipboard, Link2, Loader2, Sparkles } from 'lucide-react';
import type { Translations } from '../i18n/translations';
import { extractVideoUrl } from '../utils/time';

interface UrlStageProps {
  t: Translations;
  inputValue: string;
  onInputChange: (val: string) => void;
  onSubmitUrl: (url: string) => void;
  loading: boolean;
  error: string | null;
  clipboardSuggestion: string | null;
  onDismissClipboard: () => void;
}

export const UrlStage: React.FC<UrlStageProps> = ({
  t,
  inputValue,
  onInputChange,
  onSubmitUrl,
  loading,
  error,
  clipboardSuggestion,
  onDismissClipboard,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);

  const handlePasteButton = async () => {
    try {
      const text = await window.cutbeam.clipboard.readText();
      if (!text) return;
      onInputChange(text.trim());
      const valid = extractVideoUrl(text);
      if (valid) {
        onSubmitUrl(valid);
      } else {
        inputRef.current?.focus();
      }
    } catch {
      inputRef.current?.focus();
    }
  };

  const handleInputPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text');
    const valid = extractVideoUrl(pasted);
    if (valid) {
      e.preventDefault();
      onInputChange(valid);
      onSubmitUrl(valid);
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    onSubmitUrl(inputValue.trim());
  };

  return (
    <div className="flex-1 flex flex-col items-center justify-center px-6 pb-10 animate-fade-in">
      {/* Crisp Minimal Brand Emblem */}
      <div className="mb-8 flex flex-col items-center">
        <div className="relative mb-4">
          <div className="absolute -inset-3 rounded-3xl bg-[#ff3b5c]/20 blur-2xl animate-pulse-soft" />
          <div className="relative w-14 h-14 rounded-2xl bg-gradient-to-br from-[#ff3b5c] via-[#ff4b55] to-[#ff6e4a] flex items-center justify-center shadow-[0_10px_30px_-8px_rgba(255,59,92,0.6)] border border-white/20">
            <svg viewBox="0 0 24 24" className="w-7 h-7 text-white" fill="none">
              <path d="M9 6.6L18.2 12L9 17.4V6.6Z" fill="currentColor" />
              <path
                d="M4.8 5V19"
                stroke="currentColor"
                strokeWidth="2.3"
                strokeLinecap="round"
                opacity="0.75"
              />
            </svg>
          </div>
        </div>
        <h1 className="text-[26px] font-semibold tracking-tight text-white">
          Cutbeam
        </h1>
      </div>

      {/* Hero Link Input */}
      <form
        onSubmit={handleFormSubmit}
        className="w-full max-w-[560px]"
      >
        <div
          className={`group relative flex items-center gap-2 rounded-2xl p-2 pl-4 glass-panel transition-all duration-200 ${
            loading
              ? 'border-[#ff3b5c]/40'
              : 'focus-within:border-[#ff3b5c]/55 focus-within:shadow-[0_0_0_4px_rgba(255,59,92,0.12),0_16px_44px_-12px_rgba(0,0,0,0.75)]'
          }`}
        >
          {loading ? (
            <Loader2 className="w-4.5 h-4.5 text-[#ff3b5c] animate-spin shrink-0" />
          ) : (
            <Link2 className="w-4.5 h-4.5 text-zinc-500 group-focus-within:text-[#ff3b5c] transition-colors shrink-0" />
          )}

          <input
            ref={inputRef}
            type="text"
            value={inputValue}
            onChange={(e) => onInputChange(e.target.value)}
            onPaste={handleInputPaste}
            placeholder={loading ? t.loadingVideo : t.pastePlaceholder}
            disabled={loading}
            autoFocus
            spellCheck={false}
            className="flex-1 bg-transparent text-[14.5px] text-zinc-100 placeholder:text-zinc-500 outline-none py-2.5 min-w-0"
          />

          {!inputValue.trim() ? (
            <button
              type="button"
              onClick={handlePasteButton}
              disabled={loading}
              className="flex items-center gap-1.5 h-10 px-4 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] active:scale-[0.98] text-[13px] font-medium text-zinc-200 transition-all shrink-0 disabled:opacity-40"
            >
              <Clipboard className="w-3.5 h-3.5" />
              <span>{t.pasteBtn}</span>
            </button>
          ) : (
            <button
              type="submit"
              disabled={loading}
              className="flex items-center justify-center w-10 h-10 rounded-xl bg-[#ff3b5c] hover:bg-[#ff5270] active:scale-[0.97] text-white shadow-[0_6px_20px_-4px_rgba(255,59,92,0.65)] transition-all shrink-0 disabled:opacity-50"
              aria-label="Go"
            >
              {loading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <ArrowRight className="w-4 h-4" />
              )}
            </button>
          )}
        </div>
      </form>

      {/* Live Feedback Slot (fixed height to prevent layout jump) */}
      <div className="h-12 mt-4 flex items-center justify-center">
        {loading && (
          <div className="flex items-center gap-2 text-[12.5px] text-zinc-400 animate-fade-in">
            <span className="w-1.5 h-1.5 rounded-full bg-[#ff3b5c] animate-ping" />
            <span>{t.loadingVideo}</span>
          </div>
        )}

        {!loading && error && (
          <div className="px-3.5 py-1.5 rounded-full bg-red-500/10 border border-red-500/25 text-[12.5px] text-red-300 animate-slide-up max-w-[540px] truncate">
            {error}
          </div>
        )}

        {!loading && !error && !clipboardSuggestion && (
          <div className="text-[11.5px] text-zinc-600 tracking-wide select-none">
            YouTube · Instagram · X · TikTok · Reddit · 1,000+
          </div>
        )}

        {!loading && !error && clipboardSuggestion && (
          <button
            type="button"
            onClick={() => {
              onDismissClipboard();
              onInputChange(clipboardSuggestion);
              onSubmitUrl(clipboardSuggestion);
            }}
            className="group flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] hover:border-[#ff3b5c]/40 text-[12.5px] text-zinc-300 transition-all animate-slide-up max-w-[520px]"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#ff3b5c] shrink-0" />
            <span className="font-medium text-zinc-200 shrink-0">{t.openClipboardLink}</span>
            <span className="text-zinc-500 truncate max-w-[220px] font-mono text-[11px]">
              {clipboardSuggestion.replace(/^https?:\/\/(www\.)?/, '')}
            </span>
          </button>
        )}
      </div>
    </div>
  );
};
