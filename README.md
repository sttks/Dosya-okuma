# Dosya Masası

UYAP dava dosyalarını tek, sade bir ekranda okumak, arşivlemek ve tek tıkla yazdırmak için Windows uygulaması.

- **İndirme:** Yargı PRO masaüstü uygulaması yapar. Dosya Masası UYAP'a hiç bağlanmaz, şifre veya PIN istemez.
- **Arşiv:** OneDrive içindeki bir klasör. İki bilgisayar da aynı klasörü okur.
- **Okuma:** Dosya listesi, evrak listesi ve tek tıkla önizleme. PDF ve TIFF evraklar uygulama içinde açılır.
- **Yazdırma:** "Dosyayı yazdır" tüm evrakları tarih sırasıyla tek belgede birleştirip varsayılan yazıcıya gönderir. Kapak sayfası ve "sadece basılmamışlar" seçeneği vardır.

## Müvekkiller

Yan menüdeki **Müvekkiller** bölümü, bilgisayardaki müvekkil evrakları klasörünü okur ve vekaletnamelerden müvekkil listesini kendisi çıkarır: ad soyad veya şirket unvanı, T.C. kimlik no (sağlama hanesiyle doğrulanır), vergi no, adres, telefon, doğum tarihi, baba adı, noter, yevmiye no ve vekaletname tarihi.

- **Klasör düzeni:** Her müvekkil için bir alt klasör en iyi sonucu verir (`Müvekkiller\Ahmet Yılmaz\vekaletname.pdf`). O klasördeki tüm evraklar o müvekkile bağlanır. Klasörde vekaletname okunamazsa müvekkil yine klasör adıyla listelenir. Tek klasörde karışık duran evraklardan ise yalnızca vekaletnameler müvekkil olur.
- **Taranmış evraklar:** Metni olmayan PDF'ler, JPG/PNG fotoğraflar ve TIFF'ler Türkçe yazı tanıma (Tesseract OCR) ile okunur. Motor ve Türkçe dil verisi uygulamanın içindedir; evraklar internete veya başka bir yere gönderilmez.
- **Hız:** Yalnız yeni veya değişmiş evraklar okunur. İlk tarama sayfa başına 1-2 saniye sürebilir, yarıda durdurulursa kaldığı yerden devam eder.
- **Düzeltme:** Her bilgi "Düzelt" ile değiştirilebilir. Elle düzeltilen alanlar sonraki taramalarda ezilmez. "Listeden çıkar" evrakları silmez.
- **Dosyalarla bağlantı:** Adı dosyanın taraf bilgisinde geçen müvekkilin sayfasında o dosyalar listelenir, tıklayınca Dosyalar bölümünde açılır.
- Liste arşiv klasöründe `muvekkiller.json` olarak tutulur; iki bilgisayar da aynı listeyi görür. Müvekkil klasörünün yolu her bilgisayarda ayrı seçilir.

## Kurulum

1. GitHub'da bu deponun **Actions** sekmesinden son başarılı "Windows kurulum dosyası" çalışmasını açın ve `DosyaMasasi-kurulum` dosyasını indirin.
2. İçindeki `.exe` dosyasını çalıştırın. Yönetici izni gerekmez.
3. Önerilir: Sessiz ve önizlemesiz yazdırma için [SumatraPDF](https://www.sumatrapdfreader.org/) kurun. Kurulu değilse uygulama yazdırmayı Windows'un varsayılan PDF programına bırakır.

## İlk açılış

**İndirmeyi yapacak bilgisayarda** (Yargı PRO bu bilgisayarda kurulu olmalı):

1. Yargı PRO'yu açın, UYAP'a e-imza veya e-Devlet ile girin.
2. Yargı PRO › Ayarlar › Komut satırı bölümünden **Tam erişim**'i seçin.
3. Dosya Masası › Ayarlar: arşiv klasörü olarak OneDrive içinde bir klasör seçin (varsayılan `OneDrive\Dosya Masası`) ve "UYAP'tan indirmeyi bu bilgisayar yapsın"ı işaretleyin.
4. "UYAP'tan güncelle"ye basın. İlk eşitleme tüm açık dosyaları taradığı için uzun sürebilir.

**Yargı PRO klasörü:** Ayarlar'da "Yargı PRO'nun dosyaları indirdiği klasör" seçilirse evraklar Yargı PRO'nun dava klasörlerinden (`uyap-project.json`) doğrudan okunur. UDF'lerin metin kopyası ve TIFF'lerin PDF kopyası da alınır; böylece UDF'ler önizlenir ve birleşik baskıya girer.

**Deneme için:** Ayarlar › "Yargı PRO'da indirilmiş dosyaları içe aktar" UYAP'a bağlanmadan, Yargı PRO'nun bilgisayarda zaten tuttuğu evrakları arşive kopyalar. "Yalnız okuma" modunda da çalışır.

**Diğer bilgisayarda:** Ayarlar'dan aynı OneDrive klasörünü seçin, indirme kutusunu boş bırakın. "Yenile" arşivi yeniden okur.

## Bilinen sınırlar (ilk sürüm)

- **Yargı PRO çıktı alanları gerçek kurulumda doğrulanmadı.** Komut adları Yargı PRO belgelerinden alındı. Döndürdüğü JSON alan adları ise tahminî listelerle okunuyor (`src-tauri/src/yargipro.rs`). İlk gerçek kullanımda Ayarlar › Gelişmiş › "Komut şemasını kopyala" çıktısıyla kontrol edilmeli.
- **UDF'ler metin olarak gösterilir.** Yargı PRO klasörü seçiliyse UDF'nin Yargı PRO'nun çıkardığı metin kopyası gösterilir ve basılır; biçim (yazı tipi, tablo düzeni) korunmaz. Metin kopyası olmayan UDF "Varsayılan programda aç" ile UYAP Doküman Editörü'nde açılır.
- iPhone sürümü yok (karar: önce yalnızca Windows).
- Müvekkil bilgisi çıkarma örnek vekaletnamelerle denendi; gerçek noter vekaletnamelerinin farklı yazım biçimlerinde bazı alanlar boş kalabilir. El yazısı okunmaz.

## Geliştirme

```bash
npm install
npm run dev          # tarayıcıda örnek verilerle arayüz
npx tauri dev        # Windows'ta uygulama olarak
cargo test --manifest-path src-tauri/Cargo.toml
```

Yapı: React + TypeScript arayüz (`src/`), Tauri 2 / Rust arka uç (`src-tauri/`). Arşiv düzeni `src-tauri/src/archive.rs` başında anlatılıyor.
