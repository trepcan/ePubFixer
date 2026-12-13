import { DEFAULT_EDITORIAL_PROMPT } from '../../shared/defaultPrompt.js';
import type { ProcessEpubOutput } from './epubProcessor.js';
import {
  extractSpineSections,
  processEpub,
  validateZipSignature,
} from './epubProcessor.js';
import type { GeminiModelCategory, GeminiModelOption } from '../../shared/types.js';

const GEMINI_API_BASE =
  'https://generativelanguage.googleapis.com/v1beta/models';
const DEFAULT_MODEL = 'gemini-2.5-flash';
const MAX_GROUP_CHARACTERS = 75_000;
const MAX_CONCURRENT_REQUESTS = 2;
const TRANSIENT_RETRY_DELAYS_MS = [4_000, 10_000, 20_000, 35_000];
const MIN_SECTION_CHARACTERS = 60;
const FRONT_MATTER_PATH =
  /(?:^|\/)(?:cover|title[-_ ]?page|copyright|colophon|imprint|toc|table[-_ ]?of[-_ ]?contents|contents|nav)(?:[-_.\/]|$)/i;

interface GeminiModelListResponse {
  models?: Array<{
    name?: string;
    displayName?: string;
    supportedGenerationMethods?: string[];
  }>;
}

interface GeminiResponse {
  promptFeedback?: {
    blockReason?: string;
  };
  candidates?: Array<{
    finishReason?: string;
    content?: {
      parts?: Array<{ text?: string; thought?: boolean }>;
    };
  }>;
}

export type ThinkingLevel = 'low' | 'medium' | 'high';

interface GeminiThinkingConfig {
  thinkingLevel?: 'LOW' | 'MEDIUM' | 'HIGH';
  thinkingBudget?: number;
}

interface ScanSection {
  path: string;
  text: string;
}

export class GeminiApiError extends Error {
  constructor(
    message: string,
    readonly statusCode: number,
    readonly model?: string
  ) {
    super(message);
    this.name = 'GeminiApiError';
  }
}

class GeminiNetworkError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GeminiNetworkError';
  }
}

class GeminiModelNotFoundError extends GeminiApiError {
  constructor(
    readonly model: string,
    message: string
  ) {
    super(`Gemini API Hatası (404): ${message}`, 404, model);
    this.name = 'GeminiModelNotFoundError';
  }
}

export interface ScanProgress {
  current: number;
  total: number;
  completed: number;
  concurrency: number;
  message: string;
}

export interface ScanEpubWithGeminiOptions {
  apiKey: string;
  model?: string;
  customPrompt?: string;
  thinkingLevel?: ThinkingLevel;
  dryRun?: boolean;
  epubFilename?: string;
  signal?: AbortSignal;
  onProgress?: (progress: ScanProgress) => void;
}

export interface ScanEpubWithGeminiOutput extends ProcessEpubOutput {
  generatedReportMarkdown: string;
}

interface GeminiReportResult {
  markdown: string;
  model: string;
}

function groupSections(sections: ScanSection[]): ScanSection[][] {
  const groups: ScanSection[][] = [];
  let current: ScanSection[] = [];
  let currentCharacters = 0;

  for (const section of sections) {
    const nextCharacters = currentCharacters + section.text.length;
    if (
      current.length > 0 &&
      nextCharacters > MAX_GROUP_CHARACTERS
    ) {
      groups.push(current);
      current = [];
      currentCharacters = 0;
    }
    current.push(section);
    currentCharacters += section.text.length;

    if (section.text.length > MAX_GROUP_CHARACTERS) {
      groups.push(current);
      current = [];
      currentCharacters = 0;
    }
  }

  if (current.length > 0) groups.push(current);
  return groups;
}

function stripCodeFence(markdown: string): string {
  return markdown
    .trim()
    .replace(/^```(?:markdown|md)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim();
}

async function getGoogleErrorMessage(response: Response): Promise<string> {
  try {
    const data = (await response.json()) as {
      error?: { message?: string };
    };
    return data.error?.message || response.statusText || 'Ayrıntı verilmedi.';
  } catch {
    return response.statusText || 'Google API yanıtı okunamadı.';
  }
}

function formatGeminiError(status: number, message: string): string {
  if (status === 401 || status === 403) {
    return `Gemini API anahtarı geçersiz veya erişim izni yok: ${message}`;
  }
  if (status === 429) {
    return `Gemini API kullanım kotası aşıldı. Kota ve faturalandırma ayarlarını kontrol edin. (${message})`;
  }
  return `Gemini API Hatası (${status}): ${message}`;
}

const NON_TEXT_MODEL_TERMS = [
  'banana',
  'image',
  'imagen',
  'veo',
  'lyria',
  'music',
  'transcribe',
  'tts',
  'audio',
  'speech',
  'embedding',
  'robotics',
  'computer-use',
  'computer use',
  'antigravity',
  'deep-research',
  'deep research',
  'aqa',
  'bisheng',
  'learnlm',
  'moderation',
  'custom tools',
  'custom-tools',
];
const MODEL_CATEGORY_ORDER: Record<GeminiModelCategory, number> = {
  fast: 0,
  pro: 1,
  other: 2,
};

function classifyGeminiModel(
  id: string,
  displayName: string
): GeminiModelCategory {
  const name = `${id} ${displayName}`.toLowerCase();
  if (/(flash|lite)/i.test(name)) return 'fast';
  if (/(pro|ultra|hydrogen|carbon|argon)/i.test(name)) return 'pro';
  return 'other';
}

function hasUnstableMarker(model: GeminiModelOption): boolean {
  return /preview|exp/i.test(`${model.id} ${model.displayName}`);
}

function hasDateSuffix(id: string): boolean {
  return /(?:[-_.]\d{4}[-_.]\d{2}(?:[-_.]\d{2})?|[-_.]\d{8}|[-_.]\d{2}[-_.]\d{2})$/i.test(
    id
  );
}

function getVersionScore(model: GeminiModelOption): number {
  const names = [model.id, model.displayName];
  let score = 0;
  for (const name of names) {
    const match = /(?:gemini|gemma)[-_ ](\d+)(?:[._-](\d+))?/i.exec(name);
    if (match) {
      score = Math.max(
        score,
        Number(match[1]) * 100 + Number(match[2] ?? 0) * 10
      );
    }
  }
  if (score === 0 && names.some((name) => /\blatest\b/i.test(name))) {
    score = 390;
  }

  const combinedName = `${model.id} ${model.displayName}`;
  if (!hasUnstableMarker(model)) score += 5;
  if (/(flash|pro)/i.test(combinedName) && !/lite/i.test(combinedName)) {
    score += 2;
  }
  if (/^gemini-/i.test(model.id)) score += 1;
  return score;
}

function modelFamilyOrder(model: GeminiModelOption): number {
  const name = `${model.id} ${model.displayName}`.toLowerCase();
  if (name.includes('hydrogen')) return 0;
  if (name.includes('carbon')) return 1;
  if (name.includes('argon')) return 2;
  return 3;
}

function compareDuplicateModels(
  left: GeminiModelOption,
  right: GeminiModelOption
): number {
  const stabilityDifference =
    Number(hasUnstableMarker(left)) - Number(hasUnstableMarker(right));
  if (stabilityDifference !== 0) return stabilityDifference;

  const dateDifference =
    Number(hasDateSuffix(left.id)) - Number(hasDateSuffix(right.id));
  if (dateDifference !== 0) return dateDifference;

  const scoreDifference = getVersionScore(right) - getVersionScore(left);
  if (scoreDifference !== 0) return scoreDifference;
  return left.id.localeCompare(right.id);
}

function compareModelVersions(
  left: GeminiModelOption,
  right: GeminiModelOption
): number {
  const scoreDifference = getVersionScore(right) - getVersionScore(left);
  if (scoreDifference !== 0) return scoreDifference;

  const familyDifference = modelFamilyOrder(left) - modelFamilyOrder(right);
  if (familyDifference !== 0) return familyDifference;
  return left.displayName.localeCompare(right.displayName);
}

export async function listGeminiModels(
  apiKey: string,
  signal?: AbortSignal
): Promise<GeminiModelOption[]> {
  const cleanApiKey = apiKey.trim();
  if (!cleanApiKey) {
    throw new GeminiApiError('Gemini API anahtarı zorunludur.', 400);
  }

  let response: Response;
  try {
    response = await fetch(
      `${GEMINI_API_BASE}?key=${encodeURIComponent(cleanApiKey)}`,
      { signal }
    );
  } catch (error) {
    if (signal?.aborted || (error instanceof Error && error.name === 'AbortError')) {
      throw error;
    }
    throw new GeminiNetworkError('Gemini API model listesine ulaşılamadı.');
  }

  if (!response.ok) {
    const errorMessage = await getGoogleErrorMessage(response);
    throw new GeminiApiError(
      formatGeminiError(response.status, errorMessage),
      response.status
    );
  }

  const payload = (await response.json()) as GeminiModelListResponse;
  const eligibleModels = (payload.models ?? [])
    .filter(
      (
        model
      ): model is {
        name: string;
        displayName?: string;
        supportedGenerationMethods?: string[];
      } =>
        typeof model.name === 'string' &&
        model.supportedGenerationMethods?.includes('generateContent') === true
    )
    .map(
      (model): GeminiModelOption => {
        const id = model.name.replace(/^models\//, '');
        const displayName = model.displayName || id;
        return {
          id,
          displayName,
          category: classifyGeminiModel(id, displayName),
        };
      }
    )
    .filter((model) => {
      const id = model.id.toLowerCase();
      const name = `${model.id} ${model.displayName}`.toLowerCase();
      return (
        /^gem(?:ini|ma)-/.test(id) &&
        !NON_TEXT_MODEL_TERMS.some((term) => name.includes(term))
      );
    });

  const uniqueModels = new Map<string, GeminiModelOption>();
  for (const model of eligibleModels) {
    const displayNameKey = model.displayName.trim().toLowerCase();
    const existing = uniqueModels.get(displayNameKey);
    if (!existing || compareDuplicateModels(model, existing) < 0) {
      uniqueModels.set(displayNameKey, model);
    }
  }

  return [...uniqueModels.values()].sort((left, right) => {
    const categoryDifference =
      MODEL_CATEGORY_ORDER[left.category] - MODEL_CATEGORY_ORDER[right.category];
    return categoryDifference || compareModelVersions(left, right);
  });
}

function getThinkingConfig(
  model: string,
  level: ThinkingLevel
): GeminiThinkingConfig | undefined {
  if (/^gemini-3(?:-|$)/i.test(model)) {
    const apiThinkingLevel: Record<
      ThinkingLevel,
      'LOW' | 'MEDIUM' | 'HIGH'
    > = {
      low: 'LOW',
      medium: 'MEDIUM',
      high: 'HIGH',
    };
    return { thinkingLevel: apiThinkingLevel[level] };
  }
  if (/^gemini-2\.5(?:-|$)/i.test(model)) {
    const thinkingBudget = {
      low: 1024,
      medium: 8192,
      high: 24576,
    } satisfies Record<ThinkingLevel, number>;
    return { thinkingBudget: thinkingBudget[level] };
  }
  return undefined;
}

async function requestGeminiReportOnce(
  model: string,
  apiKey: string,
  systemPrompt: string,
  group: ScanSection[],
  thinkingConfig?: GeminiThinkingConfig,
  signal?: AbortSignal
): Promise<string> {
  const source = group
    .map((section) => `--- DOSYA: ${section.path} ---\n${section.text}`)
    .join('\n\n');

  let response: Response;
  try {
    response = await fetch(
      `${GEMINI_API_BASE}/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: systemPrompt }],
          },
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: `Aşağıdaki EPUB bölümlerini incele ve istenen biçimde tek bir Markdown raporu üret.\n\n${source}`,
                },
              ],
            },
          ],
          generationConfig: {
            temperature: 0.1,
            maxOutputTokens: 65536,
            ...(thinkingConfig ? { thinkingConfig } : {}),
          },
          safetySettings: [
            {
              category: 'HARM_CATEGORY_HARASSMENT',
              threshold: 'BLOCK_ONLY_HIGH',
            },
            {
              category: 'HARM_CATEGORY_HATE_SPEECH',
              threshold: 'BLOCK_ONLY_HIGH',
            },
            {
              category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT',
              threshold: 'BLOCK_ONLY_HIGH',
            },
            {
              category: 'HARM_CATEGORY_DANGEROUS_CONTENT',
              threshold: 'BLOCK_ONLY_HIGH',
            },
          ],
        }),
        signal,
      }
    );
  } catch (error) {
    if (signal?.aborted || (error instanceof Error && error.name === 'AbortError')) {
      throw error;
    }
    throw new GeminiNetworkError(
      'Gemini API bağlantısı kurulamadı. Ağ bağlantınızı kontrol edin.'
    );
  }

  if (!response.ok) {
    const errorMessage = await getGoogleErrorMessage(response);
    if (response.status === 404) {
      throw new GeminiModelNotFoundError(model, errorMessage);
    }
    throw new GeminiApiError(
      formatGeminiError(response.status, errorMessage),
      response.status,
      model
    );
  }

  const payload = (await response.json()) as GeminiResponse;
  const candidate = payload.candidates?.[0];
  const text = candidate?.content?.parts
    ?.filter((part) => part.thought !== true)
    .map((part) => part.text ?? '')
    .join('')
    .trim();
  if (!text) {
    const finishReason = candidate?.finishReason ?? 'UNKNOWN';
    const blockReason = payload.promptFeedback?.blockReason ?? 'NONE';
    throw new Error(
      `Gemini yanıt üretmedi (Sebep: ${finishReason} / ${blockReason}).`
    );
  }

  const markdown = stripCodeFence(text);
  if (!/^#\s+Editör Raporu\b/im.test(markdown)) {
    throw new Error('Gemini yanıtı beklenen Editör Raporu biçiminde değil.');
  }
  return markdown;
}

async function requestGeminiReport(
  model: string,
  apiKey: string,
  systemPrompt: string,
  group: ScanSection[],
  thinkingLevel: ThinkingLevel,
  signal?: AbortSignal
): Promise<string> {
  const thinkingConfig = getThinkingConfig(model, thinkingLevel);
  try {
    return await requestGeminiReportOnce(
      model,
      apiKey,
      systemPrompt,
      group,
      thinkingConfig,
      signal
    );
  } catch (error) {
    if (
      thinkingConfig &&
      error instanceof GeminiApiError &&
      error.statusCode === 400
    ) {
      return requestGeminiReportOnce(
        model,
        apiKey,
        systemPrompt,
        group,
        undefined,
        signal
      );
    }
    throw error;
  }
}

async function requestWithModelFallback(
  model: string,
  apiKey: string,
  systemPrompt: string,
  group: ScanSection[],
  thinkingLevel: ThinkingLevel,
  signal?: AbortSignal
): Promise<GeminiReportResult> {
  try {
    const markdown = await requestGeminiReport(
      model,
      apiKey,
      systemPrompt,
      group,
      thinkingLevel,
      signal
    );
    return { markdown, model };
  } catch (error) {
    if (!(error instanceof GeminiModelNotFoundError)) throw error;

    const availableModels = await listGeminiModels(apiKey, signal);
    const preferredFallback =
      availableModels.find((candidate) => candidate.id === 'gemini-2.5-flash') ??
      availableModels.find((candidate) =>
        candidate.id.toLowerCase().includes('gemini-2.5-flash')
      );
    const fallbackIds = [
      preferredFallback?.id,
      ...availableModels.map((candidate) => candidate.id),
    ].filter(
      (candidate, index, candidates): candidate is string =>
        Boolean(candidate) &&
        candidate !== model &&
        candidates.indexOf(candidate) === index
    );

    if (fallbackIds.length === 0) throw error;

    let lastModelError: GeminiModelNotFoundError = error;
    for (const fallbackId of fallbackIds) {
      try {
        const markdown = await requestGeminiReport(
          fallbackId,
          apiKey,
          systemPrompt,
          group,
          thinkingLevel,
          signal
        );
        return { markdown, model: fallbackId };
      } catch (fallbackError) {
        if (!(fallbackError instanceof GeminiModelNotFoundError)) {
          throw fallbackError;
        }
        lastModelError = fallbackError;
      }
    }

    throw lastModelError;
  }
}

function abortError(signal: AbortSignal): Error {
  return signal.reason instanceof Error
    ? signal.reason
    : new DOMException('Tarama kullanıcı tarafından durduruldu.', 'AbortError');
}

function throwIfAborted(signal: AbortSignal): void {
  if (signal.aborted) throw abortError(signal);
}

function waitForRetry(delayMs: number, signal: AbortSignal): Promise<void> {
  throwIfAborted(signal);

  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, delayMs);
    const onAbort = () => {
      clearTimeout(timeout);
      reject(abortError(signal));
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

async function requestGroupWithRetry(
  model: string,
  apiKey: string,
  systemPrompt: string,
  group: ScanSection[],
  thinkingLevel: ThinkingLevel,
  signal: AbortSignal,
  onRetry: (message: string) => void
): Promise<GeminiReportResult> {
  let activeModel = model;
  for (let attempt = 1; attempt <= TRANSIENT_RETRY_DELAYS_MS.length + 1; attempt += 1) {
    throwIfAborted(signal);
    try {
      return await requestWithModelFallback(
        activeModel,
        apiKey,
        systemPrompt,
        group,
        thinkingLevel,
        signal
      );
    } catch (error) {
      const status =
        error instanceof GeminiApiError ? error.statusCode : undefined;
      const transient =
        error instanceof GeminiNetworkError ||
        status === 429 ||
        status === 500 ||
        status === 503;

      if (status === 503 && attempt === 3 && /(?:pro|preview)/i.test(activeModel)) {
        activeModel = DEFAULT_MODEL;
        onRetry(
          `Model ${model} üçün 3. denemede 503 alındı; bu paket ${DEFAULT_MODEL} ile yeniden deneniyor...`
        );
        continue;
      }

      if (!transient || attempt > TRANSIENT_RETRY_DELAYS_MS.length) {
        throw error;
      }

      const baseDelay = TRANSIENT_RETRY_DELAYS_MS[attempt - 1];
      const delayMs = baseDelay + Math.floor(Math.random() * 1_000);
      const delaySeconds = Math.ceil(delayMs / 1_000);
      const reason = status
        ? `Sunucu yoğun (${status})`
        : 'Geçici ağ bağlantı hatası';
      onRetry(
        `${reason}, ${delaySeconds} sn sonra yeniden deneniyor (Deneme ${attempt}/4)...`
      );
      await waitForRetry(delayMs, signal);
    }
  }
  throw new Error('Gemini isteği yeniden deneme sınırına ulaştı.');
}

export async function scanEpubWithGemini(
  epubBuffer: Buffer,
  options: ScanEpubWithGeminiOptions
): Promise<ScanEpubWithGeminiOutput> {
  const apiKey = options.apiKey.trim();
  if (!apiKey) {
    throw new Error('Gemini API anahtarı zorunludur.');
  }
  validateZipSignature(epubBuffer, options.epubFilename);

  const model = (options.model ?? DEFAULT_MODEL).replace(/^models\//, '');
  if (!/^[A-Za-z0-9._-]+$/.test(model)) {
    throw new Error('Gemini model adı geçersiz.');
  }
  const thinkingLevel = options.thinkingLevel ?? 'medium';
  if (!['low', 'medium', 'high'].includes(thinkingLevel)) {
    throw new Error('Düşünme seviyesi low, medium veya high olmalıdır.');
  }

  const extractedSections = await extractSpineSections(epubBuffer);
  const sections = extractedSections.filter(
    ({ path, text }) =>
      text.length >= MIN_SECTION_CHARACTERS && !FRONT_MATTER_PATH.test(path)
  );
  if (sections.length === 0) {
    throw new Error('EPUB omurgasında taranabilecek yeterli bölüm metni bulunamadı.');
  }

  const groups = groupSections(sections);
  const customPrompt = options.customPrompt?.trim();
  const basePrompt = customPrompt
    ? `${DEFAULT_EDITORIAL_PROMPT}\n\nEk kullanıcı yönlendirmesi (üstteki rapor biçimini ve nesnellik kurallarını değiştirme):\n${customPrompt}`
    : DEFAULT_EDITORIAL_PROMPT;
  const systemPrompt =
    `${basePrompt}\n\n` +
    'Mevcut Hali ve Önerilen Düzeltme değerlerini ters tırnak (`) veya ekstra tırnak içine ALMA; metni doğrudan düz metin olarak yaz.';
  const reports = new Array<string>(groups.length);
  const usedModels = new Set<string>();
  const concurrency = Math.min(MAX_CONCURRENT_REQUESTS, groups.length);
  const controller = new AbortController();
  const abortFromCaller = () => controller.abort(options.signal?.reason);
  if (options.signal?.aborted) {
    abortFromCaller();
  } else {
    options.signal?.addEventListener('abort', abortFromCaller, { once: true });
  }

  let nextGroup = 0;
  let completed = 0;
  let failure: unknown;
  const worker = async () => {
    while (!controller.signal.aborted) {
      const index = nextGroup;
      nextGroup += 1;
      if (index >= groups.length) return;

      options.onProgress?.({
        current: index + 1,
        total: groups.length,
        completed,
        concurrency,
        message: `Paket ${index + 1}/${groups.length} işleniyor (${concurrency} paralel)...`,
      });

      try {
        const groupResult = await requestGroupWithRetry(
          model,
          apiKey,
          systemPrompt,
          groups[index],
          thinkingLevel,
          controller.signal,
          (message) =>
            options.onProgress?.({
              current: index + 1,
              total: groups.length,
              completed,
              concurrency,
              message,
            })
        );
        reports[index] = groupResult.markdown;
        usedModels.add(groupResult.model);
        completed += 1;
        options.onProgress?.({
          current: index + 1,
          total: groups.length,
          completed,
          concurrency,
          message: `Paket ${index + 1}/${groups.length} tamamlandı (${concurrency} paralel)...`,
        });
      } catch (error) {
        failure ??= error;
        if (!controller.signal.aborted) controller.abort(error);
        return;
      }
    }
  };

  try {
    await Promise.all(
      Array.from({ length: concurrency }, () => worker())
    );
    if (options.signal?.aborted) throw abortError(options.signal);
    if (failure) throw failure;
  } finally {
    options.signal?.removeEventListener('abort', abortFromCaller);
  }

  options.onProgress?.({
    current: groups.length,
    total: groups.length,
    completed: groups.length,
    concurrency,
    message: 'AI raporu mevcut EPUB düzeltme hattından geçiriliyor...',
  });
  const generatedReportMarkdown = reports.join('\n\n');
  const result = await processEpub({
    epubBuffer,
    epubFilename: options.epubFilename,
    reportText: generatedReportMarkdown,
    dryRun: options.dryRun ?? false,
  });
  result.response.generatedReportMarkdown = generatedReportMarkdown;
  result.response.aiModels = [...usedModels];
  result.response.thinkingLevel = thinkingLevel;

  return { ...result, generatedReportMarkdown };
}
