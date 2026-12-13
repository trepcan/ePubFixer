# Değişiklik Günlüğü

## v3.1.1 - 2026-12-13: Rapor Değerlerinde Tırnak Temizliği

- **Düzeltme:** Rapor ayrıştırıcısı, mevcut/önerilen metinlerin ve dosya adlarının çevresindeki eşleşen backtick/alıntı sarmalayıcılarını temizler; tek taraflı editoryal tırnakları korur.
- **İyileştirme:** Başeditör promptu, rapor değerlerinin ekstra tırnak veya backtick olmadan düz metin verilmesini açıkça ister.

## v3.1.0 - 2026-12-13: Editör Raporu İlerlemesi ve Toplu Dışa Aktarım

- **Yeni Özellik:** Rapor uygulama sırasında canlı süre ve hareketli ilerleme paneli gösterilir; birden fazla `.md`/`.txt` raporu doğal dosya sırasıyla birleştirilebilir.
- **Yeni Özellik:** Düzeltilmeyen maddeler dosya adına göre gruplandırılmış kontrol listesi olarak görüntülenip indirilebilir.
- **Yeni Özellik:** Düzeltilmiş EPUB, raporlar, JSON ve varsa ham AI raporu tek ZIP arşivinde indirilebilir.

## v3.0.2 - 2026-12-13: Yerleşik SEA Paketleme

- **Düzeltme:** Windows uygulaması, yerel Node.js çalıştırılabilir dosyasına sunucu kodu ve istemci varlıkları gömülerek harici ikili indirmeden oluşturulur.
- **İyileştirme:** macOS SEA çıktısı GitHub Actions üzerinde derlenip artifact olarak yayımlanır.

## v3.0.1 - 2026-12-13: Hazır İkili Paketleme Hedefleri

- **Düzeltme:** Windows ve macOS paketleri, kaynak koddan derleme gerektirmeyen hazır Node.js 18 ikililerini kullanır.

## v3.0.0 - 2026-12-13: Taşınabilir Masaüstü Paketleri

- **Yeni Özellik:** Windows x64 ve Apple Silicon/Intel macOS için Node.js gerektirmeyen tek dosyalık uygulama paketleri oluşturma betikleri eklendi.
- **İyileştirme:** Sunucu derlenmiş istemciyi SPA fallback ile sunar, başlatıldığında tarayıcıyı açar ve Türkçe kapatma bilgisi gösterir.
- **İyileştirme:** macOS Gatekeeper uyarısı, çalıştırma izni ve karantina özniteliği için kısa kullanım kılavuzu oluşturulur.

## v2.9.4 - 2026-12-13: Gemini Modellerinin İlk Yüklenmesi

- **Düzeltme:** Model listesi yanıtı metin olarak okunup güvenli biçimde ayrıştırılır; boş veya geçersiz JSON ilk açılışta ham ayrıştırma hatası oluşturmaz.
- **İyileştirme:** Kayıtlı API anahtarıyla açılış yüklemesi ağ/boş yanıt hatalarında 1,5 saniye arayla en fazla üç kez sessizce yeniden denenir.
- **İyileştirme:** Model listesi `cachedGeminiModels` anahtarıyla önbelleğe alınır; önbellek hemen gösterilir ve geçersiz/kayıp model seçimi en üstteki hızlı modele alınır.

## v2.9.3 - 2026-12-13: Varsayılan İşlem Davranışı

- **Düzeltme:** Dry-run varsayılan olarak kapalıdır; işlem başlatıldığında düzeltmeler uygulanır ve önizleme isteyen kullanıcı dry-run seçeneğini ayrıca açabilir.

## v2.9.2 - 2026-12-13: Gemini Metin Modeli Listesi Sıkılaştırması

- **Düzeltme:** Görsel, ses, ajan ve diğer metin dışı model kimlikleri filtrelenir; yalnızca `gemini-` ve `gemma-` genel amaçlı metin modelleri listelenir.
- **Düzeltme:** Aynı görünen ada sahip tarihli kopyalar tekilleştirilerek ana/kararlı model kimliği tercih edilir.
- **İyileştirme:** Her kategori, sürüm puanı ve kararlılık önceliklerine göre en güncel modelden en eskiye sıralanır.

## v2.9.1 - 2026-12-13: Gemini Model Listesi İyileştirmeleri

- **Düzeltme:** Metin dışı Gemini modelleri model listesinden çıkarılır; metin modelleri hızlı, Pro ve diğer kategorilerinde sürüm/kararlılık sırasına göre gösterilir.
- **İyileştirme:** Model seçimi kategori gruplarına ayrıldı ve en güncel Flash modeli varsayılan seçilir.
- **Yeni Özellik:** 429 kota hatası veren model gün sonuna kadar tarayıcıda işaretlenir ve seçim listesinde belirtilir.

## v2.9.0 - 2026-12-13: Bağlam Odaklı Eşleştirme

- **Düzeltme:** Rapor konumunda EPUB omurgasında bulunan XHTML/HTML dosyası belirtildiğinde eşleştirme ve global fallback yalnızca o dosyayla sınırlandırılır.
- **Düzeltme:** Replace All yasağı veya yinelenen kısa ifadelerde eşleşme, dosya içindeki tekil bağlam paragrafına sabitlenir; belirsiz eşleşmeler değiştirilmeden bırakılır.
- **İyileştirme:** Başeditör promptu, yanlış eşleşmeleri azaltmak için bağlamsız tek kelime yerine benzersiz 2-4 kelimelik öbek ister.

## v2.8.0 - 2026-12-12: AI Tarama Dayanıklılığı ve Süre Özeti

- **İyileştirme:** Bölümler 75.000 karaktere kadar aynı pakette birleştirilir; daha uzun tek bölümler kendi paketiyle gönderilir ve havuz en fazla iki paralel istekle çalışır.
- **Düzeltme:** 429, 500, 503 ve geçici ağ hatalarında jitter içeren üstel yeniden denemeler eklendi; Pro/Preview modelleri üçüncü 503 yanıtından sonra Flash'a düşebilir.
- **Yeni Özellik:** Hem rapor hem AI işlemlerinin tamamlanma süresi sonuç ekranında ve Markdown/JSON dışa aktarımlarında gösterilir; AI model ve düşünme seviyesi de eklenir.

## v2.7.0 - 2026-12-12: AI Tarama Hızı ve İptal Desteği

- **İyileştirme:** EPUB bölümleri 45.000 karaktere kadar paketlenir ve en fazla üç Gemini isteği paralel yürütülür; sonuçlar özgün bölüm sırasıyla birleştirilir.
- **İyileştirme:** Gemini kota yanıtlarında paket bazında 5, 15 ve 30 saniyelik üstel yeniden deneme uygulanır.
- **Yeni Özellik:** Tarama ekranına canlı süre sayacı ve Durdur düğmesi eklendi; istemci bağlantısı kesildiğinde açık Gemini istekleri iptal edilir.
- **İyileştirme:** Tamamlanan AI taramalarının geçen süresi sonuç özetinde gösterilir.

## v2.6.0 - 2026-12-12: Gemini Düşünme Seviyesi ve Yanıt İyileştirmeleri

- **Yeni Özellik:** Gemini taraması için düşük, orta ve yüksek düşünme seviyeleri eklendi; seçim tarayıcıda saklanır ve her seviyenin açıklaması arayüzde gösterilir.
- **Düzeltme:** Gemini yanıtlarında düşünce parçaları rapordan ayıklanır; boş yanıtlar için bitiş ve güvenlik engeli nedenleri açıklanır.
- **İyileştirme:** Çıktı bütçesi, güvenlik eşikleri ve bölüm grubu boyutu uzun taramalara göre ayarlandı; thinking yapılandırmasını desteklemeyen istekler yapılandırmasız yeniden denenir.

## v2.5.1 - 2026-12-12: Gemini Model Uyumluluğu

- **Düzeltme:** Gemini model adları ve REST uç noktası normalize edildi; 404 yanıtlarında Google hata ayrıntısı gösterilir ve uygun modelle otomatik yeniden denenir.
- **Düzeltme:** Desteklenen Gemini modelleri API anahtarıyla dinamik yüklenir; yalnızca `generateContent` destekleyen modeller listelenir.

## v2.5.0 - 2026-12-12: Birleşik Başeditör Promptu

- **İyileştirme:** Gemini taraması; OCR/dizgi, güncel TDK, noktalama, dil bilgisi, sınırlı üslup tekrarları ve biçimsel kusurlar için yeni birleşik başeditör promptunu kullanır.
- **İyileştirme:** Yazar üslubunu koruma, sıfır değişimi dışlama, birebir alıntı ve kesin rapor şablonu kuralları prompta eklendi.

## v2.4.0 - 2026-12-12: Çift Modlu EPUB Taraması

- **Yeni Özellik:** Hazır Editör Raporu kullanmanın yanında EPUB bölümleri Gemini 2.5 Flash veya Pro ile doğrudan taranabilir.
- **Yeni Özellik:** AI raporu mevcut eşleştirme ve düzeltme hattından geçirilir; tarama ilerlemesi canlı izlenebilir ve ham rapor Markdown olarak indirilebilir.
- **İyileştirme:** Gemini API anahtarı yalnızca istek sırasında sunucuya gönderilir; tarayıcıda saklama kullanıcı tercihine bağlıdır.

## v2.3.1 - 2026-12-12: Sayfa Başlığı Sürüm Bilgisi

- **Düzeltme:** Tarayıcı sekmesindeki sürüm bilgisi artık merkezi `APP_VERSION` değerinden alınır.

## v2.3.0 - 2026-12-12: İnteraktif Onay ve Canlı Düzenleme

- **Yeni Özellik:** Önerilen EPUB düzeltmeleri uygulama öncesinde etkileşimli olarak incelenip onaylanabilir.
- **Yeni Özellik:** Düzenleme sonuçları arayüz üzerinden canlı olarak gözden geçirilebilir ve değiştirilebilir.

## v2.2.0 - 2026-12-12: Entity ve Whitespace Normalizasyonu

- **Düzeltme:** HTML/XML entity karakterleri düzenleme öncesinde doğru biçimde çözümlenir.
- **İyileştirme:** Satır sonu, sekme ve çoklu boşluklar eşleştirme sırasında normalize edilir.

## v2.1.0 - 2026-12-12: Parser ve Matcher İyileştirmeleri

- **İyileştirme:** Rapor ayrıştırma ve EPUB içeriğinde bağlam eşleştirme doğruluğu iyileştirildi.
- **Düzeltme:** Değişiklik gerektirmeyen veya belirsiz rapor maddelerinin ele alınışı iyileştirildi.

## v2.0.0 - 2026-12-12: Çekirdek Motor

- **Yeni Özellik:** EPUB dosyalarını editör raporlarına göre işleyen çekirdek düzeltme motoru eklendi.
- **Yeni Özellik:** Dry-run, ZIP/XML doğrulama ve işlem sonuçlarını raporlama desteği eklendi.
