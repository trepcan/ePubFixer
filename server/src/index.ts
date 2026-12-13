import crypto from 'node:crypto';
import { exec } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import multer from 'multer';
import dotenv from 'dotenv';
import {
  MAX_UPLOAD_BYTES,
  processEpub,
  type ProcessEpubOutput,
} from './epubProcessor.js';
import {
  GeminiApiError,
  listGeminiModels,
  scanEpubWithGemini,
  type ThinkingLevel,
} from './aiScanner.js';
import { embeddedAssets } from './embeddedAssets.js';
import { APP_VERSION } from '../../shared/version.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

interface SeaApi {
  isSea(): boolean;
}

const require = createRequire(process.execPath);
const seaApi = (() => {
  try {
    return require('node:sea') as SeaApi;
  } catch (error) {
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 'MODULE_NOT_FOUND'
    ) {
      return undefined;
    }
    throw error;
  }
})();
const isSea = seaApi?.isSea() ?? false;
const useEmbeddedAssets =
  process.env.EPUB_FIXER_EMBEDDED === '1' || isSea;

const isPkg = Boolean(
  (process as NodeJS.Process & { pkg?: boolean }).pkg
);
const clientDistPath = useEmbeddedAssets
  ? undefined
  : isPkg
    ? path.join(__dirname, '../../public')
    : [
        path.resolve(__dirname, '../../public'),
        path.resolve(__dirname, '../../client/dist'),
        path.resolve(__dirname, '../../../../client/dist'),
      ].find((candidate) => fs.existsSync(candidate)) ??
      path.resolve(__dirname, '../../client/dist');

const JOB_TTL_MS = 30 * 60 * 1000; // 30 minutes
const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';

function isThinkingLevel(value: unknown): value is ThinkingLevel {
  return value === 'low' || value === 'medium' || value === 'high';
}

interface StoredJob {
  filePath: string;
  filename: string;
  expiresAt: number;
}

const jobs = new Map<string, StoredJob>();
const jobTmpDir = path.join(os.tmpdir(), 'epub-fixer-jobs');
fs.mkdirSync(jobTmpDir, { recursive: true });

function cleanupExpiredJobs(): void {
  const now = Date.now();
  for (const [jobId, job] of jobs.entries()) {
    if (now >= job.expiresAt) {
      jobs.delete(jobId);
      fs.rm(job.filePath, { force: true }, () => {});
    }
  }
}

async function attachDownloadUrl(result: ProcessEpubOutput): Promise<void> {
  if (!result.outputBuffer || !result.outputFilename) return;

  const jobId = crypto.randomUUID();
  const filePath = path.join(jobTmpDir, `${jobId}.epub`);
  await fs.promises.writeFile(filePath, result.outputBuffer);
  jobs.set(jobId, {
    filePath,
    filename: result.outputFilename,
    expiresAt: Date.now() + JOB_TTL_MS,
  });
  result.response.downloadUrl = `/api/download/${jobId}`;
}

function sendSseEvent(
  res: express.Response,
  event: string,
  data: unknown
): void {
  if (res.destroyed || res.writableEnded) return;
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

export function createApp() {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '32kb' }));

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: MAX_UPLOAD_BYTES,
      fieldSize: 20 * 1024 * 1024,
    },
  });
  const aiUpload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: MAX_UPLOAD_BYTES,
      fieldSize: 128 * 1024,
      fields: 5,
    },
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, status: 'ok', version: APP_VERSION });
  });

  app.post('/api/gemini-models', async (req, res) => {
    const apiKey =
      typeof req.body?.apiKey === 'string' ? req.body.apiKey.trim() : '';
    if (!apiKey) {
      res.status(400).json({ error: 'Gemini API anahtarı zorunludur.' });
      return;
    }

    try {
      const models = await listGeminiModels(apiKey);
      res.json({ models });
    } catch (err) {
      if (err instanceof GeminiApiError) {
        res.status(err.statusCode >= 400 && err.statusCode <= 599 ? err.statusCode : 502)
          .json({ error: err.message });
        return;
      }
      const message =
        err instanceof Error
          ? err.message
          : 'Gemini model listesi alınırken bilinmeyen bir hata oluştu.';
      res.status(502).json({ error: message });
    }
  });

  app.post(
    '/api/scan-with-ai-stream',
    aiUpload.single('epub'),
    async (req, res) => {
      const epubFile = req.file;
      if (!epubFile) {
        res.status(400).json({ error: 'EPUB dosyası zorunludur.' });
        return;
      }

      const apiKey =
        typeof req.body?.apiKey === 'string' ? req.body.apiKey.trim() : '';
      if (!apiKey) {
        res.status(400).json({ error: 'Gemini API anahtarı zorunludur.' });
        return;
      }

      const model =
        typeof req.body?.model === 'string' && req.body.model
          ? req.body.model
          : DEFAULT_GEMINI_MODEL;
      const cleanModel = model.replace(/^models\//, '');
      if (!/^[A-Za-z0-9._-]+$/.test(cleanModel)) {
        res.status(400).json({ error: 'Desteklenmeyen Gemini modeli seçildi.' });
        return;
      }

      const customPrompt =
        typeof req.body?.customSystemPrompt === 'string'
          ? req.body.customSystemPrompt
          : undefined;
      const requestedThinkingLevel = req.body?.thinkingLevel;
      const thinkingLevel =
        requestedThinkingLevel === undefined
          ? 'medium'
          : requestedThinkingLevel;
      if (!isThinkingLevel(thinkingLevel)) {
        res
          .status(400)
          .json({ error: 'Düşünme seviyesi low, medium veya high olmalıdır.' });
        return;
      }
      const dryRun =
        req.body?.dryRun === undefined
          ? false
          : String(req.body.dryRun).toLowerCase() !== 'false';

      res.status(200);
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders();

      const scanController = new AbortController();
      const abortDisconnectedScan = () => {
        if (!res.writableEnded) scanController.abort();
      };
      res.once('close', abortDisconnectedScan);
      req.once('aborted', abortDisconnectedScan);

      try {
        cleanupExpiredJobs();
        const result = await scanEpubWithGemini(epubFile.buffer, {
          apiKey,
          model: cleanModel,
          customPrompt,
          thinkingLevel,
          dryRun,
          epubFilename: epubFile.originalname,
          signal: scanController.signal,
          onProgress: (progress) => sendSseEvent(res, 'progress', progress),
        });
        await attachDownloadUrl(result);
        sendSseEvent(res, 'complete', result.response);
      } catch (err) {
        if (!scanController.signal.aborted) {
          const message =
            err instanceof Error ? err.message : 'Bilinmeyen sunucu hatası.';
          sendSseEvent(res, 'error', {
            error: message,
            statusCode: err instanceof GeminiApiError ? err.statusCode : undefined,
            model: err instanceof GeminiApiError ? err.model : undefined,
          });
        }
      } finally {
        res.off('close', abortDisconnectedScan);
        req.off('aborted', abortDisconnectedScan);
        if (!res.destroyed && !res.writableEnded) res.end();
      }
    }
  );

  app.post(
    '/api/process-epub',
    upload.fields([
      { name: 'epub', maxCount: 1 },
      { name: 'report', maxCount: 1 },
    ]),
    async (req, res) => {
      try {
        cleanupExpiredJobs();

        const files = req.files as
          | Record<string, Express.Multer.File[]>
          | undefined;
        const epubFile = files?.epub?.[0];
        if (!epubFile) {
          res.status(400).json({ error: 'EPUB dosyası zorunludur.' });
          return;
        }

        const reportFile = files?.report?.[0];
        const reportTextBody =
          typeof req.body?.reportText === 'string' ? req.body.reportText : '';
        const reportText = reportFile
          ? reportFile.buffer.toString('utf8')
          : reportTextBody;

        if (!reportText.trim()) {
          res
            .status(400)
            .json({ error: 'Rapor dosyası veya rapor metni zorunludur.' });
          return;
        }

        const dryRunRaw = req.body?.dryRun;
        const dryRun =
          dryRunRaw === undefined ? false : String(dryRunRaw).toLowerCase() !== 'false';

        const result = await processEpub({
          epubBuffer: epubFile.buffer,
          epubFilename: epubFile.originalname,
          reportText,
          dryRun,
        });

        await attachDownloadUrl(result);

        res.json(result.response);
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Bilinmeyen sunucu hatası.';
        res.status(400).json({ error: message });
      }
    }
  );

  app.get('/api/download/:jobId', async (req, res) => {
    cleanupExpiredJobs();
    const job = jobs.get(req.params.jobId);
    if (!job || !fs.existsSync(job.filePath)) {
      res.status(404).json({ error: 'Dosya bulunamadı veya süresi doldu.' });
      return;
    }

    res.download(job.filePath, job.filename);
  });

  if (useEmbeddedAssets) {
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }

      const requestedPath = req.path === '/' ? '/index.html' : req.path;
      const asset = embeddedAssets[requestedPath];
      if (asset) {
        res.setHeader('Content-Type', asset.contentType);
        res.send(Buffer.from(asset.content, 'base64'));
        return;
      }

      if (path.extname(req.path)) {
        res.status(404).end();
        return;
      }

      const indexAsset = embeddedAssets['/index.html'];
      if (!indexAsset) {
        next(new Error('Gömülü istemci dosyaları bulunamadı.'));
        return;
      }
      res.setHeader('Content-Type', indexAsset.contentType);
      res.send(Buffer.from(indexAsset.content, 'base64'));
    });
  } else {
    app.use(express.static(clientDistPath!));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      res.sendFile(path.join(clientDistPath!, 'index.html'), (err) => {
        if (err) next(err);
      });
    });
  }

  // Multer error handler (e.g. >100MB upload)
  app.use(
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction
    ) => {
      if (err instanceof multer.MulterError) {
        res.status(400).json({
          error:
            err.code === 'LIMIT_FILE_SIZE'
              ? 'Dosya boyutu 100 MB sınırını aşıyor.'
              : err.message,
        });
        return;
      }
      const message = err instanceof Error ? err.message : 'Sunucu hatası.';
      res.status(500).json({ error: message });
    }
  );

  return app;
}

const isMain =
  isPkg ||
  isSea ||
  (process.argv[1] &&
    path.resolve(process.argv[1]) ===
      path.resolve(fileURLToPath(import.meta.url)));

if (isMain) {
  const port = Number(process.env.PORT || 3001);
  const app = createApp();
  const timer = setInterval(cleanupExpiredJobs, 5 * 60 * 1000);
  timer.unref();
  const server = app.listen(port, () => {
    const address = server.address();
    const listeningPort =
      typeof address === 'object' && address ? address.port : port;
    const url = `http://localhost:${listeningPort}`;
    console.log(
      `EPUB Auto-Fixer çalışıyor: ${url} (Kapatmak için bu pencereyi kapatın veya Ctrl+C basın)`
    );

    if (process.env.NO_OPEN === '1' || process.env.NODE_ENV === 'test') {
      return;
    }

    const openCommand =
      process.platform === 'win32'
        ? `start "" "${url}"`
        : process.platform === 'darwin'
          ? `open "${url}"`
          : `xdg-open "${url}"`;
    exec(openCommand, (err) => {
      if (err) {
        console.error(`Tarayıcı açılamadı: ${err.message}`);
      }
    });
  });
}
