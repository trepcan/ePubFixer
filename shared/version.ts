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

export const APP_VERSION = "3.1.1";
export const RELEASE_DATE = "2026-12-13";

export const RELEASE_NOTES: ReleaseNote[] = [
  {
    version: '3.1.1',
    date: RELEASE_DATE,
    title: 'Rapor Değerlerinde Tırnak Temizliği',
    changes: [
      { type: 'fix', text: 'Rapor ayrıştırıcısı, mevcut/önerilen metinlerin ve dosya adlarının çevresindeki eşleşen backtick/alıntı sarmalayıcılarını temizler; tek taraflı editoryal tırnakları korur.' },
      { type: 'perf', text: 'Başeditör promptu, rapor değerlerinin ekstra tırnak veya backtick olmadan düz metin verilmesini açıkça ister.' },
    ],
  },
  {
    version: '3.1.0',
    date: RELEASE_DATE,
    title: 'Editör Raporu İlerlemesi ve Toplu Dışa Aktarım',
    changes: [
      { type: 'feat', text: 'Rapor uygulama sırasında canlı süre ve hareketli ilerleme paneli gösterilir; birden fazla .md/.txt raporu doğal dosya sırasıyla birleştirilebilir.' },
      { type: 'feat', text: 'Düzeltilmeyen maddeler dosya adına göre gruplandırılmış kontrol listesi olarak görüntülenip indirilebilir.' },
      { type: 'feat', text: 'Düzeltilmiş EPUB, raporlar, JSON ve varsa ham AI raporu tek ZIP arşivinde indirilebilir.' },
    ],
  },
  {
    version: '3.0.2',
    date: RELEASE_DATE,
    title: 'Yerleşik SEA Paketleme',
    changes: [
      { type: 'fix', text: 'Windows uygulaması, yerel Node.js çalıştırılabilir dosyasına sunucu kodu ve istemci varlıkları gömülerek harici ikili indirmeden oluşturulur.' },
      { type: 'perf', text: 'macOS SEA çıktısı GitHub Actions üzerinde derlenip artifact olarak yayımlanır.' },
    ],
  },
  {
    version: '3.0.1',
    date: RELEASE_DATE,
    title: 'Hazır İkili Paketleme Hedefleri',
    changes: [
      { type: 'fix', text: 'Windows ve macOS paketleri, kaynak koddan derleme gerektirmeyen hazır Node.js 18 ikililerini kullanır.' },
    ],
  },
  {
    version: '3.0.0',
    date: RELEASE_DATE,
    title: 'Taşınabilir Masaüstü Paketleri',
    changes: [
      { type: 'feat', text: 'Windows x64 ve Apple Silicon/Intel macOS için Node.js gerektirmeyen tek dosyalık uygulama paketleri oluşturma betikleri eklendi.' },
      { type: 'perf', text: 'Sunucu derlenmiş istemciyi SPA fallback ile sunar, başlatıldığında tarayıcıyı açar ve Türkçe kapatma bilgisi gösterir.' },
      { type: 'perf', text: 'macOS Gatekeeper uyarısı, çalıştırma izni ve karantina özniteliği için kısa kullanım kılavuzu oluşturulur.' },
    ],
  },
  {
    version: '2.9.4',
    date: RELEASE_DATE,
    title: 'Gemini Modellerinin İlk Yüklenmesi',
    changes: [
      { type: 'fix', text: 'Model listesi yanıtı metin olarak okunup güvenli biçimde ayrıştırılır; boş veya geçersiz JSON ilk açılışta ham ayrıştırma hatası oluşturmaz.' },
      { type: 'perf', text: 'Kayıtlı API anahtarıyla açılış yüklemesi ağ/boş yanıt hatalarında 1,5 saniye arayla en fazla üç kez sessizce yeniden denenir.' },
      { type: 'perf', text: 'Model listesi cachedGeminiModels anahtarıyla önbelleğe alınır; önbellek hemen gösterilir ve geçersiz/kayıp model seçimi en üstteki hızlı modele alınır.' },
    ],
  },
  {
    version: '2.9.3',
    date: RELEASE_DATE,
    title: 'Varsayılan İşlem Davranışı',
    changes: [
      { type: 'fix', text: 'Dry-run varsayılan olarak kapalıdır; işlem başlatıldığında düzeltmeler uygulanır ve önizleme isteyen kullanıcı dry-run seçeneğini ayrıca açabilir.' },
    ],
  },
  {
    version: '2.9.2',
    date: RELEASE_DATE,
    title: 'Gemini Metin Modeli Listesi Sıkılaştırması',
    changes: [
      { type: 'fix', text: 'Görsel, ses, ajan ve diğer metin dışı model kimlikleri filtrelenir; yalnızca gemini- ve gemma- genel amaçlı metin modelleri listelenir.' },
      { type: 'fix', text: 'Aynı görünen ada sahip tarihli kopyalar tekilleştirilerek ana/kararlı model kimliği tercih edilir.' },
      { type: 'perf', text: 'Her kategori, sürüm puanı ve kararlılık önceliklerine göre en güncel modelden en eskiye sıralanır.' },
    ],
  },
  {
    version: '2.9.1',
    date: RELEASE_DATE,
    title: 'Gemini Model Listesi İyileştirmeleri',
    changes: [
      { type: 'fix', text: 'Metin dışı Gemini modelleri model listesinden çıkarılır; metin modelleri hızlı, Pro ve diğer kategorilerinde sürüm/kararlılık sırasına göre gösterilir.' },
      { type: 'perf', text: 'Model seçimi kategori gruplarına ayrıldı ve en güncel Flash modeli varsayılan seçilir.' },
      { type: 'feat', text: '429 kota hatası veren model gün sonuna kadar tarayıcıda işaretlenir ve seçim listesinde belirtilir.' },
    ],
  },
  {
    version: '2.9.0',
    date: RELEASE_DATE,
    title: 'Bağlam Odaklı Eşleştirme',
    changes: [
      { type: 'fix', text: 'Rapor konumunda EPUB omurgasında bulunan XHTML/HTML dosyası belirtildiğinde eşleştirme ve global fallback yalnızca o dosyayla sınırlandırılır.' },
      { type: 'fix', text: 'Replace All yasağı veya yinelenen kısa ifadelerde eşleşme, dosya içindeki tekil bağlam paragrafına sabitlenir; belirsiz eşleşmeler değiştirilmeden bırakılır.' },
      { type: 'perf', text: 'Başeditör promptu, yanlış eşleşmeleri azaltmak için bağlamsız tek kelime yerine benzersiz 2-4 kelimelik öbek ister.' },
    ],
  },
  {
    version: '2.8.0',
    date: RELEASE_DATE,
    title: 'AI Tarama Dayanıklılığı ve Süre Özeti',
    changes: [
      { type: 'perf', text: 'Bölümler 75.000 karaktere kadar aynı pakette birleştirilir; daha uzun tek bölümler kendi paketiyle gönderilir ve havuz en fazla iki paralel istekle çalışır.' },
      { type: 'fix', text: '429, 500, 503 ve geçici ağ hatalarında jitter içeren üstel yeniden denemeler eklendi; Pro/Preview modelleri üçüncü 503 yanıtından sonra Flash modeline düşebilir.' },
      { type: 'feat', text: 'Hem rapor hem AI işlemlerinin tamamlanma süresi sonuç ekranında ve Markdown/JSON dışa aktarımlarında gösterilir; AI model ve düşünme seviyesi de eklenir.' },
    ],
  },
  {
    version: '2.7.0',
    date: RELEASE_DATE,
    title: 'AI Tarama Hızı ve İptal Desteği',
    changes: [
      { type: 'perf', text: 'EPUB bölümleri 45.000 karaktere kadar paketlenir ve en fazla üç Gemini isteği paralel yürütülür; sonuçlar özgün bölüm sırasıyla birleştirilir.' },
      { type: 'perf', text: 'Gemini kota yanıtlarında paket bazında 5, 15 ve 30 saniyelik üstel yeniden deneme uygulanır.' },
      { type: 'feat', text: 'Tarama ekranına canlı süre sayacı ve Durdur düğmesi eklendi; istemci bağlantısı kesildiğinde açık Gemini istekleri iptal edilir.' },
      { type: 'perf', text: 'Tamamlanan AI taramalarının geçen süresi sonuç özetinde gösterilir.' },
    ],
  },
  {
    version: '2.6.0',
    date: RELEASE_DATE,
    title: 'Gemini Düşünme Seviyesi ve Yanıt İyileştirmeleri',
    changes: [
      { type: 'feat', text: 'Gemini taraması için düşük, orta ve yüksek düşünme seviyeleri eklendi; seçim tarayıcıda saklanır ve her seviyenin açıklaması arayüzde gösterilir.' },
      { type: 'fix', text: 'Gemini yanıtlarında düşünce parçaları rapordan ayıklanır; boş yanıtlar için bitiş ve güvenlik engeli nedenleri açıklanır.' },
      { type: 'perf', text: 'Çıktı bütçesi, güvenlik eşikleri ve bölüm grubu boyutu uzun taramalara göre ayarlandı; thinking yapılandırmasını desteklemeyen istekler yapılandırmasız yeniden denenir.' },
    ],
  },
  {
    version: '2.5.1',
    date: RELEASE_DATE,
    title: 'Gemini Model Uyumluluğu',
    changes: [
      { type: 'fix', text: 'Gemini model adları ve REST uç noktası normalize edildi; 404 yanıtlarında Google hata ayrıntısı gösterilir ve uygun modelle otomatik yeniden denenir.' },
      { type: 'fix', text: 'Desteklenen Gemini modelleri API anahtarıyla dinamik yüklenir; yalnızca generateContent destekleyen modeller listelenir.' },
    ],
  },
  {
    version: '2.5.0',
    date: RELEASE_DATE,
    title: 'Birleşik Başeditör Promptu',
    changes: [
      { type: 'perf', text: 'Gemini taraması OCR/dizgi, güncel TDK, noktalama, dil bilgisi, sınırlı üslup tekrarları ve biçimsel kusurlar için yeni birleşik başeditör promptunu kullanır.' },
      { type: 'perf', text: 'Yazar üslubunu koruma, sıfır değişimi dışlama, birebir alıntı ve kesin rapor şablonu kuralları prompta eklendi.' },
    ],
  },
  {
    version: '2.4.0',
    date: RELEASE_DATE,
    title: 'Çift Modlu EPUB Taraması',
    changes: [
      { type: 'feat', text: 'Hazır Editör Raporu kullanımına ek olarak EPUB bölümleri Gemini 2.5 Flash veya Pro ile doğrudan taranabilir.' },
      { type: 'feat', text: 'AI raporu mevcut eşleştirme ve düzeltme hattından geçirilir; tarama ilerlemesi canlı izlenebilir ve ham rapor Markdown olarak indirilebilir.' },
      { type: 'perf', text: 'Gemini API anahtarı yalnızca istek sırasında sunucuya gönderilir; tarayıcıda saklama kullanıcı tercihine bağlıdır.' },
    ],
  },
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
