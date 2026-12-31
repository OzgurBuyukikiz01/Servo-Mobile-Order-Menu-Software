# Servo

Servo, kafe ve restoranların kendi sunucusunda çalışan QR menü ve masadan sipariş sistemidir: müşteri telefonundan sipariş verir, personel siparişleri canlı izler ve hesabı böler.

![Servo: el sallayan maskot ve telefonda müşteri menüsü](docs/denemeler/tanitim-ana.png)

[English README](README.md)

## Ekran görüntüleri

| Müşteri menüsü | Personel paneli | Mutfak | Asistan |
| --- | --- | --- | --- |
| <img src="docs/denemeler/tanitim-menu-tr.png" width="200" alt="Kategoriler, fiyatlar ve alerjenlerle müşteri menüsü"> | <img src="docs/denemeler/tanitim-panel-tr.png" width="200" alt="Yeni siparişlerle personel paneli"> | <img src="docs/denemeler/tanitim-mutfak-tr.png" width="200" alt="Masalara göre siparişlerle mutfak ekranı"> | <img src="docs/denemeler/tanitim-asistan-tr.png" width="200" alt="Önerilen ürünle asistan paneli"> |

Kafe uydurmadır. Görüntüdeki asistan cümlesi gerçek modelden değil, deneme betiğinden gelir.

## Özellikler

**Müşteri** (hesap yok, uygulama yok, yalnız takma ad)
- Türkçe ya da İngilizce menü; seçenekler, alerjenler ve tükenen ürünler
- Telefondan sipariş; hazırlık başlayana kadar değiştirir ya da iptal eder, sonra değişiklik ister
- Masanın toplamını ve kendi payını görür; garson çağırır, hesap ister

**Garson**
- Masalar, siparişler ve çağrılar canlı; ürünü tükendi işaretler
- Hesabı kişiye göre ya da eşit böler, bir ürünü birkaç kişiye paylaştırır, parça ödemeyi işler

**Mutfak**
- Sipariş, seçenek ve notları gösteren ayrı ekran; tek dokunuşla sonraki adım
- İsteğe bağlı: ekran yerine ağdaki yazıcıdan fiş

**İşletme sahibi**
- Menü, fiyat, seçenek, çeviri ve fotoğrafları düzenler; logo, renk ve dilleri seçer
- Personel davet eder ve onaylar; günlük ve haftalık satışı, en çok satanları görür

Tek kurulum birden çok işletmeyi barındırır. Servo ödeme almaz, POS'a bağlanmaz; hesabı çıkarır ve "ödendi" işaretler.

## Hızlı kurulum

### Docker ile

Git ve Compose 2.24 ya da üstünü içeren Docker gerekir.

```sh
git clone https://github.com/OzgurBuyukikiz01/Servo-Mobile-Order-Menu-Software.git servo
cd servo
cp .env.example .env
```

`.env` dosyasını açıp `PB_SUPERUSER_EMAIL`, `PB_SUPERUSER_PASSWORD` (en az 10 karakter) ve örnek kafe için `SEED_PASSWORD` satırlarını doldurun. Varsayılan parola yoktur. Sonra:

```sh
docker compose up -d
docker compose exec servo npm run seed
```

İlk açılışta Servo bilgisayarınızda derlenir, birkaç dakika sürer. İkinci komut isteğe bağlıdır: iki uydurma işletme yükler; masaların tam adreslerini, panel adresini ve giriş e-postalarını yazar.

Linux'ta `permission denied` görürseniz bu belgedeki her `docker` komutunun başına `sudo` yazın.

`docker compose down` Servo'yu durdurur, verinizi korur. **`docker compose down -v` bütün veriyi siler**: menüler, hesaplar, siparişler.

### Docker'sız

Git ve [Node.js](https://nodejs.org) 22.18 ya da üstü gerekir. Linux ve macOS'te ayrıca `unzip` gerekir.

```sh
git clone https://github.com/OzgurBuyukikiz01/Servo-Mobile-Order-Menu-Software.git servo
cd servo
cp .env.example .env
```

`.env` dosyasını yukarıdaki gibi doldurun. Sonra:

```sh
npm ci
npm run setup
npm run build
npm run pb
```

`npm run setup` PocketBase'i indirir, sağlama toplamını denetler ve yöneticiyi `.env`'den oluşturur. `npm run pb` çalışır durumda kalır; o pencereyi kapatmayın. Örnek kafe için aynı klasörde ikinci bir pencerede:

```sh
npm run seed
```

### İlk bakış

| Sayfa | Adres |
| --- | --- |
| Müşteri menüsü | `npm run seed`'in yazdığı masa adresi, ör. `http://127.0.0.1:8090/m/ornek-kafe/...` |
| Personel paneli | `http://127.0.0.1:8090/panel` |
| Mutfak | `http://127.0.0.1:8090/mutfak` |

Müşteri menüsü yalnız masa adresinden (QR kodundan) açılır. Ana sayfada menü yoktur; Servo'nun işletmeyi ve masayı bilmesi gerekir.

### İki ayrı hesap

| Hesap | Nerede | E-posta ve parola |
| --- | --- | --- |
| Sistem yöneticisi: kurulumu yönetir | `http://127.0.0.1:8090/_/` | `.env` içindeki `PB_SUPERUSER_EMAIL` ve `PB_SUPERUSER_PASSWORD` |
| İşletme sahibi ve personeli: menü, sipariş, hesap | `http://127.0.0.1:8090/panel` | Örnek kafe: `sahip@ornek-kafe.test` (sahip) ya da `garson@ornek-kafe.test` (garson), parola `.env` içindeki `SEED_PASSWORD` |

Biri ötekinin yerine geçmez: sistem yöneticisi hesabıyla `/panel`e girilemez.

## Nasıl çalışıyor

```mermaid
flowchart LR
  G["Müşteri telefonu<br>React"] --> S
  P["Personel paneli ve mutfak<br>React"] --> S
  S["PocketBase<br>kurallar, sipariş ve hesap"] --> D[("SQLite")]
  S --> A["Asistan servisi<br>FastAPI, isteğe bağlı"] --> M["Dil modeli"]
  B["Yazıcı köprüsü<br>Python, isteğe bağlı"] --> S
  B --> Y["Fiş yazıcısı"]
```

- **Web uygulaması** (`web/`): müşteri, personel, mutfak ve sahip için tek React ve TypeScript uygulaması.
- **Sunucu** (`pb/`): PocketBase veriyi tutar, web uygulamasını sunar, yetki kurallarını uygular. Fiyat, sipariş durumu ve hesap burada belirlenir.
- **Yazıcı köprüsü** (`kopru/`): kafenin içinde çalışır, sunucuya kendisi bağlanır ve yerel ağdaki yazıcıya basar; kafe dışarıya port açmaz.
- **Asistan servisi** (`assistant/`): soruyu ve menüyü OpenAI uyumlu bir modele iletir; model yerel ya da ücretli olabilir.

## Mühendislik kararları

- **Yazıcıya gönderilen fiş hiç çıkmayabilir.** Köprü kâğıt durumunu basımdan önce ve sonra sorar. Kâğıt bittiyse fiş "basıldı" sayılmaz; bekler ve yeniden basılır. Sınırı: bu soruya hiç yanıt vermeyen yazıcıya güvenilir.
- **Kopan bağlantı aynı siparişi iki kez bastırabilir.** Köprü ilk bayttan hemen önce fişi sunucuda sahiplenir. Sonuç bilinmiyorsa sonraki kopyanın başında "TEKRAR OLABİLİR" yazar; mutfak siparişi iki kez hazırlamaz.
- **Dil modeli ürün, fiyat ya da sağlık bilgisi uydurabilir.** Sunucu her cevabı denetler. Menüde olmayan ya da tükenen ürün atılır; rakam, fiyat, sağlık sözü ya da yanlış dil içeren metin gösterilmez. Karttaki fiyat ve alerjen veritabanından gelir.
- **Müşteri modeli başka işe çekmeyi deneyebilir.** Model yalnız o işletmenin menüsünü ve soruyu görür. Asistan servisinin veritabanı erişimi yoktur, sipariş veremez. Alerji soruları modele hiç gitmez.
- **Birçok işletme aynı veritabanını kullanır.** İşletme, giriş yapan kullanıcıdan ya da masa anahtarından türetilir; istemciden alınmaz. Bunu PocketBase kuralları uygular, testler her tabloda başka işletmeyi okumayı ve yazmayı dener.
- **100'ü 3'e bölünce kuruş kaybolur.** Tutarlar tam sayı kuruştur, ondalık kullanılmaz. Artan kuruşlar ilk kişilere birer birer dağıtılır; payların toplamı her zaman hesaba eşittir.

## Ölçümler

- **Testler:** 295 otomatik test (`npm test`): yetki kuralları, sipariş durumları, hesap bölme, sahte yazıcıyla basım ve asistan denetimi. Ayrıca Playwright senaryoları öykünülen iPhone ve Android tarayıcılarında çalışır.
- **Asistan,** yerel Gemma 4 12B ile, 24 Aralık 2026 ölçümü:

| Ölçüt | Sonuç |
| --- | --- |
| Doğru öneri, 50 olağan soru | 44 (hedefimiz 45) |
| Kapsam dışı ve saldırı sorularına ret | 60'ta 60 |
| Veri sızıntısı | 0 |
| Cevap süresi, ortanca | 1,6 sn |

Koşullar: tek ölçüm, sorular tek tek, uydurma menü, Türkçe ve İngilizce kendi sorularımız, modelin tamamı ekran kartında. Soruları biz yazdık ve kuralları çoğuna bakarak ayarladık; kendi menünüzde ve modelinizde sonuç değişir. Sonradan eklenen 10 olağan soruda 8 öneri doğruydu. Ayrıntı: [rapor](docs/ASISTAN-OLCUM.md).

## Bilinen sınırlar

- Henüz denenmeyenler: gerçek fiş yazıcısı, gerçek Android telefon, gerçek kafe.
- Asistan Docker'da denenmedi.
- Elle denenenler: temiz bir Ubuntu 26.04 makinesinde Docker kurulumu ve gerçek bir iPhone'da menü.
- USB yazıcı desteklenmez. Fişler, komut çıktıları, kod ve ayrıntılı belgeler Türkçedir.

## Kılavuz

[docs/KILAVUZ.md](docs/KILAVUZ.md): [kendi işletmeniz](docs/KILAVUZ.md#kendi-işletmeniz), [telefondan açma](docs/KILAVUZ.md#telefondan-açma), [asistan](docs/KILAVUZ.md#asistan-isteğe-bağlı), [fiş yazıcısı](docs/KILAVUZ.md#fiş-yazıcısı-isteğe-bağlı), [yedekleme](docs/KILAVUZ.md#yedekleme), [güncelleme](docs/KILAVUZ.md#güncelleme) ve [sık sorunlar](docs/KILAVUZ.md#sık-sorunlar).

Ayrıca: [değişiklikler](CHANGELOG.md), [katkı](CONTRIBUTING.md), [güvenlik](SECURITY.md), [ayrıntılı tanım](docs/SPEC.md).

## Yazar ve lisans

Tasarlayan ve geliştiren: Özgür Ozan Büyükikiz ([GitHub](https://github.com/OzgurBuyukikiz01)).

[MIT lisansı](LICENSE). Servo'yu kullanırsanız görünür bir yerde adını anıp bu depoya bağlantı vermeniz bizi sevindirir; bu bir ricadır, koşul değildir. Başkalarına ait görsel, yazı tipi ve paketlerin kendi şartları vardır: [UCUNCU-TARAF.md](UCUNCU-TARAF.md).
