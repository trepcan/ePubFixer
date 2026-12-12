import type { CheerioAPI } from 'cheerio';
import type { AnyNode, Element, Text } from 'domhandler';

export interface MatchResult {
  matched: boolean;
  dosyaAdi?: string;
  baglam?: string;
  strategy?: 'context' | 'global';
  globalOccurrences?: number;
}

interface NormalizedMap {
  normalized: string;
  /** normalized[i] ← original[start[i], end[i]) */
  start: number[];
  end: number[];
}

type NormForm = 'NFC' | 'NFKC';

export const BLOCK_SELECTOR =
  'p, div, li, blockquote, h1, h2, h3, h4, h5, h6, td, th';

const WIDE_SPACE_RE = /[\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]/;
const ZERO_WIDTH_RE = /[\u200B\u200C\u200D\u2060\uFEFF\u00AD]/;
const WS_RE = /\s/;

function isCombining(cp: number): boolean {
  return (
    (cp >= 0x0300 && cp <= 0x036f) ||
    (cp >= 0x1ab0 && cp <= 0x1aff) ||
    (cp >= 0x1dc0 && cp <= 0x1dff) ||
    (cp >= 0x20d0 && cp <= 0x20ff) ||
    (cp >= 0xfe20 && cp <= 0xfe2f)
  );
}

function tolerate(s: string): string {
  let out = '';
  for (const ch of s) {
    if (ch === '’' || ch === '‘' || ch === '‚' || ch === '′') out += "'";
    else if (ch === '“' || ch === '”' || ch === '„' || ch === '″') out += '"';
    else if (ch === '–' || ch === '—' || ch === '‑' || ch === '‒') out += '-';
    else if (ch === '…') out += '...';
    else if (WIDE_SPACE_RE.test(ch)) out += ' ';
    else if (ZERO_WIDTH_RE.test(ch)) out += ''; // görünmez karakterler (soft hyphen vb.) aramada yok sayılır
    else out += ch;
  }
  return out;
}

/**
 * Unicode (NFC/NFKC) + tipografik tolerans + whitespace collapsing.
 * Her normalize karakter orijinal metindeki [start, end) aralığına haritalanır.
 */
export function normalizeWithMap(input: string, form: NormForm): NormalizedMap {
  const normalized: string[] = [];
  const start: number[] = [];
  const end: number[] = [];
  let lastWasSpace = false;

  let i = 0;
  while (i < input.length) {
    const cp = input.codePointAt(i)!;
    let j = i + (cp > 0xffff ? 2 : 1);
    while (j < input.length) {
      const next = input.codePointAt(j)!;
      if (!isCombining(next)) break;
      j += next > 0xffff ? 2 : 1;
    }

    const piece = tolerate(input.slice(i, j).normalize(form));
    for (const ch of piece) {
      if (WS_RE.test(ch)) {
        if (lastWasSpace) {
          end[end.length - 1] = j; // ardışık boşluk → tek boşluk, aralık genişler
          continue;
        }
        normalized.push(' ');
        start.push(i);
        end.push(j);
        lastWasSpace = true;
      } else {
        normalized.push(ch);
        start.push(i);
        end.push(j);
        lastWasSpace = false;
      }
    }
    i = j;
  }

  return { normalized: normalized.join(''), start, end };
}

export function normalizeQuery(query: string, form: NormForm): string {
  return tolerate(query.normalize(form)).replace(/\s+/g, ' ').trim();
}

export function cleanBulunduguYer(raw: string): string {
  let s = raw.trim();
  const pairs: Array<[string, string]> = [
    ['"', '"'],
    ["'", "'"],
    ['“', '”'],
    ['‘', '’'],
    ['«', '»'],
  ];
  for (const [open, close] of pairs) {
    if (s.length >= 2 && s.startsWith(open) && s.endsWith(close)) {
      s = s.slice(open.length, s.length - close.length).trim();
      break;
    }
  }
  s = s.replace(/^(?:\.{3}|…)\s*/, '').replace(/\s*(?:\.{3}|…)$/, '').trim();
  return s;
}

/** `...` / `…` ile bölünmüş bağlam parçaları (sıralı aranır). */
export function splitContextFragments(raw: string): string[] {
  return cleanBulunduguYer(raw)
    .split(/\.{3}|…/)
    .map((f) => f.trim())
    .filter((f) => f.length > 0);
}

interface Range {
  start: number;
  end: number;
}

/** Normalize uzayda sıralı parça araması; orijinal ofset aralığı döner. */
function findSequential(
  haystack: string,
  fragments: string[],
  form: NormForm,
  map?: NormalizedMap
): Range | null {
  const m = map ?? normalizeWithMap(haystack, form);
  let cursor = 0;
  let first = -1;
  let lastEnd = -1;
  for (const frag of fragments) {
    const q = normalizeQuery(frag, form);
    if (!q) continue;
    const idx = m.normalized.indexOf(q, cursor);
    if (idx === -1) return null;
    if (first === -1) first = idx;
    lastEnd = idx + q.length;
    cursor = lastEnd;
  }
  if (first === -1) return null;
  return { start: m.start[first], end: m.end[lastEnd - 1] };
}

export function findNormalizedRange(
  haystack: string,
  needle: string,
  within?: Range
): Range | null {
  if (!needle) return null;
  for (const form of ['NFC', 'NFKC'] as const) {
    const m = normalizeWithMap(haystack, form);
    const q = normalizeQuery(needle, form);
    if (!q) continue;

    let from = 0;
    while (true) {
      const idx = m.normalized.indexOf(q, from);
      if (idx === -1) break;
      const r = { start: m.start[idx], end: m.end[idx + q.length - 1] };
      if (!within || (r.start >= within.start && r.end <= within.end)) {
        return r;
      }
      from = idx + 1;
    }
  }
  return null;
}

function countNormalizedOccurrences(haystack: string, needle: string): number {
  for (const form of ['NFC', 'NFKC'] as const) {
    const m = normalizeWithMap(haystack, form);
    const q = normalizeQuery(needle, form);
    if (!q) continue;
    let count = 0;
    let from = 0;
    while (true) {
      const idx = m.normalized.indexOf(q, from);
      if (idx === -1) break;
      count++;
      from = idx + q.length;
    }
    if (count > 0) return count;
  }
  return 0;
}

function collectTextNodes(node: AnyNode, out: Text[] = []): Text[] {
  if (node.type === 'text') {
    out.push(node as Text);
  } else if ('children' in node && Array.isArray(node.children)) {
    for (const child of node.children) collectTextNodes(child, out);
  }
  return out;
}

function combinedText(el: Element): string {
  return collectTextNodes(el)
    .map((t) => t.data)
    .join('');
}

function findContextRange(text: string, fragments: string[]): Range | null {
  for (const form of ['NFC', 'NFKC'] as const) {
    const r = findSequential(text, fragments, form);
    if (r) return r;
  }
  return null;
}

/** Blok elementler (iç içe olanlarda en içtekiler), belge sırasıyla. */
function getBlocks($: CheerioAPI): Element[] {
  const blocks = $(BLOCK_SELECTOR).toArray() as Element[];
  if (blocks.length === 0) {
    const body = $('body').toArray() as Element[];
    return body;
  }
  return blocks;
}

function findContextBlocks(
  $: CheerioAPI,
  fragments: string[]
): Array<{ el: Element; context: Range }> {
  if (fragments.length === 0) return [];
  const hits: Array<{ el: Element; context: Range }> = [];
  const hitSet = new Set<Element>();
  for (const el of getBlocks($)) {
    const ctx = findContextRange(combinedText(el), fragments);
    if (ctx) {
      hits.push({ el, context: ctx });
      hitSet.add(el);
    }
  }
  // En içteki blokları tercih et (ör. div > p durumunda p)
  return hits.filter(({ el }) => {
    const descendants = $(el).find(BLOCK_SELECTOR).toArray() as Element[];
    return !descendants.some((d) => hitSet.has(d));
  });
}

/**
 * Tek motor: blok elementin text-node'larını sırayla birleştir, ofset haritasıyla
 * eşleşmeyi bul ve yalnızca ilgili text-node dilimlerini güncelle (etiket/öznitelik korunur).
 */
function replaceInBlock(
  el: Element,
  mevcutHali: string,
  onerilenDuzeltme: string,
  context?: Range
): boolean {
  const nodes = collectTextNodes(el);
  if (nodes.length === 0) return false;

  const offsets: number[] = [];
  let combined = '';
  for (const n of nodes) {
    offsets.push(combined.length);
    combined += n.data;
  }

  // Önce bağlam aralığı içinde, yoksa blok içindeki ilk eşleşme
  const range =
    (context && findNormalizedRange(combined, mevcutHali, context)) ||
    findNormalizedRange(combined, mevcutHali);
  if (!range || range.start >= range.end) return false;
  // Hedef dilim zaten önerilen hâldeyse (ör. ' → ’ tipografik düzeltme) tekrar uygulama: idempotence
  if (combined.slice(range.start, range.end) === onerilenDuzeltme) return false;

  let inserted = false;
  for (let k = 0; k < nodes.length; k++) {
    const nStart = offsets[k];
    const nEnd = nStart + nodes[k].data.length;
    if (nEnd <= range.start || nStart >= range.end) continue;

    const localStart = Math.max(range.start, nStart) - nStart;
    const localEnd = Math.min(range.end, nEnd) - nStart;
    const data = nodes[k].data;
    const replacement = inserted ? '' : onerilenDuzeltme;
    nodes[k].data = data.slice(0, localStart) + replacement + data.slice(localEnd);
    inserted = true;
  }
  return inserted;
}

function escapeXmlText(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export interface SpineDoc {
  path: string;
  $: CheerioAPI;
  modified: boolean;
}

export function applyFixToSpineDocs(
  spineDocs: SpineDoc[],
  bulunduguYerRaw: string,
  mevcutHaliRaw: string,
  onerilenDuzeltmeRaw: string,
  options: { replaceAllForbidden?: boolean } = {}
): MatchResult {
  // Text-node'lar ham (escaped) tutulduğu için arama/yeni metin de escape edilir
  const fragments = splitContextFragments(escapeXmlText(bulunduguYerRaw));
  const mevcutHali = escapeXmlText(mevcutHaliRaw);
  const onerilenDuzeltme = escapeXmlText(onerilenDuzeltmeRaw);

  let anyContextFound = false;

  // 1. Bağlam (bulunduguYer) eşleşen bloklarda ara
  for (const doc of spineDocs) {
    for (const { el, context } of findContextBlocks(doc.$, fragments)) {
      anyContextFound = true;
      if (replaceInBlock(el, mevcutHali, onerilenDuzeltme, context)) {
        doc.modified = true;
        return {
          matched: true,
          dosyaAdi: doc.path,
          baglam: combinedText(el).replace(/\s+/g, ' ').trim(),
          strategy: 'context',
        };
      }
    }
  }

  // 2. Global fallback: bağlam hiç bulunamadıysa ve Replace All yasağı yoksa
  if (anyContextFound || options.replaceAllForbidden) {
    return { matched: false };
  }

  let total = 0;
  let firstHit: { doc: SpineDoc; el: Element } | null = null;
  for (const doc of spineDocs) {
    // Yaprak bloklar: iç içe div > p durumunda çift sayımı önler
    const blocks = getBlocks(doc.$);
    const leaves = blocks.filter((b) => doc.$(b).find(BLOCK_SELECTOR).length === 0);
    for (const el of leaves) {
      const c = countNormalizedOccurrences(combinedText(el), mevcutHali);
      if (c > 0) {
        total += c;
        if (!firstHit) firstHit = { doc, el };
      }
    }
  }

  if (firstHit && replaceInBlock(firstHit.el, mevcutHali, onerilenDuzeltme)) {
    firstHit.doc.modified = true;
    return {
      matched: true,
      dosyaAdi: firstHit.doc.path,
      baglam: combinedText(firstHit.el).replace(/\s+/g, ' ').trim(),
      strategy: 'global',
      globalOccurrences: total,
    };
  }

  return { matched: false };
}
