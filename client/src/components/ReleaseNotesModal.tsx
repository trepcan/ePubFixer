import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { History, X } from 'lucide-react';
import {
  RELEASE_NOTES,
  type ReleaseChangeType,
} from '../../../shared/version';

const CHANGE_TYPE_STYLES: Record<ReleaseChangeType, string> = {
  feat: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
  fix: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
  perf: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-300',
};

const CHANGE_TYPE_LABELS: Record<ReleaseChangeType, string> = {
  feat: 'Yeni Özellik',
  fix: 'Düzeltme',
  perf: 'İyileştirme',
};

interface ReleaseNotesModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function ReleaseNotesModal({
  isOpen,
  onClose,
}: ReleaseNotesModalProps) {
  useEffect(() => {
    if (!isOpen) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="release-notes-title"
    >
      <div
        className="flex max-h-[85vh] w-full max-w-2xl flex-col rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4 dark:border-slate-800">
          <h2
            id="release-notes-title"
            className="flex items-center gap-2 text-base font-semibold text-slate-800 dark:text-slate-100"
          >
            <History className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
            Sürüm Notları
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            title="Kapat"
            aria-label="Sürüm notlarını kapat"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 overflow-y-auto px-6 py-5">
          {RELEASE_NOTES.map((release, index) => (
            <section
              key={release.version}
              className={`rounded-xl border p-4 ${
                index === 0
                  ? 'border-indigo-200 bg-indigo-50/60 dark:border-indigo-900 dark:bg-indigo-950/30'
                  : 'border-slate-100 dark:border-slate-800'
              }`}
            >
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  v{release.version}
                </h3>
                {index === 0 && (
                  <span className="rounded-full bg-indigo-600 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white">
                    Güncel
                  </span>
                )}
                <span className="text-sm text-slate-600 dark:text-slate-300">
                  {release.title}
                </span>
                <time
                  className="ml-auto text-xs text-slate-400"
                  dateTime={release.date}
                >
                  {release.date}
                </time>
              </div>
              <ul className="space-y-2">
                {release.changes.map((change, changeIndex) => (
                  <li
                    key={`${release.version}-${changeIndex}`}
                    className="flex items-start gap-2 text-sm text-slate-700 dark:text-slate-300"
                  >
                    <span
                      className={`mt-0.5 shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold ${CHANGE_TYPE_STYLES[change.type]}`}
                    >
                      {CHANGE_TYPE_LABELS[change.type]}
                    </span>
                    <span className="leading-relaxed">{change.text}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </div>,
    document.body
  );
}
