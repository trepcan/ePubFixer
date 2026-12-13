import { ParsedReportItem } from '../../shared/types.js';

type FieldKey =
  | 'hataNo'
  | 'hataTuru'
  | 'bulunduguYer'
  | 'mevcutHali'
  | 'onerilenDuzeltme'
  | 'aciklama';

const WRAPPER_PAIRS: ReadonlyArray<readonly [string, string]> = [
  ['`', '`'],
  ["'", "'"],
  ['"', '"'],
  ['“', '”'],
  ['‘', '’'],
  ['«', '»'],
  ['‹', '›'],
];

export function stripWrapperTicks(text: string): string {
  let cleaned = text.trim();
  while (cleaned.length >= 2) {
    const wrapper = WRAPPER_PAIRS.find(
      ([opening, closing]) =>
        cleaned.startsWith(opening) && cleaned.endsWith(closing)
    );
    if (!wrapper) break;
    cleaned = cleaned
      .slice(wrapper[0].length, cleaned.length - wrapper[1].length)
      .trim();
  }
  return cleaned;
}

const FIELD_MAP: Record<string, FieldKey> = {
  'hata no': 'hataNo',
  'hata numarası': 'hataNo',
  'hata numarasi': 'hataNo',
  'no': 'hataNo',
  'hata türü': 'hataTuru',
  'hata turu': 'hataTuru',
  'tür': 'hataTuru',
  'tur': 'hataTuru',
  'bulunduğu yer': 'bulunduguYer',
  'bulundugu yer': 'bulunduguYer',
  'konum': 'bulunduguYer',
  'bağlam': 'bulunduguYer',
  'baglam': 'bulunduguYer',
  'mevcut hali': 'mevcutHali',
  'mevcut metin': 'mevcutHali',
  'hatalı metin': 'mevcutHali',
  'hatali metin': 'mevcutHali',
  'eski hali': 'mevcutHali',
  'önerilen düzeltme': 'onerilenDuzeltme',
  'onerilen duzeltme': 'onerilenDuzeltme',
  'düzeltme': 'onerilenDuzeltme',
  'duzeltme': 'onerilenDuzeltme',
  'öneri': 'onerilenDuzeltme',
  'oneri': 'onerilenDuzeltme',
  'yeni hali': 'onerilenDuzeltme',
  'açıklama': 'aciklama',
  'aciklama': 'aciklama',
  'not': 'aciklama',
};

function stripOuterBold(value: string): string {
  let trimmed = value.trim();
  if (trimmed.startsWith('**') && trimmed.endsWith('**') && trimmed.length >= 4) {
    trimmed = trimmed.slice(2, -2).trim();
  }
  return trimmed;
}

function normalizeLabel(raw: string): FieldKey | undefined {
  const cleaned = raw
    .toLocaleLowerCase('tr-TR')
    .replace(/[:*`]/g, '')
    .trim();
  return FIELD_MAP[cleaned];
}

// Matches lines like: **Hata No:** 14  or  - **Mevcut Hali**: foo  or  **Önerilen Düzeltme:**
const FIELD_LINE_RE = /^\s*(?:[-*]\s+)?\*\*([^*]+?)\*\*\s*:?\s*(.*)$/;

function splitIntoBlocks(markdown: string): string[] {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const headerRe = /^#\s+Editör Raporu\b/i;
  const blocks: string[] = [];
  let current: string[] = [];
  let foundHeader = false;

  for (const line of lines) {
    if (headerRe.test(line)) {
      if (foundHeader) {
        blocks.push(current.join('\n'));
        current = [];
      }
      foundHeader = true;
      current.push(line);
    } else {
      current.push(line);
    }
  }
  if (current.length > 0) {
    blocks.push(current.join('\n'));
  }
  return blocks;
}

function parseUncertainBullets(
  lines: string[],
  blockIndex: number
): ParsedReportItem[] {
  const items: ParsedReportItem[] = [];
  let currentBullet: string[] = [];
  let counter = 1;

  const flushBullet = () => {
    if (currentBullet.length === 0) return;
    const fullText = currentBullet.join('\n').trim();
    if (!fullText) {
      currentBullet = [];
      return;
    }
    // Extract quoted or bold snippet if present: * **"...":** ...
    const quoteMatch = fullText.match(/^(?:[-*]\s+)?\*\*(.+?)\*\*\s*(.*)$/s);
    const mevcutHali = quoteMatch
      ? stripOuterBold(quoteMatch[1]).replace(/:$/, '').trim()
      : fullText.replace(/^[-*]\s+/, '').slice(0, 120);
    const aciklama = quoteMatch ? quoteMatch[2].trim() : fullText;

    items.push({
      id: `${blockIndex}-oneri-${counter}`,
      blockIndex,
      hataNo: `Öneri-${counter}`,
      hataTuru: 'Belirsiz Durum',
      bulunduguYer: '',
      mevcutHali,
      onerilenDuzeltme: '[Belirsiz Durum Notu]',
      aciklama,
      replaceAllForbidden: false,
      initialStatus: 'Atlandı - Öneri',
    });
    counter++;
    currentBullet = [];
  };

  for (const line of lines) {
    if (/^\s*[-*]\s+/.test(line)) {
      flushBullet();
      currentBullet.push(line);
    } else if (currentBullet.length > 0 && line.trim() !== '') {
      currentBullet.push(line);
    } else if (line.trim() === '' && currentBullet.length > 0) {
      flushBullet();
    }
  }
  flushBullet();

  return items;
}

function parseStandardChunk(
  chunkLines: string[],
  blockIndex: number,
  parseFallbackIdx: number
): ParsedReportItem | null {
  const rawText = chunkLines.join('\n').trim();
  if (!rawText) return null;

  const fields: Partial<Record<FieldKey, string>> = {};
  let activeField: FieldKey | null = null;
  let activeBuffer: string[] = [];
  let hasAnyRecognizedField = false;

  const flushField = () => {
    if (!activeField) return;
    const joined = activeBuffer.join('\n').trim();
    fields[activeField] = stripOuterBold(joined);
    activeField = null;
    activeBuffer = [];
  };

  for (const line of chunkLines) {
    const trimmed = line.trim();
    if (/^---+$/.test(trimmed) || /^##\s+/.test(trimmed)) {
      flushField();
      continue;
    }

    const match = line.match(FIELD_LINE_RE);
    if (match) {
      const maybeKey = normalizeLabel(match[1]);
      if (maybeKey) {
        flushField();
        activeField = maybeKey;
        hasAnyRecognizedField = true;
        if (match[2] !== undefined && match[2].trim() !== '') {
          activeBuffer.push(match[2]);
        }
        continue;
      }
    }

    if (activeField) {
      activeBuffer.push(line);
    }
  }
  flushField();

  if (!hasAnyRecognizedField) {
    return null;
  }

  const hataNo = (fields.hataNo ?? '').trim();
  const mevcutHali = stripWrapperTicks(fields.mevcutHali ?? '');
  const onerilenDuzeltme = stripWrapperTicks(fields.onerilenDuzeltme ?? '');
  const bulunduguYer = stripWrapperTicks(fields.bulunduguYer ?? '');
  const hataTuru = (fields.hataTuru ?? '').trim() || 'Genel';
  const aciklama = fields.aciklama ?? '';

  const isMissingRequired =
    !hataNo ||
    mevcutHali.trim() === '' ||
    onerilenDuzeltme.trim() === '' ||
    bulunduguYer.trim() === '';

  const id = hataNo ? `${blockIndex}-${hataNo}` : `${blockIndex}-parse-${parseFallbackIdx}`;

  return {
    id,
    blockIndex,
    hataNo: hataNo || `?-${parseFallbackIdx}`,
    hataTuru,
    bulunduguYer,
    mevcutHali,
    onerilenDuzeltme,
    aciklama,
    replaceAllForbidden: /\(replace all yapılmamalı\)/i.test(rawText),
    initialStatus: isMissingRequired ? 'Atlandı - Parse Hatası' : undefined,
  };
}

export function parseReport(markdown: string): ParsedReportItem[] {
  if (!markdown || !markdown.trim()) {
    return [];
  }

  const blocks = splitIntoBlocks(markdown);
  const allItems: ParsedReportItem[] = [];

  blocks.forEach((blockText, blockIndex) => {
    const lines = blockText.split('\n');
    let inUncertainSection = false;
    let uncertainLines: string[] = [];
    let standardChunks: string[][] = [];
    let currentChunk: string[] = [];

    const flushStandardChunk = () => {
      if (currentChunk.length > 0) {
        standardChunks.push(currentChunk);
        currentChunk = [];
      }
    };

    for (const line of lines) {
      const trimmed = line.trim();

      if (/^##\s+Belirsiz Durum Notu/i.test(trimmed)) {
        flushStandardChunk();
        inUncertainSection = true;
        continue;
      }

      if (/^##\s+/.test(trimmed)) {
        if (inUncertainSection) {
          allItems.push(...parseUncertainBullets(uncertainLines, blockIndex));
          uncertainLines = [];
          inUncertainSection = false;
        } else {
          flushStandardChunk();
        }
        continue;
      }

      if (inUncertainSection) {
        if (/^---+$/.test(trimmed)) {
          allItems.push(...parseUncertainBullets(uncertainLines, blockIndex));
          uncertainLines = [];
          inUncertainSection = false;
        } else {
          uncertainLines.push(line);
        }
        continue;
      }

      // Skip top-level # Editör Raporu line
      if (/^#\s+/.test(trimmed)) {
        continue;
      }

      // Item separators: --- or ### heading or a new **Hata No:** when currentChunk already has one
      if (/^---+$/.test(trimmed) || /^###\s+/.test(trimmed)) {
        flushStandardChunk();
        continue;
      }

      const fieldMatch = line.match(FIELD_LINE_RE);
      if (fieldMatch && normalizeLabel(fieldMatch[1]) === 'hataNo') {
        const alreadyHasHataNo = currentChunk.some((l) => {
          const m = l.match(FIELD_LINE_RE);
          return m && normalizeLabel(m[1]) === 'hataNo';
        });
        if (alreadyHasHataNo) {
          flushStandardChunk();
        }
      }

      currentChunk.push(line);
    }

    if (inUncertainSection) {
      allItems.push(...parseUncertainBullets(uncertainLines, blockIndex));
    }
    flushStandardChunk();

    let parseFallbackIdx = 1;
    for (const chunk of standardChunks) {
      const parsed = parseStandardChunk(chunk, blockIndex, parseFallbackIdx);
      if (parsed) {
        allItems.push(parsed);
        if (parsed.initialStatus === 'Atlandı - Parse Hatası') {
          parseFallbackIdx++;
        }
      }
    }
  });

  return allItems;
}
