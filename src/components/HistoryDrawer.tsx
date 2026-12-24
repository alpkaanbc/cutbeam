import React from 'react';
import {
  ClipboardCopy,
  CloudUpload,
  FolderOpen,
  Link2,
  Play,
  Trash2,
  X,
} from 'lucide-react';
import type { ClipRecord } from '../../electron/types';
import type { Translations } from '../i18n/translations';
import { formatBytes, formatTime } from '../utils/time';

interface HistoryDrawerProps {
  t: Translations;
  open: boolean;
  onClose: () => void;
  records: ClipRecord[];
  onCopyFile: (record: ClipRecord) => void;
  onUpload: (record: ClipRecord) => void;
  onCopyLink: (url: string) => void;
  onRemove: (id: string) => void;
  onClearAll: () => void;
}

export const HistoryDrawer: React.FC<HistoryDrawerProps> = ({
  t,
  open,
  onClose,
  records,
  onCopyFile,
  onUpload,
  onCopyLink,
  onRemove,
  onClearAll,
}) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end animate-fade-in">
      <div className="absolute inset-0 bg-black/55 backdrop-blur-xs" onClick={onClose} />

      <aside className="relative w-[370px] max-w-[90vw] h-full bg-[#111115] border-l border-white/[0.08] shadow-2xl flex flex-col">
        <div className="h-14 px-4 flex items-center justify-between border-b border-white/[0.06] shrink-0">
          <div className="flex items-center gap-2">
            <h2 className="text-[14.5px] font-semibold text-zinc-100">{t.historyTitle}</h2>
            {records.length > 0 && (
              <span className="px-1.5 py-0.5 rounded-md bg-white/[0.06] text-[11px] font-mono text-zinc-400">
                {records.length}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {records.length > 0 && (
              <button
                type="button"
                onClick={onClearAll}
                data-testid="history-clear-all"
                className="h-8 px-2.5 rounded-lg bg-white/[0.05] hover:bg-red-500/15 border border-white/[0.09] hover:border-red-500/35 text-[11.5px] font-medium text-zinc-200 hover:text-red-300 flex items-center gap-1.5 transition-colors"
                title={t.clearAll}
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{t.clearAll}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-lg flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/[0.07] transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          {records.length === 0 ? (
            <div className="h-full flex items-center justify-center text-[13px] text-zinc-500">
              {t.historyEmpty}
            </div>
          ) : (
            records.map((rec) => (
              <div
                key={rec.id}
                className="group rounded-xl bg-white/[0.03] hover:bg-white/[0.05] border border-white/[0.06] p-2.5 transition-colors"
              >
                <div className="flex gap-2.5">
                  <img
                    src={rec.thumbnail}
                    alt=""
                    className="w-16 h-10 rounded-lg object-cover bg-black shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-[12.5px] font-medium text-zinc-200 truncate">
                      {rec.title}
                    </div>
                    <div className="flex items-center gap-1.5 mt-0.5 text-[11px] font-mono text-zinc-500">
                      {rec.isFullVideo ? (
                        <span className="px-1.5 py-0.2 rounded bg-white/[0.08] text-zinc-300 font-sans text-[10px]">
                          {t.fullVideoBadge}
                        </span>
                      ) : (
                        <span>
                          {formatTime(rec.startTime)}–{formatTime(rec.endTime)}
                        </span>
                      )}
                      <span>·</span>
                      <span className="uppercase">{rec.format}</span>
                      <span>·</span>
                      <span>{formatBytes(rec.sizeBytes)}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-1 mt-2.5 pt-2 border-t border-white/[0.05]">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => window.cutbeam.shell.openFile(rec.filePath)}
                      className="h-7 px-2 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] text-zinc-300 text-[11px] flex items-center gap-1 transition-colors"
                      title={t.playClip}
                    >
                      <Play className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => window.cutbeam.shell.showInFolder(rec.filePath)}
                      className="h-7 px-2 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] text-zinc-300 text-[11px] flex items-center gap-1 transition-colors"
                      title={t.openFolder}
                    >
                      <FolderOpen className="w-3 h-3" />
                    </button>

                    {!rec.isFullVideo && (
                      <>
                        <button
                          type="button"
                          onClick={() => onCopyFile(rec)}
                          className="h-7 px-2 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] text-zinc-300 text-[11px] flex items-center gap-1 transition-colors"
                          title={t.copyFile}
                        >
                          <ClipboardCopy className="w-3 h-3" />
                        </button>
                        {rec.shareUrl ? (
                          <button
                            type="button"
                            onClick={() => onCopyLink(rec.shareUrl!)}
                            className="h-7 px-2 rounded-lg bg-[#ff3b5c]/15 hover:bg-[#ff3b5c]/25 text-[#ff8fa2] text-[11px] flex items-center gap-1 transition-colors"
                            title={t.copyLink}
                          >
                            <Link2 className="w-3 h-3" />
                            <span>{t.copyLink}</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onUpload(rec)}
                            className="h-7 px-2 rounded-lg bg-white/[0.05] hover:bg-[#ff3b5c]/20 text-zinc-300 hover:text-[#ff8fa2] text-[11px] flex items-center gap-1 transition-colors"
                            title={t.createLink}
                          >
                            <CloudUpload className="w-3 h-3" />
                            <span>{t.createLink}</span>
                          </button>
                        )}
                      </>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => onRemove(rec.id)}
                    className="h-7 w-7 rounded-lg text-zinc-600 hover:text-red-400 hover:bg-white/[0.05] flex items-center justify-center transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </aside>
    </div>
  );
};
