import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Archive,
  Clock,
  Download,
  FileCode2,
  FileJson,
  Moon,
  Sun,
  Sparkles,
} from 'lucide-react';
import JSZip from 'jszip';
import type {
  GeminiModelOption,
  ProcessResponse,
} from '../../shared/types';
import { UploadCard } from './components/UploadCard';
import { ReportCard } from './components/ReportCard';
import { StatsCards } from './components/StatsCards';
import { ResultTable } from './components/ResultTable';
import { LogPanel } from './components/LogPanel';
import { ReleaseNotesModal } from './components/ReleaseNotesModal';
import { APP_VERSION } from '../../shared/version';
import { buildUnfixedChecklist } from './utils/resultExports';

const API_BASE = import.meta.env.VITE_API_URL || '';
const GEMINI_KEY_STORAGE_KEY = 'epub-fixer-gemini-api-key';
const GEMINI_MODEL_STORAGE_KEY = 'epub-fixer-gemini-model';
const CACHED_GEMINI_MODELS_STORAGE_KEY = 'cachedGeminiModels';
const THINKING_LEVEL_STORAGE_KEY = 'epub-fixer-thinking-level';
const QUOTA_EXCEEDED_MODELS_KEY = 'quotaExceededModels';
const QUOTA_EXCEEDED_MODELS_DAY_KEY = 'quotaExceededModelsDay';
const MODEL_LIST_RETRY_DELAY_MS = 1500;
const MODEL_LIST_MAX_RETRIES = 3;

type InputMode = 'report' | 'ai';
type ThinkingLevel = 'low' | 'medium' | 'high';

interface AiScanProgress {
  current: number;
  total: number;
  completed: number;
  concurrency: number;
  message: string;
}

interface CompletionMetadata {
  durationMs: number;
  mode: InputMode;
  aiModels?: string[];
  thinkingLevel?: ThinkingLevel;
}

class ScanStreamError extends Error {
  constructor(
    message: string,
    readonly statusCode?: number,
    readonly model?: string
  ) {
    super(message);
    this.name = 'ScanStreamError';
  }
}

class RetryableGeminiModelsError extends Error {}

function isGeminiModelOption(value: unknown): value is GeminiModelOption {
  return (
    typeof value === 'object' &&
    value !== null &&
    'id' in value &&
    typeof value.id === 'string' &&
    'displayName' in value &&
    typeof value.displayName === 'string' &&
    'category' in value &&
    (value.category === 'fast' ||
      value.category === 'pro' ||
      value.category === 'other')
  );
}

function readCachedGeminiModels(): GeminiModelOption[] {
  try {
    const raw = localStorage.getItem(CACHED_GEMINI_MODELS_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(isGeminiModelOption) : [];
  } catch {
    return [];
  }
}

function readSavedGeminiModel(): string {
  try {
    return localStorage.getItem(GEMINI_MODEL_STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

function getInitialGeminiModel(): string {
  const cachedModels = readCachedGeminiModels();
  const savedModel = readSavedGeminiModel();
  if (cachedModels.some((option) => option.id === savedModel)) {
    return savedModel;
  }
  return (
    cachedModels.find((option) => option.category === 'fast')?.id ??
    'gemini-2.5-flash'
  );
}

function getLocalDayKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
}

function exportBlob(content: string, filename: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  downloadBlob(blob, filename);
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

function formatDuration(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function formatCompletionDuration(durationMs: number): string {
  const totalSeconds = Math.floor(Math.max(0, durationMs) / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (minutes === 0) return `${seconds} saniyede tamamlandı`;
  if (seconds === 0) return `${minutes} dakikada tamamlandı`;
  return `${minutes} dakika ${seconds} saniyede tamamlandı`;
}

function formatExportDuration(durationMs: number): string {
  const totalSeconds = Math.floor(Math.max(0, durationMs) / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (minutes === 0) return `${seconds} saniye`;
  return seconds === 0
    ? `${minutes} dakika`
    : `${minutes} dakika ${seconds} saniye`;
}

function getExportMetadataLines(metadata: CompletionMetadata): string[] {
  const lines = [`- İşlem Süresi: ${formatExportDuration(metadata.durationMs)}`];
  if (metadata.mode === 'ai') {
    if (metadata.aiModels?.length) {
      lines.push(`- Model: ${metadata.aiModels.join(', ')}`);
    }
    if (metadata.thinkingLevel) {
      const labels: Record<ThinkingLevel, string> = {
        low: 'Düşük',
        medium: 'Orta',
        high: 'Yüksek',
      };
      lines.push(`- Düşünme Seviyesi: ${labels[metadata.thinkingLevel]}`);
    }
  }
  return lines;
}

function buildMarkdownReport(
  res: ProcessResponse,
  metadata: CompletionMetadata
): string {
  const lines = [
    '# EPUB Auto-Fixer İşlem Sonucu',
    '',
    ...getExportMetadataLines(metadata),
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

function buildAiReportExport(
  markdown: string,
  metadata: CompletionMetadata
): string {
  return `${getExportMetadataLines(metadata).join('\n')}\n\n${markdown}`;
}

export function App() {
  const [dark, setDark] = useState(false);
  const [epubFile, setEpubFile] = useState<File | null>(null);
  const [reportFile, setReportFile] = useState<File | null>(null);
  const [reportFiles, setReportFiles] = useState<File[]>([]);
  const [reportFilesLoading, setReportFilesLoading] = useState(false);
  const [reportText, setReportText] = useState('');
  const [inputMode, setInputMode] = useState<InputMode>('report');
  const [apiKey, setApiKey] = useState('');
  const [rememberApiKey, setRememberApiKey] = useState(false);
  const [geminiModel, setGeminiModel] = useState(getInitialGeminiModel);
  const [thinkingLevel, setThinkingLevel] =
    useState<ThinkingLevel>('medium');
  const [geminiModels, setGeminiModels] =
    useState<GeminiModelOption[]>(readCachedGeminiModels);
  const [quotaExceededModels, setQuotaExceededModels] = useState<string[]>([]);
  const [geminiModelsLoading, setGeminiModelsLoading] = useState(false);
  const [geminiModelsError, setGeminiModelsError] = useState<string | null>(
    null
  );
  const [customSystemPrompt, setCustomSystemPrompt] = useState('');
  const [aiScanProgress, setAiScanProgress] =
    useState<AiScanProgress | null>(null);
  const [aiScanElapsedSeconds, setAiScanElapsedSeconds] = useState(0);
  const [scanDurationMs, setScanDurationMs] = useState<number | null>(
    null
  );
  const [completionMetadata, setCompletionMetadata] =
    useState<CompletionMetadata | null>(null);
  const [scanNotice, setScanNotice] = useState<string | null>(null);
  const [dryRun, setDryRun] = useState(false);
  const [loading, setLoading] = useState(false);
  const [zipLoading, setZipLoading] = useState(false);
  const [reportElapsedSeconds, setReportElapsedSeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ProcessResponse | null>(null);
  const [releaseNotesOpen, setReleaseNotesOpen] = useState(false);
  const modelRequestId = useRef(0);
  const initialStoredApiKeyForRetry = useRef<string | null>(null);
  const aiScanStartedAt = useRef<number | null>(null);
  const reportStartedAt = useRef<number | null>(null);
  const reportSelectionRequest = useRef(0);
  const aiScanAbortController = useRef<AbortController | null>(null);
  const [scanTimerActive, setScanTimerActive] = useState(false);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
  }, [dark]);

  useEffect(() => {
    if (!scanTimerActive || aiScanStartedAt.current === null) return;

    const updateElapsed = () => {
      const startedAt = aiScanStartedAt.current;
      if (startedAt !== null) {
        setAiScanElapsedSeconds(Math.floor((Date.now() - startedAt) / 1000));
      }
    };
    updateElapsed();
    const intervalId = window.setInterval(updateElapsed, 1000);
    return () => window.clearInterval(intervalId);
  }, [scanTimerActive]);

  useEffect(() => {
    if (
      !loading ||
      inputMode !== 'report' ||
      reportStartedAt.current === null
    ) {
      return;
    }

    const updateElapsed = () => {
      const startedAt = reportStartedAt.current;
      if (startedAt !== null) {
        setReportElapsedSeconds(Math.floor((Date.now() - startedAt) / 1000));
      }
    };
    updateElapsed();
    const intervalId = window.setInterval(updateElapsed, 1000);
    return () => window.clearInterval(intervalId);
  }, [inputMode, loading]);

  useEffect(() => {
    const abortOnPageExit = () => aiScanAbortController.current?.abort();
    window.addEventListener('beforeunload', abortOnPageExit);
    window.addEventListener('pagehide', abortOnPageExit);
    return () => {
      window.removeEventListener('beforeunload', abortOnPageExit);
      window.removeEventListener('pagehide', abortOnPageExit);
      abortOnPageExit();
    };
  }, []);

  useEffect(() => {
    document.title = `EPUB Auto-Fixer v${APP_VERSION}`;
  }, []);

  useEffect(() => {
    try {
      const savedApiKey = localStorage.getItem(GEMINI_KEY_STORAGE_KEY);
      if (savedApiKey) {
        initialStoredApiKeyForRetry.current = savedApiKey;
        setApiKey(savedApiKey);
        setRememberApiKey(true);
      }
      const savedThinkingLevel = localStorage.getItem(
        THINKING_LEVEL_STORAGE_KEY
      );
      if (
        savedThinkingLevel === 'low' ||
        savedThinkingLevel === 'medium' ||
        savedThinkingLevel === 'high'
      ) {
        setThinkingLevel(savedThinkingLevel);
      }
    } catch {
      setError('Tarayıcıdaki API anahtarı saklama alanına erişilemedi.');
    }
  }, []);

  useEffect(() => {
    try {
      const today = getLocalDayKey();
      const savedDay = localStorage.getItem(QUOTA_EXCEEDED_MODELS_DAY_KEY);
      if (savedDay !== today) {
        localStorage.removeItem(QUOTA_EXCEEDED_MODELS_KEY);
        localStorage.setItem(QUOTA_EXCEEDED_MODELS_DAY_KEY, today);
        setQuotaExceededModels([]);
        return;
      }

      const savedModels = localStorage.getItem(QUOTA_EXCEEDED_MODELS_KEY);
      const parsed: unknown = savedModels ? JSON.parse(savedModels) : [];
      if (
        !Array.isArray(parsed) ||
        !parsed.every((model) => typeof model === 'string')
      ) {
        throw new Error('Saklanan model listesi geçersiz.');
      }
      setQuotaExceededModels(parsed);
    } catch {
      setError('Günlük kota bilgisi tarayıcı belleğinden okunamadı.');
    }
  }, []);

  useEffect(() => {
    const now = new Date();
    const midnight = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + 1
    );
    const timeoutId = window.setTimeout(() => {
      try {
        localStorage.removeItem(QUOTA_EXCEEDED_MODELS_KEY);
        localStorage.setItem(QUOTA_EXCEEDED_MODELS_DAY_KEY, getLocalDayKey());
        setQuotaExceededModels([]);
      } catch {
        setError('Günlük kota bilgisi tarayıcı belleğinden temizlenemedi.');
      }
    }, midnight.getTime() - now.getTime());
    return () => window.clearTimeout(timeoutId);
  }, []);

  const loadGeminiModels = useCallback(async (
    key: string,
    retryOnStartup = false
  ) => {
    const cleanKey = key.trim();
    if (!cleanKey) {
      setGeminiModelsError('Önce Gemini API anahtarını girin.');
      return;
    }

    const requestId = ++modelRequestId.current;
    setGeminiModelsLoading(true);
    setGeminiModelsError(null);
    let retries = 0;
    try {
      while (true) {
        try {
          let response: Response;
          let rawText: string;
          try {
            response = await fetch(`${API_BASE}/api/gemini-models`, {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ apiKey: cleanKey }),
            });
            rawText = await response.text();
          } catch {
            throw new RetryableGeminiModelsError(
              'Gemini model sunucusuna ulaşılamadı.'
            );
          }

          if (!rawText.trim()) {
            throw new RetryableGeminiModelsError(
              'Gemini model sunucusu boş yanıt verdi.'
            );
          }

          let parsedResponse: unknown;
          try {
            parsedResponse = JSON.parse(rawText);
          } catch {
            throw new RetryableGeminiModelsError(
              'Gemini model sunucusu geçersiz JSON yanıtı verdi.'
            );
          }
          if (
            typeof parsedResponse !== 'object' ||
            parsedResponse === null ||
            Array.isArray(parsedResponse)
          ) {
            throw new RetryableGeminiModelsError(
              'Gemini model sunucusu beklenmeyen bir yanıt verdi.'
            );
          }
          const data = parsedResponse as { error?: string; models?: unknown };
          if (!response.ok) {
            throw new Error(data.error || 'Gemini modelleri alınamadı.');
          }

          const availableModels = Array.isArray(data.models)
            ? data.models.filter(isGeminiModelOption)
            : [];
          if (availableModels.length === 0) {
            throw new Error(
              'Bu API anahtarı için generateContent destekli model bulunamadı.'
            );
          }
          if (requestId !== modelRequestId.current) return;

          setGeminiModels(availableModels);
          const preferredModel =
            availableModels.find((option) => option.category === 'fast') ??
            availableModels.find((option) => option.category === 'pro') ??
            availableModels[0];
          const savedModel = readSavedGeminiModel();
          const selectedModel =
            availableModels.find((option) => option.id === savedModel) ??
            preferredModel;
          setGeminiModel(selectedModel.id);
          try {
            localStorage.setItem(
              CACHED_GEMINI_MODELS_STORAGE_KEY,
              JSON.stringify(availableModels)
            );
            localStorage.setItem(GEMINI_MODEL_STORAGE_KEY, selectedModel.id);
          } catch {
            setError('Gemini model listesi tarayıcı belleğine kaydedilemedi.');
          }
          return;
        } catch (err) {
          const canRetry =
            retryOnStartup &&
            err instanceof RetryableGeminiModelsError &&
            retries < MODEL_LIST_MAX_RETRIES;
          if (!canRetry) throw err;

          retries += 1;
          await new Promise((resolve) =>
            window.setTimeout(resolve, MODEL_LIST_RETRY_DELAY_MS)
          );
          if (requestId !== modelRequestId.current) return;
        }
      }
    } catch (err) {
      if (requestId !== modelRequestId.current) return;
      setGeminiModelsError(
        err instanceof Error ? err.message : 'Gemini modelleri alınamadı.'
      );
    } finally {
      if (requestId === modelRequestId.current) {
        setGeminiModelsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!apiKey.trim()) return;
    const retryOnStartup = initialStoredApiKeyForRetry.current === apiKey;
    if (retryOnStartup) initialStoredApiKeyForRetry.current = null;
    const timer = window.setTimeout(() => {
      void loadGeminiModels(apiKey, retryOnStartup);
    }, 600);
    return () => window.clearTimeout(timer);
  }, [apiKey, loadGeminiModels]);

  const handleReportFilesChange = async (files: File[]) => {
    const requestId = ++reportSelectionRequest.current;
    const sortedFiles = [...files].sort((left, right) =>
      left.name.localeCompare(right.name, undefined, {
        numeric: true,
        sensitivity: 'base',
      })
    );
    setReportFiles(sortedFiles);
    setReportFile(null);
    setReportText('');
    setError(null);
    setReportFilesLoading(sortedFiles.length > 0);
    if (sortedFiles.length === 0) return;

    try {
      const contents = await Promise.all(
        sortedFiles.map((file) => file.text())
      );
      if (requestId !== reportSelectionRequest.current) return;

      const combinedText = contents.join('\n\n');
      setReportText(combinedText);
      setReportFile(
        new File([combinedText], 'birlesik-editor-raporu.md', {
          type: 'text/markdown',
        })
      );
    } catch (err) {
      if (requestId === reportSelectionRequest.current) {
        setReportFiles([]);
        setError(
          err instanceof Error
            ? `Rapor dosyaları okunamadı: ${err.message}`
            : 'Rapor dosyaları okunamadı.'
        );
      }
    } finally {
      if (requestId === reportSelectionRequest.current) {
        setReportFilesLoading(false);
      }
    }
  };

  const handleReportTextChange = (text: string) => {
    reportSelectionRequest.current++;
    setReportFilesLoading(false);
    setReportFiles([]);
    setReportFile(null);
    setReportText(text);
  };

  const canSubmit = Boolean(
    epubFile &&
      !reportFilesLoading &&
      (inputMode === 'ai'
        ? apiKey.trim()
        : reportFile || reportText.trim())
  );
  const generatedReportMarkdown = result?.generatedReportMarkdown;
  const exportMetadata: CompletionMetadata | null = result
    ? completionMetadata ?? {
        durationMs: result.durationMs ?? 0,
        mode: result.aiModels?.length ? 'ai' : 'report',
        aiModels: result.aiModels,
        thinkingLevel: result.thinkingLevel,
      }
    : null;

  const handleDownloadZip = async () => {
    if (!result || zipLoading) return;

    setZipLoading(true);
    setError(null);
    try {
      const zip = new JSZip();
      const metadata = exportMetadata ?? {
        durationMs: result.durationMs ?? 0,
        mode: result.aiModels?.length ? 'ai' : 'report',
        aiModels: result.aiModels,
        thinkingLevel: result.thinkingLevel,
      };
      const originalName = epubFile?.name ?? 'epub';
      const originalBaseName = originalName.replace(/\.epub$/i, '') || 'epub';

      if (result.downloadUrl) {
        const epubResponse = await fetch(`${API_BASE}${result.downloadUrl}`);
        if (!epubResponse.ok) {
          throw new Error(
            `Düzeltilmiş EPUB indirilemedi (HTTP ${epubResponse.status}).`
          );
        }
        zip.file(
          `${originalBaseName}_duzeltilmis.epub`,
          await epubResponse.blob()
        );
      }

      zip.file(
        'sonuc-raporu.md',
        buildMarkdownReport(result, metadata)
      );
      zip.file(
        'duzeltilmeyenler-kontrol-listesi.md',
        buildUnfixedChecklist(result.items)
      );
      zip.file('sonuc.json', JSON.stringify(result, null, 2));
      if (generatedReportMarkdown) {
        zip.file('ai-editor-raporu.md', generatedReportMarkdown);
      }

      const archive = await zip.generateAsync({ type: 'blob' });
      downloadBlob(archive, `${originalBaseName}_paket.zip`);
    } catch (err) {
      setError(
        err instanceof Error
          ? `ZIP paketi oluşturulamadı: ${err.message}`
          : 'ZIP paketi oluşturulamadı.'
      );
    } finally {
      setZipLoading(false);
    }
  };

  const handleApiKeyChange = (nextApiKey: string) => {
    modelRequestId.current++;
    setGeminiModelsLoading(false);
    setGeminiModelsError(null);
    setApiKey(nextApiKey);
    if (!rememberApiKey) return;

    try {
      if (nextApiKey.trim()) {
        localStorage.setItem(GEMINI_KEY_STORAGE_KEY, nextApiKey);
      } else {
        localStorage.removeItem(GEMINI_KEY_STORAGE_KEY);
      }
    } catch {
      setRememberApiKey(false);
      setError('API anahtarı tarayıcı belleğinde saklanamadı.');
    }
  };

  const handleGeminiModelChange = (model: string) => {
    setGeminiModel(model);
    try {
      localStorage.setItem(GEMINI_MODEL_STORAGE_KEY, model);
    } catch {
      setError('Seçilen Gemini modeli tarayıcı belleğinde saklanamadı.');
    }
  };

  const handleRememberApiKeyChange = (remember: boolean) => {
    setRememberApiKey(remember);
    try {
      if (remember && apiKey.trim()) {
        localStorage.setItem(GEMINI_KEY_STORAGE_KEY, apiKey);
      } else if (!remember) {
        localStorage.removeItem(GEMINI_KEY_STORAGE_KEY);
      }
    } catch {
      setRememberApiKey(false);
      setError('API anahtarı tarayıcı belleğinde saklanamadı.');
    }
  };

  const handleThinkingLevelChange = (level: ThinkingLevel) => {
    setThinkingLevel(level);
    try {
      localStorage.setItem(THINKING_LEVEL_STORAGE_KEY, level);
    } catch {
      setError('Düşünme seviyesi tarayıcı belleğinde saklanamadı.');
    }
  };

  const rememberQuotaExceededModel = (model: string): boolean => {
    try {
      const today = getLocalDayKey();
      const savedDay = localStorage.getItem(QUOTA_EXCEEDED_MODELS_DAY_KEY);
      const stored: unknown =
        savedDay === today
          ? JSON.parse(
              localStorage.getItem(QUOTA_EXCEEDED_MODELS_KEY) ?? '[]'
            )
          : [];
      if (
        !Array.isArray(stored) ||
        !stored.every((storedModel) => typeof storedModel === 'string')
      ) {
        throw new Error('Saklanan model listesi geçersiz.');
      }

      const updatedModels = stored.includes(model)
        ? stored
        : [...stored, model];
      localStorage.setItem(QUOTA_EXCEEDED_MODELS_KEY, JSON.stringify(updatedModels));
      localStorage.setItem(QUOTA_EXCEEDED_MODELS_DAY_KEY, today);
      setQuotaExceededModels(updatedModels);
      return true;
    } catch {
      return false;
    }
  };

  const handleAiScan = async () => {
    if (!epubFile || !apiKey.trim()) return;

    const controller = new AbortController();
    aiScanAbortController.current = controller;
    aiScanStartedAt.current = Date.now();
    setScanTimerActive(true);
    setAiScanElapsedSeconds(0);
    setScanDurationMs(null);
    setCompletionMetadata(null);
    setScanNotice(null);
    setLoading(true);
    setError(null);
    setResult(null);
    setAiScanProgress({
      current: 0,
      total: 1,
      completed: 0,
      concurrency: 2,
      message: 'Paketler hazırlanıyor...',
    });

    let completed = false;
    try {
      const form = new FormData();
      form.append('epub', epubFile);
      form.append('apiKey', apiKey.trim());
      form.append('model', geminiModel);
      form.append('thinkingLevel', thinkingLevel);
      form.append('dryRun', String(dryRun));
      if (customSystemPrompt.trim()) {
        form.append('customSystemPrompt', customSystemPrompt.trim());
      }

      const response = await fetch(`${API_BASE}/api/scan-with-ai-stream`, {
        method: 'POST',
        body: form,
        signal: controller.signal,
      });

      if (!response.ok) {
        const errorBody = (await response.json()) as { error?: string };
        throw new Error(errorBody.error || 'AI taraması başlatılamadı.');
      }

      if (!response.body) {
        throw new Error('Tarama sunucusundan ilerleme akışı alınamadı.');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let completedResult: ProcessResponse | null = null;

      const handleEvent = (frame: string) => {
        let eventName = 'message';
        const dataLines: string[] = [];

        for (const line of frame.split(/\r?\n/)) {
          if (line.startsWith('event:')) {
            eventName = line.slice(6).trim();
          } else if (line.startsWith('data:')) {
            dataLines.push(line.slice(5).trimStart());
          }
        }
        if (dataLines.length === 0) return;

        let payload: Record<string, unknown>;
        try {
          payload = JSON.parse(dataLines.join('\n')) as Record<string, unknown>;
        } catch {
          throw new Error('Tarama sunucusundan geçersiz bir yanıt alındı.');
        }

        if (eventName === 'progress') {
          setAiScanProgress({
            current: Number(payload.current) || 0,
            total: Number(payload.total) || 1,
            completed: Number(payload.completed) || 0,
            concurrency: Number(payload.concurrency) || 3,
            message:
              typeof payload.message === 'string'
                ? payload.message
                : 'Bölümler taranıyor...',
          });
        } else if (eventName === 'error') {
          throw new ScanStreamError(
            typeof payload.error === 'string'
              ? payload.error
              : 'AI taraması başarısız oldu.',
            typeof payload.statusCode === 'number'
              ? payload.statusCode
              : undefined,
            typeof payload.model === 'string' ? payload.model : undefined
          );
        } else if (eventName === 'complete') {
          if (
            !payload.stats ||
            !Array.isArray(payload.items) ||
            !Array.isArray(payload.log)
          ) {
            throw new Error('Tarama sunucusundan eksik sonuç alındı.');
          }
          completedResult = payload as unknown as ProcessResponse;
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        buffer += decoder.decode(value, { stream: !done });
        buffer = buffer.replace(/\r\n/g, '\n');

        let separator = buffer.indexOf('\n\n');
        while (separator !== -1) {
          handleEvent(buffer.slice(0, separator));
          buffer = buffer.slice(separator + 2);
          separator = buffer.indexOf('\n\n');
        }

        if (done) break;
      }

      if (buffer.trim()) handleEvent(buffer);
      const finalResult = completedResult as ProcessResponse | null;
      if (!finalResult) {
        throw new Error('AI taraması tamamlanmadan bağlantı sonlandı.');
      }
      const durationMs = Date.now() - (aiScanStartedAt.current ?? Date.now());
      const aiModels =
        finalResult.aiModels?.length
          ? finalResult.aiModels
          : [geminiModel];
      const usedThinkingLevel = finalResult.thinkingLevel ?? thinkingLevel;
      setResult({ ...finalResult, durationMs });
      setCompletionMetadata({
        durationMs,
        mode: 'ai',
        aiModels,
        thinkingLevel: usedThinkingLevel,
      });
      setScanDurationMs(durationMs);
      completed = true;
    } catch (err) {
      if (
        controller.signal.aborted ||
        (err instanceof Error && err.name === 'AbortError')
      ) {
        setScanNotice('Tarama kullanıcı tarafından durduruldu.');
      } else {
        const quotaStorageFailed =
          err instanceof ScanStreamError &&
          err.statusCode === 429 &&
          !rememberQuotaExceededModel(err.model ?? geminiModel);
        const message = err instanceof Error ? err.message : 'Bilinmeyen hata.';
        setError(
          quotaStorageFailed
            ? `${message} Günlük kota bilgisi tarayıcıya kaydedilemedi.`
            : message
        );
      }
    } finally {
      const startedAt = aiScanStartedAt.current;
      const elapsedMs =
        startedAt === null
          ? 0
          : Date.now() - startedAt;
      setAiScanElapsedSeconds(Math.floor(elapsedMs / 1000));
      if (completed || controller.signal.aborted) {
        setScanDurationMs(elapsedMs);
      }
      aiScanStartedAt.current = null;
      if (aiScanAbortController.current === controller) {
        aiScanAbortController.current = null;
      }
      setScanTimerActive(false);
      setLoading(false);
      setAiScanProgress(null);
    }
  };

  const handleStopAiScan = () => {
    aiScanAbortController.current?.abort();
  };

  const handleSubmit = async () => {
    if (!epubFile) return;
    if (inputMode === 'ai') {
      await handleAiScan();
      return;
    }

    const startedAt = Date.now();
    reportStartedAt.current = startedAt;
    setReportElapsedSeconds(0);
    setLoading(true);
    setError(null);
    setScanNotice(null);
    setResult(null);
    setScanDurationMs(null);
    setCompletionMetadata(null);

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
      const durationMs = Date.now() - startedAt;
      setCompletionMetadata({ durationMs, mode: 'report' });
      setResult({ ...(data as ProcessResponse), durationMs });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bilinmeyen hata.');
    } finally {
      setReportElapsedSeconds(
        Math.floor((Date.now() - startedAt) / 1000)
      );
      reportStartedAt.current = null;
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
            mode={inputMode}
            apiKey={apiKey}
            rememberApiKey={rememberApiKey}
            model={geminiModel}
            models={geminiModels}
            quotaExceededModels={quotaExceededModels}
            modelsLoading={geminiModelsLoading}
            modelsError={geminiModelsError}
            thinkingLevel={thinkingLevel}
            customSystemPrompt={customSystemPrompt}
            scanProgress={aiScanProgress}
            scanElapsedSeconds={aiScanElapsedSeconds}
            reportElapsedSeconds={reportElapsedSeconds}
            reportFile={reportFile}
            reportFiles={reportFiles}
            reportFilesLoading={reportFilesLoading}
            reportText={reportText}
            dryRun={dryRun}
            loading={loading}
            canSubmit={canSubmit}
            onModeChange={setInputMode}
            onApiKeyChange={handleApiKeyChange}
            onRememberApiKeyChange={handleRememberApiKeyChange}
            onModelChange={handleGeminiModelChange}
            onRefreshModels={() => {
              void loadGeminiModels(apiKey);
            }}
            onThinkingLevelChange={handleThinkingLevelChange}
            onCustomSystemPromptChange={setCustomSystemPrompt}
            onReportFileChange={handleReportFilesChange}
            onReportTextChange={handleReportTextChange}
            onDryRunChange={setDryRun}
            onSubmit={handleSubmit}
            onStop={handleStopAiScan}
          />
        </div>

        {error && (
          <div className="rounded-2xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-5 py-4 text-sm text-rose-700 dark:text-rose-300">
            {error}
          </div>
        )}

        {scanNotice && (
          <div
            className="rounded-2xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-5 py-4 text-sm text-amber-800 dark:text-amber-200"
            role="status"
          >
            {scanNotice}
            {scanDurationMs !== null &&
              ` Geçen süre: ${formatExportDuration(scanDurationMs)}`}
          </div>
        )}

        {result && (
          <div className="space-y-6">
            <StatsCards stats={result.stats} />

            <div className="flex flex-wrap items-center justify-end gap-3">
              {exportMetadata && (
                <div className="inline-flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600 shadow-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
                  <Clock className="h-4 w-4 shrink-0 text-indigo-500" />
                  <span>
                    ⏱ {formatCompletionDuration(exportMetadata.durationMs)}
                  </span>
                  {exportMetadata.mode === 'ai' && (
                    <span className="border-l border-slate-200 pl-2 dark:border-slate-700">
                      {exportMetadata.aiModels?.join(', ') || geminiModel}
                      {' · '}
                      {exportMetadata.thinkingLevel === 'low'
                        ? 'Düşük'
                        : exportMetadata.thinkingLevel === 'high'
                          ? 'Yüksek'
                          : 'Orta'}{' '}
                      düşünme seviyesi
                    </span>
                  )}
                </div>
              )}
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
                onClick={() => void handleDownloadZip()}
                disabled={zipLoading}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700 disabled:cursor-wait disabled:opacity-60"
              >
                {zipLoading ? (
                  <Clock className="h-4 w-4 animate-spin" />
                ) : (
                  <Archive className="h-4 w-4" />
                )}
                {zipLoading ? 'ZIP hazırlanıyor...' : 'Tümünü ZIP İndir'}
              </button>
              <button
                type="button"
                onClick={() =>
                  exportBlob(
                    buildMarkdownReport(
                      result,
                      exportMetadata ?? {
                        durationMs: result.durationMs ?? 0,
                        mode: 'report',
                      }
                    ),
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
              {generatedReportMarkdown && (
                <button
                  type="button"
                  onClick={() =>
                    exportBlob(
                      buildAiReportExport(
                        generatedReportMarkdown,
                        exportMetadata ?? {
                          durationMs: result.durationMs ?? 0,
                          mode: 'ai',
                          aiModels: result.aiModels,
                          thinkingLevel: result.thinkingLevel,
                        }
                      ),
                      'epub-fixer-ai-raporu.md',
                      'text/markdown;charset=utf-8'
                    )
                  }
                  className="inline-flex items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-sm font-medium text-indigo-700 transition-colors hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-300 dark:hover:bg-indigo-900/60"
                >
                  <FileCode2 className="h-4 w-4" />
                  AI Raporunu İndir (.md)
                </button>
              )}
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
