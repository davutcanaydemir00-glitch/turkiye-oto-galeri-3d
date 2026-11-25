# Google Play'e yükleme rehberi

Oyun bir web uygulamasıdır. Google Play'e, yayınlanan web adresini tam ekran açan
bir Android paketi (AAB) olarak yüklenir. Bu yönteme "Trusted Web Activity" denir.
Oyun güncellemeleri Replit'te yeniden yayınladığınız anda telefonlara gelir; her
küçük değişiklik için Play'e yeni paket yüklemeniz gerekmez.

## Oyunda hazır olanlar

- Uygulama bilgileri: ad, PNG simgeler (192 / 512, maskable), tam ekran, yatay ekran.
- Gizlilik politikası sayfası: `<yayın adresi>/privacy.html`.
- Çevrimdışı açılış önbelleği.
- Dokunmatik direksiyon, D/N/R vites, gaz, fren, el freni, korna, kamera düğmesi.
- Telefon yavaşlarsa çözünürlük ve gölgeleri kendiliğinden azaltan akıcılık ayarı.

## 1. Oyunu yayınla

Replit'te **Publish** düğmesine bas. Yayın adresini not al
(örnek: `https://ornek-ad.replit.app`).

## 2. Android paketini oluştur (PWABuilder, bilgisayarda tarayıcıdan)

1. https://www.pwabuilder.com adresine git ve yayın adresini yapıştır.
2. **Package for stores → Android → Google Play** seç.
3. Ayarlar:
   - Package ID: örneğin `com.adınız.otogaleri3d` (sonradan değiştirilemez)
   - App name: `Türkiye Oto Galeri 3D`
   - Display mode: `Fullscreen`, Orientation: `Landscape`
   - Signing key: **Create new** (ilk kez) — indirilen zip içindeki imza
     dosyasını (`.keystore`) ve şifreleri **güvenli bir yerde sakla**. Kaybedersen
     güncelleme yükleyemezsin.
4. İndirilen zip içinde `app-release-bundle.aab` ve `assetlinks.json` olur.

## 3. Alan adı doğrulama dosyası (assetlinks.json)

Bu dosya olmadan oyun, telefonda üstte adres çubuğuyla açılır.

1. Zip'teki `assetlinks.json` dosyasını bu projede
   `artifacts/turkiye-oto-galeri-3d/public/.well-known/assetlinks.json` yoluna koy
   (ya da içeriğini Replit Agent'a yapıştır, o eklesin).
2. Play Console'da **Play App Signing** açıksa (varsayılan), Console →
   **Uygulama bütünlüğü → Uygulama imzalama** sayfasındaki **SHA-256** parmak izini
   de bu dosyadaki `sha256_cert_fingerprints` listesine ekle.
3. Tekrar **Publish** yap. `<yayın adresi>/.well-known/assetlinks.json` açılınca
   dosya görünmeli.

## 4. Play Console

1. https://play.google.com/console — geliştirici hesabı (tek seferlik 25 USD).
2. **Uygulama oluştur** → Oyun, Ücretsiz.
3. **Mağaza girişi**: kısa/uzun açıklama, 512×512 simge
   (`public/icons/icon-512.png`), 1024×500 tanıtım görseli, en az 2 yatay ekran görüntüsü.
4. **Uygulama içeriği**:
   - Gizlilik politikası: `<yayın adresi>/privacy.html`
   - Reklam: Yok
   - Veri güvenliği: Veri toplanmıyor / paylaşılmıyor
   - İçerik derecelendirmesi anketi, hedef kitle (13+ önerilir)
5. **Test → Kapalı test**: `.aab` dosyasını yükle. Yeni kişisel hesaplarda Google,
   üretime çıkmadan önce 12 test kullanıcısıyla 14 gün kapalı test ister.
6. Ardından **Üretim**e gönder.

## Notlar

- Oyun internet ister (3D modeller ilk açılışta indirilir, sonra önbellekten gelir).
- Eski telefonlarda grafik kalitesini oyun içi ayarlardan **Düşük** seçmek akıcılığı artırır.
