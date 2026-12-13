import React, { useRef, useState } from 'react';
import {
  FileText,
  Play,
  Loader2,
  Upload,
  Sparkles,
  Info,
  Square,
} from 'lucide-react';
import { DEFAULT_EDITORIAL_PROMPT } from '../../../shared/defaultPrompt';
import type {
  GeminiModelCategory,
  GeminiModelOption,
} from '../../../shared/types';

type InputMode = 'report' | 'ai';
type ThinkingLevel = 'low' | 'medium' | 'high';

const THINKING_LEVELS: Array<{
  value: ThinkingLevel;
  label: string;
  description: string;
}> = [
  {
    value: 'low',
    label: 'Düşük',
    description:
      'Hızlı imla, noktalama ve dizgi taramaları için idealdir (en düşük token kullanımı).',
  },
  {
    value: 'medium',
    label: 'Orta',
    description:
      'TDK kuralları, çeviri/deyim tutarsızlıkları ve bağlam analizini dengeli hızla yakalar.',
  },
  {
    value: 'high',
    label: 'Yüksek',
    description:
      'Derin editoryal inceleme ve karmaşık anlatım bozuklukları için kullanılır (yanıt süresi daha uzundur).',
  },
];

interface ScanProgress {
  current: number;
  total: number;
  completed: number;
  concurrency: number;
  message: string;
}

interface ReportCardProps {
  mode: InputMode;
  apiKey: string;
  rememberApiKey: boolean;
  model: string;
  models: GeminiModelOption[];
  quotaExceededModels: string[];
  modelsLoading: boolean;
  modelsError: string | null;
  thinkingLevel: ThinkingLevel;
  customSystemPrompt: string;
  scanProgress: ScanProgress | null;
  scanElapsedSeconds: number;
  reportElapsedSeconds: number;
  reportFile: File | null;
  reportFiles: File[];
  reportFilesLoading: boolean;
  reportText: string;
  dryRun: boolean;
  loading: boolean;
  canSubmit: boolean;
  onModeChange: (mode: InputMode) => void;
  onApiKeyChange: (apiKey: string) => void;
  onRememberApiKeyChange: (remember: boolean) => void;
  onModelChange: (model: string) => void;
  onRefreshModels: () => void;
  onThinkingLevelChange: (level: ThinkingLevel) => void;
  onCustomSystemPromptChange: (prompt: string) => void;
  onReportFileChange: (files: File[]) => void;
  onReportTextChange: (text: string) => void;
  onDryRunChange: (val: boolean) => void;
  onSubmit: () => void;
  onStop: () => void;
}

function formatDuration(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export const ReportCard: React.FC<ReportCardProps> = ({
  mode,
  apiKey,
  rememberApiKey,
  model,
  models,
  quotaExceededModels,
  modelsLoading,
  modelsError,
  thinkingLevel,
  customSystemPrompt,
  scanProgress,
  scanElapsedSeconds,
  reportElapsedSeconds,
  reportFile,
  reportFiles,
  reportFilesLoading,
  reportText,
  dryRun,
  loading,
  canSubmit,
  onModeChange,
  onApiKeyChange,
  onRememberApiKeyChange,
  onModelChange,
  onRefreshModels,
  onThinkingLevelChange,
  onCustomSystemPromptChange,
  onReportFileChange,
  onReportTextChange,
  onDryRunChange,
  onSubmit,
  onStop,
}) => {
  const [tab, setTab] = useState<'paste' | 'file'>('paste');
  const fileRef = useRef<HTMLInputElement>(null);
  const modelOptions =
    models.length > 0
      ? models
      : [
          {
            id: 'gemini-2.5-flash',
            displayName: 'Gemini 2.5 Flash',
            category: 'fast' as const,
          },
          {
            id: 'gemini-2.5-pro',
            displayName: 'Gemini 2.5 Pro',
            category: 'pro' as const,
          },
        ];
  const modelGroups: Array<{
    category: GeminiModelCategory;
    label: string;
  }> = [
    {
      category: 'fast',
      label: '⚡ Hızlı & Yüksek Kota — Kitap Taraması İçin Önerilen',
    },
    {
      category: 'pro',
      label: '🧠 Derin Editoryal Analiz — Pro Serisi',
    },
    {
      category: 'other',
      label: '🧪 Diğer / Deneysel Modeller',
    },
  ];
  const selectedThinkingLevel = THINKING_LEVELS.find(
    (level) => level.value === thinkingLevel
  ) ?? THINKING_LEVELS[1];

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm flex flex-col justify-between">
      <div>
        <div
          className="mb-5 grid grid-cols-2 rounded-xl bg-slate-100 p-1 dark:bg-slate-800"
          role="group"
          aria-label="Tarama modu"
        >
          <button
            type="button"
            onClick={() => onModeChange('report')}
            aria-pressed={mode === 'report'}
            className={`rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
              mode === 'report'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-slate-100'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            Editör Raporu ile
          </button>
          <button
            type="button"
            onClick={() => onModeChange('ai')}
            aria-pressed={mode === 'ai'}
            className={`rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
              mode === 'ai'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-slate-100'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            AI Agent ile Tara
          </button>
        </div>

        {mode === 'report' ? (
          <>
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
              multiple
              className="hidden"
              onChange={(e) => {
                onReportFileChange(Array.from(e.currentTarget.files ?? []));
                e.currentTarget.value = '';
              }}
            />
            <Upload className="w-8 h-8 mx-auto mb-2 text-indigo-500" />
            <p className="text-sm text-slate-700 dark:text-slate-200">
              {reportFilesLoading
                ? 'Rapor dosyaları okunuyor...'
                : reportFiles.length > 0
                  ? `${reportFiles.length} rapor dosyası doğal sırayla birleştirildi`
                  : reportFile
                    ? reportFile.name
                    : 'Markdown veya metin rapor dosyaları seçin (.md, .txt)'}
            </p>
            {reportFiles.length > 0 && (
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {reportFiles.map((file) => file.name).join(' · ')}
              </p>
            )}
          </div>
        )}
          </>
        ) : (
          <div className="space-y-4">
            <h2 className="flex items-center gap-2 text-base font-semibold text-slate-800 dark:text-slate-100">
              <Sparkles className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
              Gemini ile EPUB Taraması
            </h2>

            <div>
              <label
                htmlFor="gemini-api-key"
                className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-200"
              >
                Gemini API Anahtarı
              </label>
              <input
                id="gemini-api-key"
                type="password"
                autoComplete="off"
                spellCheck={false}
                value={apiKey}
                onChange={(event) => onApiKeyChange(event.target.value)}
                placeholder="AIzaSy..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-100"
              />
              <label className="mt-2 inline-flex cursor-pointer items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={rememberApiKey}
                  onChange={(event) =>
                    onRememberApiKeyChange(event.target.checked)
                  }
                  className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                Tarayıcıda Hatırla (localStorage)
              </label>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Anahtar yalnızca tarama sırasında sunucuya gönderilir. EPUB metni
                inceleme için Google Gemini API’ye iletilir.
              </p>
            </div>

            <div>
              <label
                htmlFor="gemini-model"
                className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-200"
              >
                Model Seçimi
              </label>
              <div className="flex gap-2">
                <select
                  id="gemini-model"
                  value={model}
                  onChange={(event) => onModelChange(event.target.value)}
                  className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-100"
                >
                  {modelGroups.map(({ category, label }) => {
                    const categoryModels = modelOptions.filter(
                      (option) => option.category === category
                    );
                    return categoryModels.length > 0 ? (
                      <optgroup key={category} label={label}>
                        {categoryModels.map((option) => (
                          <option key={option.id} value={option.id}>
                            {option.displayName}
                            {quotaExceededModels.includes(option.id)
                              ? ' (Günlük Kota Doldu)'
                              : ''}
                          </option>
                        ))}
                      </optgroup>
                    ) : null;
                  })}
                </select>
                <button
                  type="button"
                  onClick={onRefreshModels}
                  disabled={!apiKey.trim() || modelsLoading}
                  className="shrink-0 rounded-xl border border-indigo-200 px-3 text-xs font-medium text-indigo-700 transition-colors hover:bg-indigo-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-indigo-800 dark:text-indigo-300 dark:hover:bg-indigo-950/50"
                >
                  {modelsLoading ? 'Yükleniyor…' : 'Modelleri Getir'}
                </button>
              </div>
              {modelsError && (
                <p className="mt-1.5 text-xs text-rose-600 dark:text-rose-400" role="alert">
                  {modelsError}
                </p>
              )}
            </div>

            <div>
              <div className="mb-1.5 flex items-center gap-1.5">
                <span className="text-sm font-medium text-slate-700 dark:text-slate-200">
                  Düşünme Seviyesi
                </span>
                <span
                  className="cursor-help"
                  title={`Düşük: ${THINKING_LEVELS[0].description}\nOrta: ${THINKING_LEVELS[1].description}\nYüksek: ${THINKING_LEVELS[2].description}`}
                  aria-label="Düşünme seviyelerinin açıklaması"
                >
                  <Info
                    className="h-4 w-4 text-slate-400"
                    aria-hidden="true"
                  />
                </span>
              </div>
              <div
                className="grid grid-cols-3 rounded-lg bg-slate-100 p-1 text-sm font-medium dark:bg-slate-800"
                role="group"
                aria-label="Düşünme seviyesi"
              >
                {THINKING_LEVELS.map((level) => (
                  <button
                    key={level.value}
                    type="button"
                    onClick={() => onThinkingLevelChange(level.value)}
                    aria-pressed={thinkingLevel === level.value}
                    className={`rounded-md px-3 py-1.5 transition-colors ${
                      thinkingLevel === level.value
                        ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-slate-100'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {level.label}
                  </button>
                ))}
              </div>
              <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                {selectedThinkingLevel.description}
              </p>
            </div>

            <details className="rounded-xl border border-slate-200 dark:border-slate-700">
              <summary className="cursor-pointer px-4 py-3 text-sm font-medium text-slate-700 dark:text-slate-200">
                Gelişmiş Ayarlar
              </summary>
              <div className="space-y-3 border-t border-slate-200 px-4 py-3 dark:border-slate-700">
                <div>
                  <p className="mb-1 text-xs font-medium text-slate-600 dark:text-slate-300">
                    Yerleşik Yayınevi Başeditörü Promptu
                  </p>
                  <pre className="max-h-40 overflow-y-auto whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    {DEFAULT_EDITORIAL_PROMPT}
                  </pre>
                </div>
                <label
                  htmlFor="custom-editorial-prompt"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-300"
                >
                  Ek özel yönlendirme (isteğe bağlı)
                </label>
                <textarea
                  id="custom-editorial-prompt"
                  rows={3}
                  value={customSystemPrompt}
                  onChange={(event) =>
                    onCustomSystemPromptChange(event.target.value)
                  }
                  placeholder="Örneğin: Özel isimlerin yazım tutarlılığına özellikle dikkat et."
                  className="w-full rounded-lg border border-slate-200 bg-white p-2.5 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </div>
            </details>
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
          disabled={!canSubmit || loading || reportFilesLoading}
          onClick={onSubmit}
          className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors"
        >
          {loading ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Play className="w-4 h-4" />
          )}
          {mode === 'ai' ? 'AI ile Kitabı Tara ve Düzelt' : 'Raporu Uygula'}
        </button>
      </div>
      {mode === 'report' && loading && (
        <div
          className="mt-4 rounded-xl border border-indigo-200 bg-indigo-50/80 p-4 dark:border-indigo-900 dark:bg-indigo-950/30"
          role="status"
          aria-live="polite"
          aria-label="Rapor işleme durumu"
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm font-medium text-indigo-900 dark:text-indigo-200">
              Rapor ayrıştırılıyor ve XHTML dosyalarına güvenli eşleştirme uygulanıyor...
            </p>
            <span className="shrink-0 rounded-lg bg-white px-2.5 py-1.5 font-mono text-xs tabular-nums text-indigo-800 shadow-sm dark:bg-slate-900 dark:text-indigo-200">
              ⏱ {formatDuration(reportElapsedSeconds)}
            </span>
          </div>
          <div
            className="h-2 overflow-hidden rounded-full bg-indigo-100 dark:bg-indigo-900/70"
            aria-hidden="true"
          >
            <div className="animate-report-progress h-full w-1/3 rounded-full bg-indigo-600 dark:bg-indigo-400" />
          </div>
        </div>
      )}
      {mode === 'ai' && loading && scanProgress && (
        <div
          className="mt-4"
          role="status"
          aria-live="polite"
          aria-label="AI tarama ilerlemesi"
        >
          <div className="mb-2 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600 dark:text-slate-300">
            <span>{scanProgress.message}</span>
            <div className="flex items-center gap-2">
              <span className="shrink-0 rounded-md bg-slate-100 px-2 py-1 font-mono tabular-nums dark:bg-slate-800">
                ⏱ {formatDuration(scanElapsedSeconds)}
              </span>
              <button
                type="button"
                onClick={onStop}
                className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-2.5 py-1.5 font-semibold text-white transition-colors hover:bg-rose-700"
              >
                <Square className="h-3 w-3 fill-current" />
                Durdur
              </button>
            </div>
          </div>
          <div
            className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={
              scanProgress.total > 0
                ? Math.round(
                    (scanProgress.completed / scanProgress.total) * 100
                  )
                : 0
            }
          >
            <div
              className="h-full rounded-full bg-indigo-600 transition-all"
              style={{
                width: `${
                  scanProgress.total > 0
                    ? Math.round(
                        (scanProgress.completed / scanProgress.total) * 100
                      )
                    : 0
                }%`,
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
};
