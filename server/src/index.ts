import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import multer from 'multer';
import dotenv from 'dotenv';
import { MAX_UPLOAD_BYTES, processEpub } from './epubProcessor.js';
import { APP_VERSION } from '../../shared/version.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const JOB_TTL_MS = 30 * 60 * 1000; // 30 minutes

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

export function createApp() {
  const app = express();
  app.use(cors());

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: MAX_UPLOAD_BYTES,
      fieldSize: 20 * 1024 * 1024,
    },
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, status: 'ok', version: APP_VERSION });
  });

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
          dryRunRaw === undefined ? true : String(dryRunRaw).toLowerCase() !== 'false';

        const result = await processEpub({
          epubBuffer: epubFile.buffer,
          epubFilename: epubFile.originalname,
          reportText,
          dryRun,
        });

        if (!dryRun && result.outputBuffer && result.outputFilename) {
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
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
  const port = Number(process.env.PORT || 3001);
  const app = createApp();
  const timer = setInterval(cleanupExpiredJobs, 5 * 60 * 1000);
  timer.unref();
  app.listen(port, () => {
    console.log(`EPUB Auto-Fixer API listening on http://localhost:${port}`);
  });
}
