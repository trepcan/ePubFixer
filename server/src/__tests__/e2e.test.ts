import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { describe, it, expect } from 'vitest';
import JSZip from 'jszip';
import * as cheerio from 'cheerio';
import { XMLValidator } from 'fast-xml-parser';
import { processEpub, validateZipSignature } from '../epubProcessor.js';
import { createApp } from '../index.js';
import type { ProcessResponse } from '../../../shared/types.js';
import { APP_VERSION } from '../../../shared/version.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const fixtureReportPath = path.resolve(
  __dirname,
  '../../../fixtures/ornek-rapor.md'
);

async function createSampleEpub(): Promise<Buffer> {
  const zip = new JSZip();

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
  <p>Kitabın giriş bölümünde herşey yolundaydı ve hava açıktı.</p>
  <p>Odaya girdi, pencereden dışarı bakarak biran duraksadı ve nefes aldı.</p>
  <p>Daha sonra masadaki notu biran önce okumaya karar verdi.</p>
  <p>Bu cümlede anlam bütünlüğü zayıf görünüyor.</p>
  <p>Yazar bu eserini 1990'da yayımladı.</p>
</body>
</html>`
  );

  zip.file(
    'OEBPS/bolum2.xhtml',
    `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml">
<head><title>Bölüm 2</title></head>
<body>
  <p>Bu gerçekten <em>çok</em> önemli bir meseleydi.</p>
  <p>Belki de yarın sabah yola çıkmalıyız.</p>
  <p class="son">Kitabın son sayfasında
    Madeleine&#8217;nin mektubu duruyordu.</p>
</body>
</html>`
  );

  zip.file(
    'OEBPS/dipnotlar.xhtml',
    `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml">
<head><title>Dipnotlar</title></head>
<body>
  <p>1. Örnek dipnot metni.&nbsp;Ek bilgi.</p>
  <p>2. Ayrıntılar için Kaynakca kısmına bakınız.</p>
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

describe('EPUB Auto-Fixer v2.3 E2E', () => {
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
      form.append('dryRun', 'false');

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
});
