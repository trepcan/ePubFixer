import { describe, it, expect } from 'vitest';
import * as cheerio from 'cheerio';
import { applyFixToSpineDocs, normalizeWithMap, splitContextFragments } from '../matcher.js';
import { preprocessXmlEntities } from '../epubProcessor.js';

function doc(xml: string) {
  const $ = cheerio.load(preprocessXmlEntities(xml), {
    xml: { xmlMode: true, decodeEntities: false },
  });
  return { path: 'test.xhtml', $, modified: false };
}

describe('matcher', () => {
  it('decodes HTML entities but keeps XML core entities', () => {
    const out = preprocessXmlEntities(
      '&rsquo;&#8216;&rdquo;&#8220;&mdash;&ndash;&hellip;&nbsp;&#x2019;&eacute; &amp;&lt;&gt;&quot;&apos;&#38;'
    );
    expect(out).toBe('’‘”“—–…\u00a0’é &amp;&lt;&gt;&quot;&apos;&#38;');
  });

  it('collapses whitespace with an offset map', () => {
    const m = normalizeWithMap('a\n    b\t\tc', 'NFC');
    expect(m.normalized).toBe('a b c');
    expect([m.start[1], m.end[1]]).toEqual([1, 6]);
  });

  it('splits bulunduguYer on ellipsis', () => {
    expect(splitContextFragments('"...bir … iki...üç..."')).toEqual(['bir', 'iki', 'üç']);
  });

  it('replaces across <i>/<a> spanning 3 text nodes preserving tags & attributes', () => {
    const d = doc(
      '<html><body><div><p>Önce <i>uzun</i> <a href="#n1" class="x">yol</a>culuk başladı.</p></div></body></html>'
    );
    const r = applyFixToSpineDocs([d], '...Önce uzun yolculuk...', 'uzun yolculuk', 'kısa gezi');
    expect(r.matched).toBe(true);
    expect(d.$('p').text()).toBe('Önce kısa gezi başladı.');
    expect(d.$('a').attr('href')).toBe('#n1');
    expect(d.$('a').attr('class')).toBe('x');
    expect(d.$('i').length).toBe(1);
  });

  it('prefers the occurrence inside the bulunduguYer context within the block', () => {
    const d = doc('<html><body><p>kedi geldi, sonra yine kedi kaçtı.</p></body></html>');
    const r = applyFixToSpineDocs([d], 'yine kedi kaçtı', 'kedi', 'köpek', {
      replaceAllForbidden: true,
    });
    expect(r.matched).toBe(true);
    expect(d.$('p').text()).toBe('kedi geldi, sonra yine köpek kaçtı.');
  });

  it('skips global fallback when Replace All is forbidden', () => {
    const d = doc('<html><body><p>tekil ifade</p></body></html>');
    const r = applyFixToSpineDocs([d], 'olmayan bağlam', 'tekil', 'tek', {
      replaceAllForbidden: true,
    });
    expect(r.matched).toBe(false);
  });

  it('escapes & and < in the replacement (stays well-formed)', () => {
    const d = doc('<html><body><p>Tom ve Jerry</p></body></html>');
    const r = applyFixToSpineDocs([d], 'Tom ve Jerry', 'ile', 'x', {});
    expect(r.matched).toBe(false);
    const r2 = applyFixToSpineDocs([d], 'Tom ve Jerry', 've', '&', {});
    expect(r2.matched).toBe(true);
    expect(d.$.xml()).toContain('Tom &amp; Jerry');
  });
});
