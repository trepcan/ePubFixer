# Geliştirme Kuralları

## Versiyon ve Sürüm Notu Kuralı

Bu projede yapılan her yeni özellik (`minor`), hata düzeltmesi (`patch`) veya büyük mimari değişiklik (`major`) sonrasında:

1. Değişikliğin kapsamına uygun olarak `npm run bump:minor`, `npm run bump:patch` veya `npm run bump:major` komutunu çalıştırarak tüm `package.json` ve `shared/version.ts` sürüm bilgilerini senkronize et.
2. Değişikliği anlaşılır Türkçe maddelerle hem `CHANGELOG.md` dosyasının en üst sürüm bölümüne hem de `shared/version.ts` içindeki `RELEASE_NOTES` dizisinin başına ekle.
