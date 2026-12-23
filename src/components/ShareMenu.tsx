import React, { useEffect, useRef } from 'react';
import { ClipboardCopy, CloudUpload, Link2, MessageSquare, Send } from 'lucide-react';
import type { DefaultUploadHost, ShareHost } from '../../electron/types';
import type { Translations } from '../i18n/translations';

interface ShareMenuProps {
  t: Translations;
  open: boolean;
  onClose: () => void;
  uploadHost: DefaultUploadHost;
  onChangeUploadHost: (host: DefaultUploadHost) => void;
  hasDiscordWebhook: boolean;
  onShareUpload: (host: ShareHost) => void;
  onShareCopyFile: () => void;
  onShareDiscord: () => void;
  onCopyTimestampLink: () => void;
}

export const ShareMenu: React.FC<ShareMenuProps> = ({
  t,
  open,
  onClose,
  uploadHost,
  onChangeUploadHost,
  hasDiscordWebhook,
  onShareUpload,
  onShareCopyFile,
  onShareDiscord,
  onCopyTimestampLink,
}) => {
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const hostOptions: Array<{ id: DefaultUploadHost; label: string }> = [
    { id: 'videy', label: 'Videy' },
    { id: 'gofile', label: 'Gofile' },
    { id: 'litterbox-72h', label: 'Litterbox' },
    { id: 'catbox', label: 'Catbox' },
  ];

  return (
    <div
      ref={menuRef}
      className="absolute right-0 bottom-full mb-2.5 w-[328px] rounded-2xl bg-[#131317]/[0.98] backdrop-blur-2xl border border-white/[0.11] shadow-[0_24px_60px_-15px_rgba(0,0,0,0.92)] p-1.5 z-50 animate-slide-up"
    >
      {/* 1. Upload & Get Watchable Video Page Link */}
      <div className="rounded-xl hover:bg-white/[0.06] transition-colors p-2">
        <button
          type="button"
          onClick={() => {
            onClose();
            onShareUpload(uploadHost);
          }}
          className="w-full flex items-start gap-3 text-left"
        >
          <span className="w-8 h-8 rounded-lg bg-[#ff3b5c]/15 text-[#ff5b76] flex items-center justify-center shrink-0 mt-0.5">
            <CloudUpload className="w-4 h-4" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-[13px] font-medium text-zinc-100 leading-tight">
              {t.shareUploadLink}
            </div>
            <div className="text-[11px] text-zinc-500 mt-0.5 leading-snug">
              {t.shareUploadSub}
            </div>
          </div>
        </button>

        {/* Compact Watch Host Switcher */}
        <div className="flex items-center gap-1 mt-2 pl-11 flex-wrap">
          {hostOptions.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onChangeUploadHost(opt.id);
              }}
              className={`px-2 py-0.5 rounded-md text-[10.5px] font-medium transition-colors ${
                uploadHost === opt.id
                  ? 'bg-[#ff3b5c]/20 text-[#ff8fa2] border border-[#ff3b5c]/35'
                  : 'bg-white/[0.04] text-zinc-500 hover:text-zinc-300 border border-transparent'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* 2. Copy File Directly to Clipboard */}
      <button
        type="button"
        onClick={() => {
          onClose();
          onShareCopyFile();
        }}
        className="w-full flex items-start gap-3 text-left rounded-xl hover:bg-white/[0.06] transition-colors p-2"
      >
        <span className="w-8 h-8 rounded-lg bg-emerald-500/12 text-emerald-400 flex items-center justify-center shrink-0 mt-0.5">
          <ClipboardCopy className="w-4 h-4" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-[13px] font-medium text-zinc-100 leading-tight">
            {t.shareCopyFile}
          </div>
          <div className="text-[11px] text-zinc-500 mt-0.5 leading-snug">
            {t.shareCopyFileSub}
          </div>
        </div>
      </button>

      {/* 3. Discord Webhook */}
      <button
        type="button"
        onClick={() => {
          onClose();
          onShareDiscord();
        }}
        className="w-full flex items-start gap-3 text-left rounded-xl hover:bg-white/[0.06] transition-colors p-2"
      >
        <span className="w-8 h-8 rounded-lg bg-indigo-500/15 text-indigo-400 flex items-center justify-center shrink-0 mt-0.5">
          {hasDiscordWebhook ? (
            <Send className="w-4 h-4" />
          ) : (
            <MessageSquare className="w-4 h-4" />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-[13px] font-medium text-zinc-100 leading-tight">
            {t.shareDiscord}
          </div>
          <div className="text-[11px] text-zinc-500 mt-0.5 leading-snug">
            {hasDiscordWebhook ? t.shareDiscordSub : t.shareDiscordSetup}
          </div>
        </div>
      </button>

      <div className="h-px bg-white/[0.06] my-1 mx-2" />

      {/* 4. Instant YouTube Timestamp Link */}
      <button
        type="button"
        onClick={() => {
          onClose();
          onCopyTimestampLink();
        }}
        className="w-full flex items-start gap-3 text-left rounded-xl hover:bg-white/[0.06] transition-colors p-2"
      >
        <span className="w-8 h-8 rounded-lg bg-white/[0.06] text-zinc-300 flex items-center justify-center shrink-0 mt-0.5">
          <Link2 className="w-4 h-4" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-[13px] font-medium text-zinc-200 leading-tight">
            {t.shareTimestamp}
          </div>
          <div className="text-[11px] text-zinc-500 mt-0.5 leading-snug">
            {t.shareTimestampSub}
          </div>
        </div>
      </button>
    </div>
  );
};
