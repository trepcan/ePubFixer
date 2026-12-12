import React, { useRef, useState } from 'react';
import { FileText, Play, Loader2, Upload } from 'lucide-react';

interface ReportCardProps {
  reportFile: File | null;
  reportText: string;
  dryRun: boolean;
  loading: boolean;
  canSubmit: boolean;
  onReportFileChange: (file: File | null) => void;
  onReportTextChange: (text: string) => void;
  onDryRunChange: (val: boolean) => void;
  onSubmit: () => void;
}

export const ReportCard: React.FC<ReportCardProps> = ({
  reportFile,
  reportText,
  dryRun,
  loading,
  canSubmit,
  onReportFileChange,
  onReportTextChange,
  onDryRunChange,
  onSubmit,
}) => {
  const [tab, setTab] = useState<'paste' | 'file'>('paste');
  const fileRef = useRef<HTMLInputElement>(null);

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm flex flex-col justify-between">
      <div>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-2">
            <FileText className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
            Editör Raporu
          </h2>

          <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 p-1 text-xs font-medium">
            <button
              type="button"
              onClick={() => setTab('paste')}
              className={`px-3 py-1 rounded-md transition-colors ${
                tab === 'paste'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              Yapıştır
            </button>
            <button
              type="button"
              onClick={() => setTab('file')}
              className={`px-3 py-1 rounded-md transition-colors ${
                tab === 'file'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              Dosya (.md)
            </button>
          </div>
        </div>

        {tab === 'paste' ? (
          <textarea
            value={reportText}
            onChange={(e) => onReportTextChange(e.target.value)}
            placeholder="# Editör Raporu – XHTML Metin İncelemesi ..."
            rows={6}
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 p-3 text-sm font-mono text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        ) : (
          <div
            onClick={() => fileRef.current?.click()}
            className="cursor-pointer rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-indigo-400 p-6 text-center"
          >
            <input
              ref={fileRef}
              type="file"
              accept=".md,.txt"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0] ?? null;
                onReportFileChange(f);
              }}
            />
            <Upload className="w-8 h-8 mx-auto mb-2 text-indigo-500" />
            <p className="text-sm text-slate-700 dark:text-slate-200">
              {reportFile ? reportFile.name : 'Markdown rapor dosyası seçin (.md)'}
            </p>
          </div>
        )}
      </div>

      <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
        <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
          <button
            type="button"
            role="switch"
            aria-checked={dryRun}
            onClick={() => onDryRunChange(!dryRun)}
            className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
              dryRun
                ? 'bg-indigo-600'
                : 'bg-slate-300 dark:bg-slate-700'
            }`}
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                dryRun ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
          <span className="text-sm font-medium text-slate-700 dark:text-slate-200">
            Dry-run (Önizleme)
          </span>
        </label>

        <button
          type="button"
          disabled={!canSubmit || loading}
          onClick={onSubmit}
          className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors"
        >
          {loading ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Play className="w-4 h-4" />
          )}
          Analiz Et ve Düzelt
        </button>
      </div>
    </div>
  );
};
