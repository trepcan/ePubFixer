export interface ChangelogEntry {
  version: string;
  date: string;
  title: string;
  changes: Array<{ type: 'yeni' | 'iyileştirme' | 'düzeltme'; text: string }>;
}

// En yeni sürüm en üstte; APP_VERSION buradan türetilir
export const CHANGELOG: ChangelogEntry[] = [
  {
    version: '2.2.2',
    date: '2026-12-12',
    title: 'Sürüm bilgisi ve değişiklik geçmişi',
    changes: [
      { type: 'yeni', text: 'Üst başlığa sürüm rozeti eklendi; tıklayınca değişiklik geçmişi açılır.' },
    ],
  },
  {
    version: '2.2.1',
    date: '2026-12-12',
    title: 'Matcher & Entity düzeltmesi',
    changes: [
      { type: 'düzeltme', text: 'Tüm HTML/XML entity\'leri (&rsquo;, &#8217;, &hellip;, &nbsp; …) parse öncesi çözülüyor; XML çekirdek entity\'leri korunuyor.' },
      { type: 'iyileştirme', text: 'Aramada satır sonu, tab ve çoklu boşluklar tek boşluğa indirgeniyor; orijinal girinti korunuyor.' },
      { type: 'iyileştirme', text: 'Bağlam araması blok elementlerin (p, div, li, blockquote, h1–h6, td, th) birleşik metninde yapılıyor.' },
      { type: 'iyileştirme', text: '"…" / "..." içeren bağlamlar parçalara bölünüp aynı blokta sıralı aranıyor.' },
      { type: 'yeni', text: 'Global fallback: bağlam bulunamazsa (Replace All yasağı yoksa) mevcut hâl tüm spine\'da aranıyor.' },
      { type: 'iyileştirme', text: 'Tek değiştirme motoru: karakter ofset haritasıyla <i>, <span>, <a> gibi etiketlere yayılan eşleşmeler etiket/öznitelik korunarak düzeltiliyor.' },
      { type: 'düzeltme', text: 'Tipografik düzeltmeler (\' → ’, - → —) artık yanlışlıkla "Değişiklik Yok" sayılmıyor.' },
      { type: 'düzeltme', text: 'Zaten düzeltilmiş dilim tekrar değiştirilmiyor (idempotence).' },
    ],
  },
  {
    version: '2.2.0',
    date: '2026-12-12',
    title: 'İlk sürüm',
    changes: [
      { type: 'yeni', text: 'EPUB + Editör Raporu ile kesin hataların otomatik düzeltilmesi; dry-run desteği.' },
      { type: 'yeni', text: '[Manuel Düzenleme] ve Belirsiz Durum Notu maddeleri otomatik atlanıyor.' },
      { type: 'yeni', text: '"Replace All yapılmamalı" maddelerinde yalnızca bağlamdaki eşleşme değiştiriliyor.' },
      { type: 'yeni', text: 'Zip-bomb ve 100 MB koruması, XML well-formed doğrulaması, mimetype STORE paketleme.' },
      { type: 'yeni', text: 'Modern arayüz: sürükle-bırak, özet kartları, sekmeli sonuç tablosu, log paneli, .md/.json dışa aktarma, karanlık mod.' },
    ],
  },
];

export const APP_VERSION = CHANGELOG[0].version;
