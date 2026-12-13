import path from 'node:path';
import JSZip from 'jszip';
import * as cheerio from 'cheerio';
import type { CheerioAPI } from 'cheerio';
import { XMLValidator } from 'fast-xml-parser';
import { decodeHTML } from 'entities';
import {
  ProcessResponse,
  ProcessResultItem,
  ProcessStats,
} from '../../shared/types.js';
import { parseReport } from './reportParser.js';
import { applyFixToSpineDocs } from './matcher.js';

export const MAX_UPLOAD_BYTES = 100 * 1024 * 1024; // 100 MB
const MAX_UNCOMPRESSED_BYTES = 1024 * 1024 * 1024; // 1 GB
const MAX_COMPRESSION_RATIO = 10;

const XML_CORE_NAMED = new Set(['amp', 'lt', 'gt', 'quot', 'apos']);
const XML_CORE_CODEPOINTS = new Set([38, 60, 62, 34, 39]);

/**
 * Tüm HTML/XML karakter varlıklarını (&rsquo; &#8217; &#x2019; &nbsp; &hellip; ...) gerçek
 * karaktere çevirir. XML çekirdek entity'leri (&amp; &lt; &gt; &quot; &apos;) korunur.
 * Not: &nbsp; → U+00A0 (bölünmez boşluk); matcher bunu aramada normal boşluk sayar.
 */
export function preprocessXmlEntities(xml: string): string {
  return xml.replace(
    /&(#[xX][0-9a-fA-F]+|#[0-9]+|[a-zA-Z][a-zA-Z0-9]*);/g,
    (full, body: string) => {
      if (body[0] === '#') {
        const hex = body[1] === 'x' || body[1] === 'X';
        const cp = parseInt(body.slice(hex ? 2 : 1), hex ? 16 : 10);
        if (
          !Number.isFinite(cp) ||
          cp > 0x10ffff ||
          XML_CORE_CODEPOINTS.has(cp) ||
          (cp < 0x20 && cp !== 0x09 && cp !== 0x0a && cp !== 0x0d) ||
          (cp >= 0xd800 && cp <= 0xdfff)
        ) {
          return full;
        }
        return String.fromCodePoint(cp);
      }
      if (XML_CORE_NAMED.has(body)) return full;
      const decoded = decodeHTML(full);
      if (decoded === full) return full;
      // Çözülen değer XML-özel karakter ise (ör. &AMP;) güvenli forma çevir
      if (decoded === '&') return '&amp;';
      if (decoded === '<') return '&lt;';
      if (decoded === '>') return '&gt;';
      if (decoded === '"') return '&quot;';
      if (decoded === "'") return '&apos;';
      return decoded;
    }
  );
}

export function validateZipSignature(buffer: Buffer, filename?: string): void {
  if (filename && !filename.toLowerCase().endsWith('.epub')) {
    throw new Error('Geçersiz dosya uzantısı: Sadece .epub dosyaları kabul edilir.');
  }
  if (buffer.length > MAX_UPLOAD_BYTES) {
    throw new Error('Dosya boyutu 100 MB sınırını aşıyor.');
  }
  if (buffer.length < 4 || buffer[0] !== 0x50 || buffer[1] !== 0x4b) {
    throw new Error('Geçersiz EPUB/ZIP imzası (PK başlığı bulunamadı).');
  }
}

async function readZipWithBombCheck(
  buffer: Buffer
): Promise<{ zip: JSZip; buffers: Map<string, Buffer>; entryOrder: string[] }> {
  const zip = await JSZip.loadAsync(buffer);
  const buffers = new Map<string, Buffer>();
  const entryOrder: string[] = [];
  let totalUncompressed = 0;

  for (const [entryName, file] of Object.entries(zip.files)) {
    entryOrder.push(entryName);
    if (file.dir) continue;

    // Pre-check metadata if available
    const metaSize = (file as unknown as { _data?: { uncompressedSize?: number } })
      ._data?.uncompressedSize;
    if (typeof metaSize === 'number' && metaSize > MAX_UNCOMPRESSED_BYTES) {
      throw new Error('Zip-bomb tespit edildi: açılmış boyut 1 GB sınırını aşıyor.');
    }

    const data = await file.async('nodebuffer');
    totalUncompressed += data.length;

    if (totalUncompressed > MAX_UNCOMPRESSED_BYTES) {
      throw new Error('Zip-bomb tespit edildi: toplam açılmış boyut 1 GB sınırını aşıyor.');
    }
    if (totalUncompressed > buffer.length * MAX_COMPRESSION_RATIO) {
      throw new Error(
        `Zip-bomb tespit edildi: açılmış boyut (${totalUncompressed} B) sıkıştırılmış boyutun (${buffer.length} B) 10 katını aşıyor.`
      );
    }

    buffers.set(entryName, data);
  }

  return { zip, buffers, entryOrder };
}

function resolveSpinePaths(buffers: Map<string, Buffer>): string[] {
  const containerBuf = buffers.get('META-INF/container.xml');
  if (!containerBuf) {
    throw new Error('META-INF/container.xml bulunamadı.');
  }

  const containerXml = preprocessXmlEntities(containerBuf.toString('utf8'));
  const $container = cheerio.load(containerXml, { xmlMode: true });
  const opfPath = $container('rootfile').first().attr('full-path');
  if (!opfPath) {
    throw new Error('container.xml içinde OPF full-path bulunamadı.');
  }

  const opfBuf = buffers.get(opfPath);
  if (!opfBuf) {
    throw new Error(`OPF dosyası bulunamadı: ${opfPath}`);
  }

  const opfXml = preprocessXmlEntities(opfBuf.toString('utf8'));
  const $opf = cheerio.load(opfXml, { xmlMode: true });
  const opfDir = path.posix.dirname(opfPath);

  const manifest = new Map<string, { href: string; mediaType: string }>();
  $opf('manifest > item').each((_, el) => {
    const id = $opf(el).attr('id');
    const href = $opf(el).attr('href');
    const mediaType = $opf(el).attr('media-type') ?? '';
    if (id && href) {
      manifest.set(id, { href, mediaType });
    }
  });

  const spinePaths: string[] = [];
  $opf('spine > itemref').each((_, el) => {
    const idref = $opf(el).attr('idref');
    if (!idref) return;
    const item = manifest.get(idref);
    if (!item) return;

    const decodedHref = decodeURIComponent(item.href);
    const fullPath =
      opfDir === '.'
        ? path.posix.normalize(decodedHref)
        : path.posix.normalize(path.posix.join(opfDir, decodedHref));

    const isXhtml =
      item.mediaType === 'application/xhtml+xml' ||
      item.mediaType === 'text/html' ||
      /\.(xhtml|html|htm)$/i.test(fullPath);

    if (isXhtml && buffers.has(fullPath)) {
      spinePaths.push(fullPath);
    }
  });

  return spinePaths;
}

export interface SpineSection {
  path: string;
  text: string;
}

export async function extractSpineSections(
  epubBuffer: Buffer
): Promise<SpineSection[]> {
  validateZipSignature(epubBuffer);
  const { buffers } = await readZipWithBombCheck(epubBuffer);

  return resolveSpinePaths(buffers).map((spinePath) => {
    const rawXml = preprocessXmlEntities(buffers.get(spinePath)!.toString('utf8'));
    const $ = cheerio.load(rawXml, { xml: { xmlMode: true } });
    $('head, script, style, noscript, svg').remove();

    $('p, div, h1, h2, h3, h4, h5, h6, li, blockquote, section, article, br').each(
      (_, node) => {
        const element = $(node);
        if (element.is('br')) {
          element.replaceWith('\n');
        } else {
          element.prepend('\n');
          element.append('\n');
        }
      }
    );

    const visibleText = ($('body').length ? $('body').text() : $.root().text())
      .replace(/\u00a0/g, ' ')
      .replace(/\r\n?/g, '\n')
      .replace(/[^\S\n]+/g, ' ')
      .replace(/ *\n */g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();

    return { path: spinePath, text: visibleText };
  });
}

export interface ProcessEpubOptions {
  epubBuffer: Buffer;
  epubFilename?: string;
  reportText: string;
  dryRun: boolean;
}

export interface ProcessEpubOutput {
  response: ProcessResponse;
  outputBuffer?: Buffer;
  outputFilename?: string;
}

export async function processEpub(
  options: ProcessEpubOptions
): Promise<ProcessEpubOutput> {
  const { epubBuffer, epubFilename, reportText, dryRun } = options;
  const log: string[] = [];

  validateZipSignature(epubBuffer, epubFilename);
  const { buffers, entryOrder } = await readZipWithBombCheck(epubBuffer);

  const spinePathsBefore = resolveSpinePaths(buffers);
  log.push(`EPUB açıldı. Spine dosya sayısı: ${spinePathsBefore.length}`);

  const spineDocs: Array<{ path: string; $: CheerioAPI; modified: boolean }> =
    spinePathsBefore.map((p) => {
      const rawXml = preprocessXmlEntities(buffers.get(p)!.toString('utf8'));
      // decodeEntities:false → UTF-8 karakterleri entity'e çevirmeden korur
      const $ = cheerio.load(rawXml, { xml: { xmlMode: true, decodeEntities: false } });
      return { path: p, $, modified: false };
    });

  const parsedItems = parseReport(reportText);
  log.push(`Rapor ayrıştırıldı. Toplam madde: ${parsedItems.length}`);

  const stats: ProcessStats = {
    toplam: parsedItems.length,
    duzeltilen: 0,
    atlananManuel: 0,
    atlananOneri: 0,
    degisiklikYok: 0,
    bulunamadi: 0,
    parseHatasi: 0,
  };

  const results: ProcessResultItem[] = [];

  for (const item of parsedItems) {
    if (item.initialStatus === 'Atlandı - Parse Hatası') {
      stats.parseHatasi++;
      log.push(`[${item.id}] Atlandı - Parse Hatası (zorunlu alan eksik)`);
      results.push({
        id: item.id,
        hataNo: item.hataNo,
        hataTuru: item.hataTuru,
        dosyaAdi: '-',
        mevcutHali: item.mevcutHali,
        onerilenDuzeltme: item.onerilenDuzeltme,
        durum: 'Atlandı - Parse Hatası',
        baglam: item.bulunduguYer,
      });
      continue;
    }

    if (item.initialStatus === 'Atlandı - Öneri') {
      stats.atlananOneri++;
      log.push(`[${item.id}] Atlandı - Öneri (Belirsiz Durum Notu)`);
      results.push({
        id: item.id,
        hataNo: item.hataNo,
        hataTuru: item.hataTuru,
        dosyaAdi: '-',
        mevcutHali: item.mevcutHali,
        onerilenDuzeltme: item.onerilenDuzeltme,
        durum: 'Atlandı - Öneri',
        baglam: item.aciklama,
      });
      continue;
    }

    if (
      item.onerilenDuzeltme
        .trim()
        .toLocaleLowerCase('tr-TR')
        .startsWith('[manuel düzenleme]')
    ) {
      stats.atlananManuel++;
      log.push(`[${item.id}] Atlandı - Manuel`);
      results.push({
        id: item.id,
        hataNo: item.hataNo,
        hataTuru: item.hataTuru,
        dosyaAdi: '-',
        mevcutHali: item.mevcutHali,
        onerilenDuzeltme: item.onerilenDuzeltme,
        durum: 'Atlandı - Manuel',
        baglam: item.bulunduguYer,
      });
      continue;
    }

    // Yalnızca Unicode NFC + trim: tipografik düzeltmeler (' → ’, - → —) "Değişiklik Yok" sayılmamalı
    if (
      item.mevcutHali.normalize('NFC').trim() ===
      item.onerilenDuzeltme.normalize('NFC').trim()
    ) {
      stats.degisiklikYok++;
      log.push(`[${item.id}] Atlandı - Değişiklik Yok`);
      results.push({
        id: item.id,
        hataNo: item.hataNo,
        hataTuru: item.hataTuru,
        dosyaAdi: '-',
        mevcutHali: item.mevcutHali,
        onerilenDuzeltme: item.onerilenDuzeltme,
        durum: 'Atlandı - Değişiklik Yok',
        baglam: item.bulunduguYer,
      });
      continue;
    }

    const match = applyFixToSpineDocs(
      spineDocs,
      item.bulunduguYer,
      item.mevcutHali,
      item.onerilenDuzeltme,
      { replaceAllForbidden: item.replaceAllForbidden }
    );

    if (match.matched) {
      stats.duzeltilen++;
      log.push(
        `[${item.id}] Düzeltildi → ${match.dosyaAdi}${
          match.strategy === 'global'
            ? ` (global fallback, ${match.globalOccurrences} eşleşme; ilki uygulandı)`
            : ''
        }${
          item.replaceAllForbidden ? ' (ilk eşleşme, Replace All kapalı)' : ''
        }`
      );
      results.push({
        id: item.id,
        hataNo: item.hataNo,
        hataTuru: item.hataTuru,
        dosyaAdi: match.dosyaAdi ?? '-',
        mevcutHali: item.mevcutHali,
        onerilenDuzeltme: item.onerilenDuzeltme,
        durum: 'Düzeltilen',
        baglam: match.baglam ?? item.bulunduguYer,
      });
    } else {
      stats.bulunamadi++;
      log.push(`[${item.id}] Bulunamadı (spine dosyalarında eşleşme yok)`);
      results.push({
        id: item.id,
        hataNo: item.hataNo,
        hataTuru: item.hataTuru,
        dosyaAdi: 'Bulunamadı',
        mevcutHali: item.mevcutHali,
        onerilenDuzeltme: item.onerilenDuzeltme,
        durum: 'Bulunamadı',
        baglam: item.bulunduguYer,
      });
    }
  }

  // Validate XML well-formedness on all modified spine files
  const modifiedSerialized = new Map<string, string>();
  for (const doc of spineDocs) {
    if (!doc.modified) continue;
    const serialized = doc.$.xml();
    const validation = XMLValidator.validate(serialized);
    if (validation !== true) {
      const errMsg =
        typeof validation === 'object' && validation.err
          ? validation.err.msg
          : 'Bilinmeyen XML hatası';
      throw new Error(
        `XML well-formedness doğrulaması başarısız (${doc.path}): ${errMsg}`
      );
    }
    modifiedSerialized.set(doc.path, serialized);
  }

  let outputBuffer: Buffer | undefined;
  let outputFilename: string | undefined;

  if (!dryRun) {
    const outZip = new JSZip();

    // Rule: mimetype must be the first entry and stored uncompressed (STORE)
    const mimetypeBuf = buffers.get('mimetype');
    if (mimetypeBuf) {
      outZip.file('mimetype', mimetypeBuf, { compression: 'STORE' });
    }

    for (const entryName of entryOrder) {
      if (entryName === 'mimetype') continue;

      if (entryName.endsWith('/')) {
        outZip.folder(entryName.slice(0, -1));
        continue;
      }

      if (modifiedSerialized.has(entryName)) {
        outZip.file(entryName, Buffer.from(modifiedSerialized.get(entryName)!, 'utf8'), {
          compression: 'DEFLATE',
        });
      } else {
        const origBuf = buffers.get(entryName);
        if (origBuf) {
          outZip.file(entryName, origBuf, { compression: 'DEFLATE' });
        }
      }
    }

    outputBuffer = await outZip.generateAsync({
      type: 'nodebuffer',
      compression: 'DEFLATE',
    });

    // Verify spine list is unchanged in output
    const outCheck = await readZipWithBombCheck(outputBuffer);
    const spinePathsAfter = resolveSpinePaths(outCheck.buffers);
    if (JSON.stringify(spinePathsBefore) !== JSON.stringify(spinePathsAfter)) {
      throw new Error('Spine listesi beklenmedik şekilde değişti.');
    }

    const baseName = epubFilename
      ? epubFilename.replace(/\.epub$/i, '')
      : 'kitap';
    outputFilename = `${baseName}_duzeltilmis.epub`;
    log.push(`Düzeltilmiş EPUB paketlendi: ${outputFilename}`);
  } else {
    log.push('Dry-run modu: EPUB dosyası üretilmedi.');
  }

  return {
    response: {
      stats,
      items: results,
      log,
    },
    outputBuffer,
    outputFilename,
  };
}
