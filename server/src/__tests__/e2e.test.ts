import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { describe, it, expect, vi } from 'vitest';
import JSZip from 'jszip';
import * as cheerio from 'cheerio';
import { XMLValidator } from 'fast-xml-parser';
import { processEpub, validateZipSignature } from '../epubProcessor.js';
import { parseReport, stripWrapperTicks } from '../reportParser.js';
import { scanEpubWithGemini } from '../aiScanner.js';
import { createApp } from '../index.js';
import type { ProcessResponse } from '../../../shared/types.js';
import { APP_VERSION } from '../../../shared/version.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const fixtureReportPath = path.resolve(
  __dirname,
  '../../../fixtures/ornek-rapor.md'
);

async function createSampleEpub(
  expandedSections = false,
  oversizedFirstSection = false
): Promise<Buffer> {
  const zip = new JSZip();
  const randomText = (length: number) =>
    Array.from({ length }, () =>
      String.fromCharCode(97 + Math.floor(Math.random() * 26))
    ).join('');
  const expandedSection = expandedSections
    ? `<p>${randomText(42_000)}</p>`
    : '';
  const firstExpandedSection = oversizedFirstSection
    ? `<p>${randomText(80_000)}</p>`
    : expandedSection;

  zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });

  zip.file(
    'META-INF/container.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`
  );

  zip.file(
    'OEBPS/content.opf',
    `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:title>Örnek Kitap</dc:title>
    <dc:language>tr</dc:language>
  </metadata>
  <manifest>
    <item id="b1" href="bolum1.xhtml" media-type="application/xhtml+xml"/>
    <item id="b2" href="bolum2.xhtml" media-type="application/xhtml+xml"/>
    <item id="fn" href="dipnotlar.xhtml" media-type="application/xhtml+xml"/>
  </manifest>
  <spine>
    <itemref idref="b1"/>
    <itemref idref="b2"/>
    <itemref idref="fn"/>
  </spine>
</package>`
  );

  zip.file(
    'OEBPS/bolum1.xhtml',
    `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml">
<head><title>Bölüm 1</title></head>
<body>
  ${
    expandedSections
  ? firstExpandedSection
      : `
  <p>Kitabın giriş bölümünde herşey yolundaydı ve hava açıktı.</p>
  <p>Odaya girdi, pencereden dışarı bakarak biran duraksadı ve nefes aldı.</p>
  <p>Daha sonra masadaki notu biran önce okumaya karar verdi.</p>
  <p>Bu cümlede anlam bütünlüğü zayıf görünüyor.</p>
  <p>Yazar bu eserini 1990'da yayımladı.</p>`
  }
</body>
</html>`
  );

  zip.file(
    'OEBPS/bolum2.xhtml',
    `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml">
<head><title>Bölüm 2</title></head>
<body>
  ${
    expandedSections
      ? expandedSection
      : `
  <p>Bu gerçekten <em>çok</em> önemli bir meseleydi.</p>
  <p>Belki de yarın sabah yola çıkmalıyız.</p>
  <p class="son">Kitabın son sayfasında
    Madeleine&#8217;nin mektubu duruyordu.</p>`
  }
</body>
</html>`
  );

  zip.file(
    'OEBPS/dipnotlar.xhtml',
    `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml">
<head><title>Dipnotlar</title></head>
<body>
  ${
    expandedSections
      ? expandedSection
      : `
  <p>1. Örnek dipnot metni.&nbsp;Ek bilgi.</p>
  <p>2. Ayrıntılar için Kaynakca kısmına bakınız.</p>`
  }
</body>
</html>`
  );

  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

function readFirstZipEntryInfo(buf: Buffer): {
  filename: string;
  compressionMethod: number;
} {
  // ZIP local file header signature: 0x04034b50
  expect(buf.readUInt32LE(0)).toBe(0x04034b50);
  const compressionMethod = buf.readUInt16LE(8);
  const fileNameLength = buf.readUInt16LE(26);
  const filename = buf.subarray(30, 30 + fileNameLength).toString('utf8');
  return { filename, compressionMethod };
}

describe('EPUB Auto-Fixer E2E', () => {
  it('reports the service status and centralized application version', async () => {
    const app = createApp();
    const server = await new Promise<http.Server>((resolve) => {
      const s = app.listen(0, () => resolve(s));
    });

    try {
      const addr = server.address() as { port: number };
      const res = await fetch(`http://localhost:${addr.port}/api/health`);

      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({
        ok: true,
        status: 'ok',
        version: APP_VERSION,
      });
    } finally {
      server.close();
    }
  });

  it('processes sample EPUB + report, preserves mimetype STORE, handles Replace-All-forbidden, <em> fallback, and idempotence', async () => {
    const epubBuffer = await createSampleEpub();
    const reportText = fs.readFileSync(fixtureReportPath, 'utf8');

    // 1. Dry-run first
    const dryResult = await processEpub({
      epubBuffer,
      epubFilename: 'ornek.epub',
      reportText,
      dryRun: true,
    });

    expect(dryResult.outputBuffer).toBeUndefined();
    expect(dryResult.response.stats.toplam).toBe(8);
    expect(dryResult.response.stats.duzeltilen).toBe(6);
    expect(dryResult.response.stats.atlananManuel).toBe(1);
    expect(dryResult.response.stats.atlananOneri).toBe(1);
    expect(dryResult.response.stats.bulunamadi).toBe(0);
    expect(dryResult.response.stats.parseHatasi).toBe(0);

    // 2. Real run (dryRun=false)
    const fixResult = await processEpub({
      epubBuffer,
      epubFilename: 'ornek.epub',
      reportText,
      dryRun: false,
    });

    expect(fixResult.outputBuffer).toBeDefined();
    expect(fixResult.outputFilename).toBe('ornek_duzeltilmis.epub');

    const outBuf = fixResult.outputBuffer!;
    // Check mimetype is first entry and STORE (compressionMethod === 0)
    const firstEntry = readFirstZipEntryInfo(outBuf);
    expect(firstEntry.filename).toBe('mimetype');
    expect(firstEntry.compressionMethod).toBe(0);

    // Inspect modified XHTML files
    const outZip = await JSZip.loadAsync(outBuf);
    const bolum1Xml = await outZip.file('OEBPS/bolum1.xhtml')!.async('string');
    const bolum2Xml = await outZip.file('OEBPS/bolum2.xhtml')!.async('string');

    expect(XMLValidator.validate(bolum1Xml)).toBe(true);
    expect(XMLValidator.validate(bolum2Xml)).toBe(true);

    // Item 1 fixed
    expect(bolum1Xml).toContain('her şey yolundaydı');
    // Item 2 (Replace All yapılmamalı): first occurrence fixed, second copy untouched
    expect(bolum1Xml).toContain('bir an duraksadı');
    expect(bolum1Xml).toContain('notu biran önce okumaya');
    // Item 3 ([Manuel Düzenleme]): untouched
    expect(bolum1Xml).toContain('anlam bütünlüğü zayıf görünüyor');

    // Item 4 (<em> split fallback): fixed and <em> tag preserved
    const $b2 = cheerio.load(bolum2Xml, { xmlMode: true });
    expect($b2('p').first().text()).toBe(
      'Bu gerçekten son derece önemli bir meseleydi.'
    );
    expect($b2('p').first().find('em').length).toBe(1);

    // Item 5: &#8217; entity + satır ortası girinti; yalnızca hedef dilim değişir, girinti korunur
    expect(bolum2Xml).toContain('Kitabın son sayfasında\n    Madeleine’in mektubu duruyordu.');
    expect(bolum2Xml).toContain('class="son"');

    // Item 6: bağlam yok → global fallback
    const dipXml = await outZip.file('OEBPS/dipnotlar.xhtml')!.async('string');
    expect(XMLValidator.validate(dipXml)).toBe(true);
    expect(dipXml).toContain('Ayrıntılar için Kaynakça kısmına');
    expect(
      fixResult.response.log.some((l) => l.includes('global fallback'))
    ).toBe(true);

    // Item 7: tipografik düzeltme "Değişiklik Yok" sayılmaz
    expect(bolum1Xml).toContain('1990’da yayımladı');

    // OPF / container.xml değişmeden kalır
    const origZip = await JSZip.loadAsync(epubBuffer);
    for (const p of ['OEBPS/content.opf', 'META-INF/container.xml']) {
      expect(await outZip.file(p)!.async('string')).toBe(
        await origZip.file(p)!.async('string')
      );
    }

    // 3. Idempotence: applying the same report to the fixed EPUB
    const secondPass = await processEpub({
      epubBuffer: outBuf,
      epubFilename: 'ornek_duzeltilmis.epub',
      reportText,
      dryRun: true,
    });

    expect(secondPass.response.stats.duzeltilen).toBe(0);
    expect(secondPass.response.stats.bulunamadi).toBe(6);
    expect(secondPass.response.stats.atlananManuel).toBe(1);
    expect(secondPass.response.stats.atlananOneri).toBe(1);
  });

  it('locks filename targets and anchors no-Replace-All matches to their context paragraph', async () => {
    const reportText = `# Editör Raporu – XHTML Metin İncelemesi

**Hata No:** 1
**Hata Türü:** Yazım
**Bulunduğu Yer:** OEBPS/bolum1.xhtml, "Kitabın son sayfasında Madeleine’nin mektubu duruyordu."
**Mevcut Hali:** Madeleine
**Önerilen Düzeltme:** Magda
**Açıklama:** Bu dosyada bulunmayan ifade değiştirilmemelidir.

---

**Hata No:** 2
**Hata Türü:** Yazım
**Bulunduğu Yer:** OEBPS/bolum1.xhtml, "...bu bağlam metinde yer almıyor..."
**Mevcut Hali:** biran
**Önerilen Düzeltme:** bir an
**Açıklama:** (Replace All yapılmamalı) Bağlam bulunmadan değiştirilmemelidir.

---

**Hata No:** 3
**Hata Türü:** Yazım
**Bulunduğu Yer:** OEBPS/bolum1.xhtml, "...masadaki notu biran önce okumaya karar verdi..."
**Mevcut Hali:** biran
**Önerilen Düzeltme:** bir an
**Açıklama:** (Replace All yapılmamalı) Yalnızca bu bağlamdaki ifade düzeltilmelidir.`;
    const result = await processEpub({
      epubBuffer: await createSampleEpub(),
      epubFilename: 'ornek.epub',
      reportText,
      dryRun: false,
    });

    expect(result.response.stats.bulunamadi).toBe(2);
    expect(result.response.stats.duzeltilen).toBe(1);
    const output = await JSZip.loadAsync(result.outputBuffer!);
    const chapterOne = await output
      .file('OEBPS/bolum1.xhtml')!
      .async('string');
    const chapterTwo = await output
      .file('OEBPS/bolum2.xhtml')!
      .async('string');
    const $chapterOne = cheerio.load(chapterOne, { xmlMode: true });

    expect($chapterOne('p').eq(1).text()).toContain('biran duraksadı');
    expect($chapterOne('p').eq(2).text()).toContain('bir an önce');
    expect(chapterTwo).toContain('Madeleine&#8217;');
  });

  it('strips wrapped inline-code values and matches them in the EPUB', async () => {
    const reportText = `# Editör Raporu – XHTML Metin İncelemesi

**Hata No:** 1
**Hata Türü:** Yazım
**Bulunduğu Yer:** \`OEBPS/bolum1.xhtml\`, "Kitabın giriş bölümünde herşey yolundaydı ve hava açıktı."
**Mevcut Hali:** \`herşey\`
**Önerilen Düzeltme:** \`her şey\`
**Açıklama:** Sözcük ayrı yazılmalıdır.`;
    const [parsedItem] = parseReport(reportText);

    expect(parsedItem).toMatchObject({
      bulunduguYer:
        '`OEBPS/bolum1.xhtml`, "Kitabın giriş bölümünde herşey yolundaydı ve hava açıktı."',
      mevcutHali: 'herşey',
      onerilenDuzeltme: 'her şey',
    });

    const result = await processEpub({
      epubBuffer: await createSampleEpub(),
      epubFilename: 'ornek.epub',
      reportText,
      dryRun: false,
    });
    expect(result.response.stats.duzeltilen).toBe(1);
    expect(result.response.stats.bulunamadi).toBe(0);

    const output = await JSZip.loadAsync(result.outputBuffer!);
    const chapter = await output.file('OEBPS/bolum1.xhtml')!.async('string');
    expect(chapter).toContain('Kitabın giriş bölümünde her şey yolundaydı');
  });

  it('preserves one-sided editorial quotation marks in report values', () => {
    const reportText = `# Editör Raporu – XHTML Metin İncelemesi

**Hata No:** 1
**Hata Türü:** Noktalama
**Bulunduğu Yer:** Bölüm başı
**Mevcut Hali:** “Son nefesine kadar
**Önerilen Düzeltme:** değil”.
**Açıklama:** Tırnak işaretlerinin yönü korunmalıdır.`;
    const [item] = parseReport(reportText);

    expect(item.mevcutHali).toBe('“Son nefesine kadar');
    expect(item.onerilenDuzeltme).toBe('değil”.');
    expect(stripWrapperTicks('`Ahlak ikilemler`')).toBe('Ahlak ikilemler');
    expect(stripWrapperTicks("'Ahlak ikilemler'")).toBe('Ahlak ikilemler');
    expect(stripWrapperTicks('"Ahlak ikilemler"')).toBe('Ahlak ikilemler');
    expect(stripWrapperTicks('“Son nefesine kadar')).toBe('“Son nefesine kadar');
    expect(stripWrapperTicks('değil”.')).toBe('değil”.');
  });

  it('rejects zip-bombs and files exceeding 100 MB', async () => {
    // 100 MB limit check (sparse/virtual buffer header check)
    const overLimitBuf = Buffer.alloc(100 * 1024 * 1024 + 1);
    overLimitBuf[0] = 0x50;
    overLimitBuf[1] = 0x4b;
    expect(() => validateZipSignature(overLimitBuf, 'big.epub')).toThrow(
      /100 MB/
    );

    // Zip-bomb check: highly compressible payload (>10x ratio)
    const bombZip = new JSZip();
    bombZip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });
    bombZip.file('META-INF/container.xml', '<container/>');
    bombZip.file('OEBPS/huge.xhtml', 'A'.repeat(500_000));
    const bombBuf = await bombZip.generateAsync({
      type: 'nodebuffer',
      compression: 'DEFLATE',
      compressionOptions: { level: 9 },
    });

    await expect(
      processEpub({
        epubBuffer: bombBuf,
        epubFilename: 'bomb.epub',
        reportText: '',
        dryRun: true,
      })
    ).rejects.toThrow(/Zip-bomb/);
  });

  it('serves POST /api/process-epub and GET /api/download/:jobId', async () => {
    const app = createApp();
    const server = await new Promise<http.Server>((resolve) => {
      const s = app.listen(0, () => resolve(s));
    });

    try {
      const addr = server.address() as { port: number };
      const baseUrl = `http://localhost:${addr.port}`;

      const epubBuffer = await createSampleEpub();
      const reportText = fs.readFileSync(fixtureReportPath, 'utf8');

      const form = new FormData();
      form.append(
        'epub',
        new Blob([new Uint8Array(epubBuffer)], { type: 'application/epub+zip' }),
        'ornek.epub'
      );
      form.append('reportText', reportText);

      const res = await fetch(`${baseUrl}/api/process-epub`, {
        method: 'POST',
        body: form,
      });
      expect(res.status).toBe(200);

      const json = (await res.json()) as ProcessResponse;
      expect(json.stats.duzeltilen).toBe(6);
      expect(json.downloadUrl).toMatch(/^\/api\/download\//);

      const dlRes = await fetch(`${baseUrl}${json.downloadUrl}`);
      expect(dlRes.status).toBe(200);
      const dlBuf = Buffer.from(await dlRes.arrayBuffer());
      expect(readFirstZipEntryInfo(dlBuf).filename).toBe('mimetype');
    } finally {
      server.close();
    }
  });

  it('scans an EPUB through mocked Gemini and applies the generated report', async () => {
    const app = createApp();
    const server = await new Promise<http.Server>((resolve) => {
      const s = app.listen(0, () => resolve(s));
    });
    const originalFetch = globalThis.fetch;
    let geminiRequests = 0;
    const report = `# Editör Raporu – XHTML Metin İncelemesi

**Hata No:** 1
**Hata Türü:** Yazım Yanlışı
**Bulunduğu Yer:** Kitabın giriş bölümünde herşey yolundaydı ve hava açıktı.
**Mevcut Hali:** herşey
**Önerilen Düzeltme:** her şey
**Açıklama:** Bu sözcük ayrı yazılmalıdır.`;

    globalThis.fetch = async (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url.startsWith('https://generativelanguage.googleapis.com/')) {
        const requestUrl = new URL(url);
        expect(requestUrl.searchParams.get('key')).toBe('test-api-key');
        if (requestUrl.pathname === '/v1beta/models') {
          return new Response(
            JSON.stringify({
              models: [
                {
                  name: 'models/gemini-2.5-flash',
                  displayName: 'Gemini Flash',
                  supportedGenerationMethods: ['generateContent'],
                },
              ],
            }),
            { status: 200, headers: { 'content-type': 'application/json' } }
          );
        }

        geminiRequests++;
        if (requestUrl.pathname.endsWith('/not-a-real-model:generateContent')) {
          return new Response(
            JSON.stringify({ error: { message: 'Model not found.' } }),
            { status: 404, headers: { 'content-type': 'application/json' } }
          );
        }
        const requestBody = JSON.parse(String(init?.body)) as {
          contents: Array<{ parts: Array<{ text: string }> }>;
          systemInstruction: { parts: Array<{ text: string }> };
          generationConfig: {
            maxOutputTokens: number;
            thinkingConfig?: { thinkingBudget?: number };
          };
          safetySettings: Array<{ category: string; threshold: string }>;
        };
        expect(requestBody.contents[0].parts[0].text).toContain('herşey');
        expect(requestBody.contents[0].parts[0].text).toContain(
          '--- DOSYA: OEBPS/bolum1.xhtml ---'
        );
        expect(requestBody.contents[0].parts[0].text).toContain(
          '--- DOSYA: OEBPS/bolum2.xhtml ---'
        );
        expect(requestBody.contents[0].parts[0].text).toContain(
          '--- DOSYA: OEBPS/dipnotlar.xhtml ---'
        );
        expect(requestBody.systemInstruction.parts[0].text).toContain(
          'OCR ve Dizgi Hataları'
        );
        expect(requestBody.systemInstruction.parts[0].text).toContain(
          'Sıfır Değişim'
        );
        expect(requestBody.systemInstruction.parts[0].text).toContain(
          'en az 2-4 kelimelik benzersiz bir öbek'
        );
        if (requestUrl.pathname.endsWith('/gemini-2.5-flash:generateContent')) {
          expect(requestBody.generationConfig.maxOutputTokens).toBe(65536);
          if (requestBody.generationConfig.thinkingConfig) {
            expect(
              requestBody.generationConfig.thinkingConfig.thinkingBudget
            ).toBe(8192);
          }
          expect(requestBody.safetySettings).toHaveLength(4);
          expect(
            requestBody.safetySettings.every(
              (setting) => setting.threshold === 'BLOCK_ONLY_HIGH'
            )
          ).toBe(true);

          if (requestBody.generationConfig.thinkingConfig) {
            return new Response(
              JSON.stringify({
                error: { message: 'thinkingConfig is not supported.' },
              }),
              { status: 400, headers: { 'content-type': 'application/json' } }
            );
          }
        }
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    { thought: true, text: 'internal reasoning must be hidden' },
                    { text: report },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      return originalFetch(input, init);
    };

    try {
      const addr = server.address() as { port: number };
      const form = new FormData();
      form.append(
        'epub',
        new Blob([new Uint8Array(await createSampleEpub())], {
          type: 'application/epub+zip',
        }),
        'ornek.epub'
      );
      form.append('apiKey', 'test-api-key');
      form.append('model', 'models/not-a-real-model');

      const response = await originalFetch(
        `http://localhost:${addr.port}/api/scan-with-ai-stream`,
        { method: 'POST', body: form }
      );
      expect(response.status).toBe(200);
      const stream = await response.text();
      expect(stream).toContain('event: progress');
      expect(stream).toContain('event: complete');
      expect(geminiRequests).toBe(3);

      const completeFrame = stream
        .split('\n\n')
        .find((frame) => frame.startsWith('event: complete'));
      const dataLine = completeFrame
        ?.split('\n')
        .find((line) => line.startsWith('data:'));
      const result = JSON.parse(dataLine?.slice(5).trim() ?? '{}') as ProcessResponse;

      expect(result.stats.duzeltilen).toBe(1);
      expect(result.generatedReportMarkdown).toContain('**Mevcut Hali:** herşey');
      expect(result.generatedReportMarkdown).not.toContain(
        'internal reasoning must be hidden'
      );
      expect(result.downloadUrl).toMatch(/^\/api\/download\//);

      const download = await originalFetch(
        `http://localhost:${addr.port}${result.downloadUrl}`
      );
      const outputZip = await JSZip.loadAsync(
        Buffer.from(await download.arrayBuffer())
      );
      const correctedChapter = await outputZip
        .file('OEBPS/bolum1.xhtml')!
        .async('string');
      expect(correctedChapter).toContain('her şey');
      expect(correctedChapter).not.toContain('herşey');
    } finally {
      globalThis.fetch = originalFetch;
      server.close();
    }
  });

  it('explains empty Gemini responses with finish and block reasons', async () => {
    const app = createApp();
    const server = await new Promise<http.Server>((resolve) => {
      const s = app.listen(0, () => resolve(s));
    });
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async (input) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url.startsWith('https://generativelanguage.googleapis.com/')) {
        return new Response(
          JSON.stringify({
            promptFeedback: { blockReason: 'SAFETY' },
            candidates: [
              {
                finishReason: 'MAX_TOKENS',
                content: {
                  parts: [{ thought: true, text: 'hidden reasoning' }],
                },
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      return originalFetch(input);
    };

    try {
      const addr = server.address() as { port: number };
      const form = new FormData();
      form.append(
        'epub',
        new Blob([new Uint8Array(await createSampleEpub())], {
          type: 'application/epub+zip',
        }),
        'ornek.epub'
      );
      form.append('apiKey', 'test-api-key');

      const response = await originalFetch(
        `http://localhost:${addr.port}/api/scan-with-ai-stream`,
        { method: 'POST', body: form }
      );
      const stream = await response.text();

      expect(stream).toContain(
        'Gemini yanıt üretmedi (Sebep: MAX_TOKENS / SAFETY)'
      );
    } finally {
      globalThis.fetch = originalFetch;
      server.close();
    }
  });

  it('retries 503 responses and falls back from Pro to Flash on the third attempt', async () => {
    const epubBuffer = await createSampleEpub();
    const originalFetch = globalThis.fetch;
    const retryDelays: number[] = [];
    const requestModels: string[] = [];
    const progressMessages: string[] = [];
    const report = '# Editör Raporu – XHTML Metin İncelemesi\n\nNesnel hata bulunamadı.';
    const originalSetTimeout = globalThis.setTimeout;
    const timeoutSpy = vi
      .spyOn(globalThis, 'setTimeout')
      .mockImplementation((callback, delay, ...args) => {
        const delayMs = Number(delay ?? 0);
        if (delayMs >= 4_000) {
          retryDelays.push(delayMs);
          return originalSetTimeout(callback, 0, ...args);
        }
        return originalSetTimeout(callback, delay, ...args);
      });

    globalThis.fetch = async (input) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      if (url.origin === 'https://generativelanguage.googleapis.com') {
        const model = url.pathname.split('/').pop()?.split(':')[0] ?? '';
        requestModels.push(model);
        if (model === 'gemini-2.5-pro') {
          return new Response(
            JSON.stringify({ error: { message: 'Temporary server error.' } }),
            { status: 503, headers: { 'content-type': 'application/json' } }
          );
        }
        return new Response(
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: report }] } }],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      return originalFetch(input);
    };

    try {
      const result = await scanEpubWithGemini(epubBuffer, {
        apiKey: 'test-api-key',
        model: 'gemini-2.5-pro',
        onProgress: (progress) => progressMessages.push(progress.message),
      });

      expect(requestModels).toEqual([
        'gemini-2.5-pro',
        'gemini-2.5-pro',
        'gemini-2.5-pro',
        'gemini-2.5-flash',
      ]);
      expect(retryDelays).toHaveLength(2);
      expect(retryDelays[0]).toBeGreaterThanOrEqual(4_000);
      expect(retryDelays[0]).toBeLessThan(5_000);
      expect(retryDelays[1]).toBeGreaterThanOrEqual(10_000);
      expect(retryDelays[1]).toBeLessThan(11_000);
      expect(
        progressMessages.some((message) =>
          /Sunucu yoğun \(503\), \d+ sn sonra yeniden deneniyor \(Deneme 2\/4\)\.\.\./.test(
            message
          )
        )
      ).toBe(true);
      expect(
        progressMessages.some((message) =>
          message.toLowerCase().includes('flash')
        )
      ).toBe(true);
      expect(result.response.aiModels).toEqual(['gemini-2.5-flash']);
    } finally {
      timeoutSpy.mockRestore();
      globalThis.fetch = originalFetch;
    }
  });

  it('includes the quota-exceeded model and status in streamed errors', async () => {
    const app = createApp();
    const server = await new Promise<http.Server>((resolve) => {
      const s = app.listen(0, () => resolve(s));
    });
    const originalFetch = globalThis.fetch;
    const originalSetTimeout = globalThis.setTimeout;
    let quotaRequests = 0;
    const timeoutSpy = vi
      .spyOn(globalThis, 'setTimeout')
      .mockImplementation((callback, delay, ...args) =>
        originalSetTimeout(callback, Number(delay) >= 4_000 ? 0 : delay, ...args)
      );
    globalThis.fetch = async (input) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      if (url.origin === 'https://generativelanguage.googleapis.com') {
        quotaRequests += 1;
        return new Response(
          JSON.stringify({ error: { message: 'Daily quota exceeded.' } }),
          { status: 429, headers: { 'content-type': 'application/json' } }
        );
      }
      return originalFetch(input);
    };

    try {
      const addr = server.address() as { port: number };
      const form = new FormData();
      form.append(
        'epub',
        new Blob([new Uint8Array(await createSampleEpub())], {
          type: 'application/epub+zip',
        }),
        'ornek.epub'
      );
      form.append('apiKey', 'test-api-key');
      form.append('model', 'gemini-2.5-flash');

      const response = await originalFetch(
        `http://localhost:${addr.port}/api/scan-with-ai-stream`,
        { method: 'POST', body: form }
      );
      const stream = await response.text();
      const errorFrame = stream
        .split('\n\n')
        .find((frame) => frame.startsWith('event: error'));
      const errorData = JSON.parse(
        errorFrame?.split('\n').find((line) => line.startsWith('data:'))?.slice(5) ??
          '{}'
      ) as { statusCode?: number; model?: string };

      expect(quotaRequests).toBe(5);
      expect(errorData).toMatchObject({
        statusCode: 429,
        model: 'gemini-2.5-flash',
      });
    } finally {
      timeoutSpy.mockRestore();
      globalThis.fetch = originalFetch;
      server.close();
    }
  });

  it('groups spine sections up to 75k and scans at most two packages concurrently', async () => {
    const app = createApp();
    const server = await new Promise<http.Server>((resolve) => {
      const s = app.listen(0, () => resolve(s));
    });
    const originalFetch = globalThis.fetch;
    const report = '# Editör Raporu – XHTML Metin İncelemesi\n\nNesnel hata bulunamadı.';
    const requestContents: string[] = [];
    let activeRequests = 0;
    let maximumConcurrentRequests = 0;

    globalThis.fetch = async (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url.startsWith('https://generativelanguage.googleapis.com/')) {
        requestContents.push(
          (
            JSON.parse(String(init?.body)) as {
              contents: Array<{ parts: Array<{ text: string }> }>;
            }
          ).contents[0].parts[0].text
        );
        activeRequests += 1;
        maximumConcurrentRequests = Math.max(
          maximumConcurrentRequests,
          activeRequests
        );
        await new Promise((resolve) => setTimeout(resolve, 25));
        activeRequests -= 1;
        return new Response(
          JSON.stringify({
            candidates: [
              { content: { parts: [{ text: report }] } },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      return originalFetch(input, init);
    };

    try {
      const addr = server.address() as { port: number };
      const form = new FormData();
      form.append(
        'epub',
        new Blob([new Uint8Array(await createSampleEpub(true, true))], {
          type: 'application/epub+zip',
        }),
        'uzun-ornek.epub'
      );
      form.append('apiKey', 'test-api-key');

      const response = await originalFetch(
        `http://localhost:${addr.port}/api/scan-with-ai-stream`,
        { method: 'POST', body: form }
      );
      const stream = await response.text();

      expect(stream).toContain('Paket 1/3 işleniyor (2 paralel)...');
      expect(stream).toContain('event: complete');
      expect(requestContents).toHaveLength(3);
      expect(maximumConcurrentRequests).toBe(2);
      expect(requestContents[0]).toContain(
        '--- DOSYA: OEBPS/bolum1.xhtml ---'
      );
      expect(requestContents[0]).not.toContain(
        '--- DOSYA: OEBPS/bolum2.xhtml ---'
      );
      expect(requestContents[0].length).toBeGreaterThan(75_000);
      expect(requestContents[1]).toContain(
        '--- DOSYA: OEBPS/bolum2.xhtml ---'
      );
      expect(requestContents[2]).toContain(
        '--- DOSYA: OEBPS/dipnotlar.xhtml ---'
      );
    } finally {
      globalThis.fetch = originalFetch;
      server.close();
    }
  });

  it('aborts an in-flight Gemini request when the client disconnects', async () => {
    const app = createApp();
    const server = await new Promise<http.Server>((resolve) => {
      const s = app.listen(0, () => resolve(s));
    });
    const originalFetch = globalThis.fetch;
    let resolveGeminiStarted!: () => void;
    let resolveGeminiAborted!: () => void;
    const geminiStarted = new Promise<void>((resolve) => {
      resolveGeminiStarted = resolve;
    });
    const geminiAborted = new Promise<void>((resolve) => {
      resolveGeminiAborted = resolve;
    });
    let geminiSignal: AbortSignal | null | undefined;

    globalThis.fetch = async (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url.startsWith('https://generativelanguage.googleapis.com/')) {
        geminiSignal = init?.signal;
        resolveGeminiStarted();
        return new Promise<Response>((_resolve, reject) => {
          const rejectOnAbort = () => {
            resolveGeminiAborted();
            reject(new DOMException('Aborted', 'AbortError'));
          };
          if (geminiSignal?.aborted) {
            rejectOnAbort();
          } else {
            geminiSignal?.addEventListener('abort', rejectOnAbort, {
              once: true,
            });
          }
        });
      }
      return originalFetch(input, init);
    };

    try {
      const addr = server.address() as { port: number };
      const form = new FormData();
      form.append(
        'epub',
        new Blob([new Uint8Array(await createSampleEpub())], {
          type: 'application/epub+zip',
        }),
        'ornek.epub'
      );
      form.append('apiKey', 'test-api-key');
      const clientController = new AbortController();
      const request = originalFetch(
        `http://localhost:${addr.port}/api/scan-with-ai-stream`,
        {
          method: 'POST',
          body: form,
          signal: clientController.signal,
        }
      );

      const response = await request;
      expect(response.status).toBe(200);
      await geminiStarted;
      clientController.abort();

      await geminiAborted;
      expect(geminiSignal?.aborted).toBe(true);
    } finally {
      globalThis.fetch = originalFetch;
      server.close();
    }
  });

  it('filters and deduplicates text models, then sorts each category by weighted version', async () => {
    const app = createApp();
    const server = await new Promise<http.Server>((resolve) => {
      const s = app.listen(0, () => resolve(s));
    });
    const originalFetch = globalThis.fetch;
    const model = (name: string, displayName: string) => ({
      name: `models/${name}`,
      displayName,
      supportedGenerationMethods: ['generateContent'],
    });
    const excludedTerms = [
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
    globalThis.fetch = async (input) => {
      const requestUrl = new URL(
        input instanceof Request ? input.url : String(input)
      );
      expect(requestUrl.searchParams.get('key')).toBe('test-api-key');
      return new Response(
        JSON.stringify({
          models: [
            model('gemini-2.5-flash-lite', 'Gemini 2.5 Flash-Lite'),
            model('gemini-3-flash-preview', 'Gemini 3 Flash Preview'),
            model('gemini-2.5-flash-2026-12-13', 'Gemini 2.5 Flash'),
            model('gemini-3.5-flash-lite', 'Gemini 3.5 Flash Lite'),
            model('gemini-3.8-flash', 'Gemini 3.8 Flash'),
            model('gemini-flash-latest', 'Gemini Flash Latest'),
            model('gemini-2.5-flash', 'Gemini 2.5 Flash'),
            model('gemini-3.1-flash-lite', 'Gemini 3.1 Flash Lite'),
            model('gemini-3.5-flash', 'Gemini 3.5 Flash'),
            model('gemini-3.7-flash', 'Gemini 3.7 Flash'),
            model('gemini-3.6-flash', 'Gemini 3.6 Flash'),
            model('gemini-2.5-pro', 'Gemini 2.5 Pro'),
            model('gemini-3.1-pro-preview', 'Gemini 3.1 Pro Preview'),
            model('gemini-4-argon', 'Gemini 4 Argon'),
            model('gemini-pro-latest', 'Gemini Pro Latest'),
            model('gemini-4-carbon', 'Gemini 4 Carbon'),
            model('gemini-2.5-turbo', 'Gemini 2.5 Turbo'),
            model('gemini-4-hydrogen', 'Gemini 4 Hydrogen'),
            model('gemma-4-base', 'Gemma 4 Base'),
            model('gemini-4-turbo', 'Gemini 4 Turbo'),
            model('gemma-3.8-base', 'Gemma 3.8 Base'),
            ...excludedTerms.map((term, index) =>
              model(
                `gemini-2.5-flash-excluded-${index}`,
                `Gemini 2.5 Flash ${term.toUpperCase()}`
              )
            ),
            model('imagen-4.0-generate', 'Imagen 4'),
            model('text-bison-001', 'Text Bison'),
            {
              name: 'models/gemini-2.0-embedding',
              displayName: 'Gemini Embedding',
              supportedGenerationMethods: ['embedContent'],
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    };

    try {
      const addr = server.address() as { port: number };
      const response = await originalFetch(
        `http://localhost:${addr.port}/api/gemini-models`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ apiKey: 'test-api-key' }),
        }
      );
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({
        models: [
          {
            id: 'gemini-flash-latest',
            displayName: 'Gemini Flash Latest',
            category: 'fast',
          },
          {
            id: 'gemini-3.8-flash',
            displayName: 'Gemini 3.8 Flash',
            category: 'fast',
          },
          {
            id: 'gemini-3.7-flash',
            displayName: 'Gemini 3.7 Flash',
            category: 'fast',
          },
          {
            id: 'gemini-3.6-flash',
            displayName: 'Gemini 3.6 Flash',
            category: 'fast',
          },
          {
            id: 'gemini-3.5-flash',
            displayName: 'Gemini 3.5 Flash',
            category: 'fast',
          },
          {
            id: 'gemini-3.5-flash-lite',
            displayName: 'Gemini 3.5 Flash Lite',
            category: 'fast',
          },
          {
            id: 'gemini-3.1-flash-lite',
            displayName: 'Gemini 3.1 Flash Lite',
            category: 'fast',
          },
          {
            id: 'gemini-3-flash-preview',
            displayName: 'Gemini 3 Flash Preview',
            category: 'fast',
          },
          {
            id: 'gemini-2.5-flash',
            displayName: 'Gemini 2.5 Flash',
            category: 'fast',
          },
          {
            id: 'gemini-2.5-flash-lite',
            displayName: 'Gemini 2.5 Flash-Lite',
            category: 'fast',
          },
          {
            id: 'gemini-4-hydrogen',
            displayName: 'Gemini 4 Hydrogen',
            category: 'pro',
          },
          {
            id: 'gemini-4-carbon',
            displayName: 'Gemini 4 Carbon',
            category: 'pro',
          },
          {
            id: 'gemini-4-argon',
            displayName: 'Gemini 4 Argon',
            category: 'pro',
          },
          {
            id: 'gemini-pro-latest',
            displayName: 'Gemini Pro Latest',
            category: 'pro',
          },
          {
            id: 'gemini-3.1-pro-preview',
            displayName: 'Gemini 3.1 Pro Preview',
            category: 'pro',
          },
          {
            id: 'gemini-2.5-pro',
            displayName: 'Gemini 2.5 Pro',
            category: 'pro',
          },
          {
            id: 'gemini-4-turbo',
            displayName: 'Gemini 4 Turbo',
            category: 'other',
          },
          {
            id: 'gemma-4-base',
            displayName: 'Gemma 4 Base',
            category: 'other',
          },
          {
            id: 'gemma-3.8-base',
            displayName: 'Gemma 3.8 Base',
            category: 'other',
          },
          {
            id: 'gemini-2.5-turbo',
            displayName: 'Gemini 2.5 Turbo',
            category: 'other',
          },
        ],
      });
    } finally {
      globalThis.fetch = originalFetch;
      server.close();
    }
  });
});
