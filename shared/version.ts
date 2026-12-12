export type ReleaseChangeType = 'feat' | 'fix' | 'perf';

export interface ReleaseChange {
  type: ReleaseChangeType;
  text: string;
}

export interface ReleaseNote {
  version: string;
  date: string;
  title: string;
  changes: ReleaseChange[];
}

export const APP_VERSION = "2.3.1";
export const RELEASE_DATE = "2026-12-12";

export const RELEASE_NOTES: ReleaseNote[] = [
  {
    version: '2.3.1',
    date: RELEASE_DATE,
    title: 'Sayfa Başlığı Sürüm Bilgisi',
    changes: [
      { type: 'fix', text: 'Tarayıcı sekmesindeki sürüm bilgisi artık merkezi APP_VERSION değerinden alınır.' },
    ],
  },
  {
    version: '2.3.0',
    date: RELEASE_DATE,
    title: 'İnteraktif Onay ve Canlı Düzenleme',
    changes: [
      { type: 'feat', text: 'Önerilen EPUB düzeltmeleri uygulama öncesinde etkileşimli olarak incelenip onaylanabilir.' },
      { type: 'feat', text: 'Düzenleme sonuçları arayüz üzerinden canlı olarak gözden geçirilebilir ve değiştirilebilir.' },
    ],
  },
  {
    version: '2.2.0',
    date: '2026-12-12',
    title: 'Entity ve Whitespace Normalizasyonu',
    changes: [
      { type: 'fix', text: 'HTML/XML entity karakterleri düzenleme öncesinde doğru biçimde çözümlenir.' },
      { type: 'perf', text: 'Satır sonu, sekme ve çoklu boşluklar eşleştirme sırasında normalize edilir.' },
    ],
  },
  {
    version: '2.1.0',
    date: '2026-12-12',
    title: 'Parser ve Matcher İyileştirmeleri',
    changes: [
      { type: 'perf', text: 'Rapor ayrıştırma ve EPUB içeriğinde bağlam eşleştirme doğruluğu iyileştirildi.' },
      { type: 'fix', text: 'Değişiklik gerektirmeyen veya belirsiz rapor maddelerinin ele alınışı iyileştirildi.' },
    ],
  },
  {
    version: '2.0.0',
    date: '2026-12-12',
    title: 'Çekirdek Motor',
    changes: [
      { type: 'feat', text: 'EPUB dosyalarını editör raporlarına göre işleyen çekirdek düzeltme motoru eklendi.' },
      { type: 'feat', text: 'Dry-run, ZIP/XML doğrulama ve işlem sonuçlarını raporlama desteği eklendi.' },
    ],
  },
];
