import React, { useEffect, useState } from 'react';
import { Download, FileCode2, FileJson, Moon, Sun, Sparkles } from 'lucide-react';
import { ProcessResponse } from '../../shared/types';
import { UploadCard } from './components/UploadCard';
import { ReportCard } from './components/ReportCard';
import { StatsCards } from './components/StatsCards';
import { ResultTable } from './components/ResultTable';
import { LogPanel } from './components/LogPanel';
import { ReleaseNotesModal } from './components/ReleaseNotesModal';
import { APP_VERSION } from '../../shared/version';

const API_BASE = import.meta.env.VITE_API_URL || '';

function exportBlob(content: string, filename: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function buildMarkdownReport(res: ProcessResponse): string {
  const lines = [
    '# EPUB Auto-Fixer İşlem Sonucu',
    '',
    `- Toplam: ${res.stats.toplam}`,
    `- Düzeltilen: ${res.stats.duzeltilen}`,
    `- Atlanan (Manuel): ${res.stats.atlananManuel}`,
    `- Atlanan (Öneri): ${res.stats.atlananOneri}`,
    `- Değişiklik Yok: ${res.stats.degisiklikYok}`,
    `- Bulunamadı: ${res.stats.bulunamadi}`,
    `- Parse Hatası: ${res.stats.parseHatasi}`,
    '',
    '| ID | Hata Türü | Dosya | Eski | Yeni | Durum |',
    '| --- | --- | --- | --- | --- | --- |',
    ...res.items.map(
      (i) =>
        `| ${i.id} | ${i.hataTuru} | ${i.dosyaAdi} | ${i.mevcutHali.replace(
          /\|/g,
          '\\|'
        )} | ${i.onerilenDuzeltme.replace(/\|/g, '\\|')} | ${i.durum} |`
    ),
  ];
  return lines.join('\n');
}

export function App() {
  const [dark, setDark] = useState(false);
  const [epubFile, setEpubFile] = useState<File | null>(null);
  const [reportFile, setReportFile] = useState<File | null>(null);
  const [reportText, setReportText] = useState('');
  const [dryRun, setDryRun] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ProcessResponse | null>(null);
  const [releaseNotesOpen, setReleaseNotesOpen] = useState(false);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
  }, [dark]);

  useEffect(() => {
    document.title = `EPUB Auto-Fixer v${APP_VERSION}`;
  }, []);

  const canSubmit = Boolean(epubFile && (reportFile || reportText.trim()));

  const handleSubmit = async () => {
    if (!epubFile) return;
    setLoading(true);
    setError(null);

    try {
      const form = new FormData();
      form.append('epub', epubFile);
      if (reportFile) {
        form.append('report', reportFile);
      } else {
        form.append('reportText', reportText);
      }
      form.append('dryRun', String(dryRun));

      const res = await fetch(`${API_BASE}/api/process-epub`, {
        method: 'POST',
        body: form,
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'İşlem başarısız.');
      }
      setResult(data as ProcessResponse);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bilinmeyen hata.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 transition-colors">
      <header className="border-b border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/80 backdrop-blur sticky top-0 z-10">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-sm">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base font-bold text-slate-900 dark:text-slate-100 leading-tight flex items-center gap-2">
                EPUB Auto-Fixer
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Kesin Editör Hatalarını Güvenli Otomatik Düzeltme
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setReleaseNotesOpen(true)}
              title="Sürüm notlarını göster"
              className="inline-flex items-center rounded-full border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/50 px-3 py-1 text-xs font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 transition-colors"
            >
              v{APP_VERSION}
            </button>
            <button
              type="button"
              onClick={() => setDark(!dark)}
              className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              title="Tema Değiştir"
            >
              {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </header>

      <ReleaseNotesModal
        isOpen={releaseNotesOpen}
        onClose={() => setReleaseNotesOpen(false)}
      />

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <UploadCard file={epubFile} onFileSelect={setEpubFile} />
          <ReportCard
            reportFile={reportFile}
            reportText={reportText}
            dryRun={dryRun}
            loading={loading}
            canSubmit={canSubmit}
            onReportFileChange={setReportFile}
            onReportTextChange={setReportText}
            onDryRunChange={setDryRun}
            onSubmit={handleSubmit}
          />
        </div>

        {error && (
          <div className="rounded-2xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-5 py-4 text-sm text-rose-700 dark:text-rose-300">
            {error}
          </div>
        )}

        {result && (
          <div className="space-y-6">
            <StatsCards stats={result.stats} />

            <div className="flex flex-wrap items-center justify-end gap-3">
              {result.downloadUrl && (
                <a
                  href={`${API_BASE}${result.downloadUrl}`}
                  download
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors"
                >
                  <Download className="w-4 h-4" />
                  Düzeltilmiş EPUB İndir
                </a>
              )}
              <button
                type="button"
                onClick={() =>
                  exportBlob(
                    buildMarkdownReport(result),
                    'epub-fixer-sonuc.md',
                    'text/markdown;charset=utf-8'
                  )
                }
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 transition-colors"
              >
                <FileCode2 className="w-4 h-4" />
                .md Dışa Aktar
              </button>
              <button
                type="button"
                onClick={() =>
                  exportBlob(
                    JSON.stringify(result, null, 2),
                    'epub-fixer-sonuc.json',
                    'application/json;charset=utf-8'
                  )
                }
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 transition-colors"
              >
                <FileJson className="w-4 h-4" />
                .json Dışa Aktar
              </button>
            </div>

            <ResultTable items={result.items} />
            <LogPanel logs={result.log} />
          </div>
        )}
      </main>
    </div>
  );
}

export default App;
