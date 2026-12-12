import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { History, X } from 'lucide-react';
import { APP_VERSION, CHANGELOG, ChangelogEntry } from '../changelog';

const TYPE_STYLES: Record<ChangelogEntry['changes'][number]['type'], string> = {
  yeni: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
  iyileştirme: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-300',
  düzeltme: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
};

const TYPE_LABELS: Record<ChangelogEntry['changes'][number]['type'], string> = {
  yeni: 'Yeni',
  iyileştirme: 'İyileştirme',
  düzeltme: 'Düzeltme',
};

export const VersionBadge: React.FC = () => {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title="Sürüm geçmişini göster"
        className="inline-flex items-center gap-1 rounded-full border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 transition-colors"
      >
        v{APP_VERSION}
      </button>

      {open && createPortal(
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4"
          onClick={() => setOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="changelog-title"
        >
          <div
            className="w-full max-w-2xl max-h-[85vh] flex flex-col rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800">
              <h2
                id="changelog-title"
                className="text-base font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-2"
              >
                <History className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                Sürüm Geçmişi
              </h2>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 dark:hover:text-slate-200 transition-colors"
                title="Kapat"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="overflow-y-auto px-6 py-5 space-y-6">
              {CHANGELOG.map((entry, idx) => (
                <section key={entry.version}>
                  <div className="flex flex-wrap items-baseline gap-2 mb-2">
                    <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      v{entry.version}
                    </span>
                    {idx === 0 && (
                      <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white">
                        Güncel
                      </span>
                    )}
                    <span className="text-sm text-slate-600 dark:text-slate-300">
                      {entry.title}
                    </span>
                    <span className="ml-auto text-xs text-slate-400">{entry.date}</span>
                  </div>
                  <ul className="space-y-1.5">
                    {entry.changes.map((c, i) => (
                      <li key={i} className="flex items-start gap-2 text-sm text-slate-700 dark:text-slate-300">
                        <span
                          className={`mt-0.5 shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold ${TYPE_STYLES[c.type]}`}
                        >
                          {TYPE_LABELS[c.type]}
                        </span>
                        <span className="leading-relaxed">{c.text}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
};
