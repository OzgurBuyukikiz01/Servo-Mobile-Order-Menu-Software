# SPEC: Servo (QR menü ve masadan sipariş platformu)

Durum: 17 Aralık 2026 kararlarıyla günceldir. Bu belge ne yapılacağını tanımlar.

## 1. Amaç

Servo MIT lisanslı açık kaynak bir yazılımdır (telif sahibi: Özgür Ozan Büyükikiz). Satılmaz; isteyen kendi sunucusuna kurup kullanır. Tek kurulum birden çok işletmeyi birbirinden ayrı barındırır.

Küçük ve orta ölçekli restoran ve kafeler aynı yazılımı kendi menüsü, masaları ve personeliyle kullanır. Müşteri masadaki QR kodu okutur, menüyü görür, sipariş verir, hesabını önceden görür. Personel siparişleri canlı izler ve hesabı böler. Menüye gömülü asistan öneri verir; seçili ürünler masada artırılmış gerçeklikle (AR) görülür.

**Hedef olmayanlar:** ödeme almak, POS bağlantısı, stok, muhasebe, fatura, paket servis, işletmeye özel tasarım (logo, renk ve menü değişir; şablon değişmez).

**Başarısızlık sayılır:** bir işletmenin verisinin başka işletmeye görünmesi; asistanın menü dışı işe çekilebilmesi ya da yanlış fiyat veya alerjen göstermesi; para hesabında kuruş kaybı.

## 2. Roller

| Rol | Giriş | Yetki |
| --- | --- | --- |
| Müşteri | Hesap yok; masa QR adresi | Menüyü görür; takma adla katılır (kapalı masayı açar), sipariş verir ve değiştirir; kendi masasının hesabını görür; asistana sorar; garson çağırır, hesap ister |
| Garson | Kendi hesabı | Masa oturumu açar ve kapatır; siparişleri görür, durum ilerletir; hesap böler, ödeme işaretler; ürünü tükendi işaretler |
| Sahip | Kendi hesabı | Garsonun yaptıkları + menü ve fiyat düzenleme, personel davet ve onay, pasife alma, satış özeti, işletme ayarları |
| Yönetici | Platform hesabı | İşletme açar, menüyü ilk kez içe aktarır, QR üretir, asistan talimatını ve ayarlarını yönetir |

Yönetici, PocketBase superuser hesabıdır. Superuser bilgileri yalnızca `.env` içinde durur; ön yüz koduna ve depoya girmez. Uygulamada yönetici sayfası yoktur ve superuser parolası uygulamanın hiçbir ekranına girilmez: yönetici PocketBase'in kendi panelini ve komutları kullanır (`docs/YONETICI.md`). İşletme açma, sahip atama, pasife alma, unutulan parolayı yenileme, AR anahtarı, fiş yazıcısı ve asistan özelliği komutla yapılır. `ar_acik` aşama 6'ya kadar hiçbir ekranı etkilemez.

İşletmenin ilk sahibini yönetici oluşturur.

**Bilinen sınırlama:** bir kullanıcı hesabı yalnızca bir işletmeye bağlı olabilir.

Sahip logo, renk, dil ve işletme adını değiştirir. `ar_acik`, `aktif` ve `kisa_ad` yalnızca yöneticidedir.

**Kapalı işletme (`aktif` kapalı):** personel ve müşteri hiçbir veriyi okuyamaz ve yazamaz; yönetici erişir, veri silinmez. QR adresini açan müşteri hata değil "bu işletme şu an hizmet vermiyor" sayfasını görür. Bunun için QR anahtarı sahibine yalnızca hizmette olup olmadığı bildirilir (`/api/servo/masa`). Yeni işletme `aktif` açılmadan hizmet vermez. Personel kapalıyken de giriş yapıp kendi kullanıcı hesabını görebilir; yüklenmiş dosyaların adresleri açık kalır.

**Personel katılımı:** sahip bir davet bağlantısı üretir. Bağlantıyı açan kişi hesap açar; istek sahibe düşer; sahip onaylayana kadar panele giremez. İşten ayrılan pasife alınır.

## 3. Akışlar

### 3.1 Müşteri
1. QR adresi işletmeyi ve masayı tanımlar (`/m/<işletme>/<masa anahtarı>`).
2. Takma ad yazıp katılır; masa kapalıysa ilk katılan misafir açar (3.2). Katılmadan menü salt okunurdur.
3. Siparişleri o ada yazılır.
4. Ürünü seçer, varsa seçeneklerini (boy, süt) ve notunu (soğansız) girer, sepete ekler, gönderir.
5. Sipariş "yeni" durumundayken serbestçe değiştirir ya da iptal eder.
6. Masanın toplamını ve kendi payını her an görür. Aynı masadaki misafirler birbirinin kalemlerini görür ama yalnızca kendi siparişini değiştirir. Oturum kapanınca misafir anahtarı geçersiz olur.
7. "Garson çağır" ve "hesap iste" düğmeleri personel paneline çağrı düşürür.

### 3.2 Masa oturumunun açılması
Personel onayı yoktur: onay beklemek müşteriyi sıkıyor ve kontrol sipariş kabulünde zaten yapılıyor (her sipariş `yeni` düşer, personel `hazırlanıyor`a almadan mutfağa gitmiş sayılmaz). Masaya bakma anı sipariş kabulüdür.

- Müşteri takma adını yazıp katılınca oturum hemen açılır. Oturum sayfa açılınca değil, ilk misafir katılınca açılır (bağlantı önizlemesi yapan uygulamalar masa açmaz). Personel elle de "Masayı aç" diyebilir.
- Masayı açan katılımda (personelin açtığı masada ilk telefonlu misafirde) Servo sevinir ve "Hoş geldiniz" der.
- Panelde yeni açılmış, henüz hiçbir siparişi kabul edilmemiş masa "Yeni açıldı" olarak belirgin gösterilir. Masa boşsa personel siparişi iptal edip masayı kapatır.
- Oturum masayla biter: kapanınca bütün misafir anahtarları geçersiz olur. Elden hesap isteyen müşteride masayı personel kapatır.
- **Unutulan masa:** iptal dışı siparişi olmayan masa 10 dakika hareketsiz kalınca kendiliğinden kapanır (personelin eklediği adsız kişiler bunu engellemez). Siparişi olan masa kendiliğinden kapanmaz; 30 dakika hareketsizse panelde "Uzun süredir hareketsiz" diye işaretlenir.
- **Yeniden açma beklemesi:** personelin kapattığı masayı aynı cihaz 5 dakika yeniden açamaz; menüyü görür, sipariş veremez, ekran kalan süreyi söyler. Başka cihaz hemen açabilir; personel elle açarsa aynı cihaz da katılır. Cihaz, tarayıcıda saklanan rastgele bir anahtarla tanınır; sunucuda yalnızca özeti ve kapanış zamanı, 5 dakika boyunca tutulur.

### 3.3 Personel
1. Masa listesi: her masada durum, oturma saati, geçen süre, kişi sayısı, açık sipariş sayısı, toplam tutar.
2. Yeni sipariş ve çağrılar panele canlı düşer.
3. Hesap istenince masa sekmesinde bölme yöntemi seçilir, ödeyenler işaretlenir, oturum kapatılır. Kalkış saati kapanışta yazılır.

### 3.4 Mutfak ekranı
Ayrı sayfa; garson ya da sahip hesabıyla açılır. "Teslim"i de garson ya da sahip işaretler. "Yeni" ve "hazırlanıyor" siparişleri sırayla, seçenek ve notlarıyla gösterir. Tek dokunuşla "hazırlanıyor" ve "hazır" yapılır.

### 3.5 İşletme kurulumu
1. İşletme menüyü tablo olarak verir (kategori, ad, açıklama, fiyat, alerjen, fotoğraf, seçenekler).
2. Yönetici içe aktarır; logo, renk ve dilleri ayarlar.
3. Sistem her masa için QR kod üretir (kodla; dış servis yok); yazdırılabilir sayfa verir.
4. Sonraki menü ve fiyat değişikliklerini sahip panelden yapar.

**Tek şablon:** bütün işletmeler aynı ön yüzü kullanır; ad, logo, renk, diller, masalar, kategoriler, ürünler ve seçenekler yalnızca veridir. Yeni işletme ya da farklı büyüklükte bir menü kod değişikliği istemez. Koda işletmeye özel ad, renk ya da ürün yazılmaz.

**İçe aktarım dosyası** (örnek: `docs/ornek-menu/menu.csv`; komut: `npm run import`):
- Noktalı virgülle ayrılmış UTF-8 CSV; satır başına bir ürün. Sütunlar: `kategori`, `ad`, `fiyat` (zorunlu); `aciklama`, `alerjenler`, `fotograf`, `secenekler`.
- Dil sütunları kalıpla okunur: `kategori_en`, `ad_en`, `aciklama_en`, `secenekler_en` (ya da `_ru` …). Yeni dil kod değişikliği istemez.
- Fiyat: `150`, `149,90`, `1.250,00`. Ondalık ayracı virgül, binlik ayracı nokta.
- `alerjenler`: virgülle ayrılmış adlar (6. bölümdeki liste).
- `fotograf`: dosyanın yanındaki (ya da `--fotograflar` ile verilen klasördeki) dosya adı.
- `secenekler`: `Süt: Bitkisel süt=60 / Yulaf sütü=40 | Boy: Büyük=20`. Gruplar `|`, şıklar `/` ile ayrılır (adlarda bu iki işaret kullanılamaz). Dil sütunu aynı düzende, fiyatsızdır: `secenekler_en`: `Milk: Plant-based milk / Oat milk | Size: Large`. Dosyadan seçenek grubunun zorunlu ya da çok seçimli olduğu belirtilemez.
- **Bilinen sınır:** dosyadan yüklenen seçenek grupları isteğe bağlı ve tek seçimlidir; zorunlu ve çok seçimli gruplar aşama 4'te sahibin panelinden ayarlanır.
- Sıralama dosyadaki satır sırasıdır.
- Betik varsayılan olarak yalnızca rapor verir (kategori, ürün, seçenek sayıları ve hatalı satırlar); yazmak için `--yaz` gerekir. Hatalı satır varsa hiçbir şey yazılmaz. Yalnızca menüsü boş işletmeye yükler.

**QR sayfası:** masa anahtarları yalnızca yöneticide okunabildiği için sayfayı komut satırı betiği üretir (`npm run qr -- <kısa ad> <sitenin adresi>`); çıktı depoya girmeyen `cikti/` klasörüne yazılır. Panelden üretim yoktur.

### 3.6 Fiş yazıcısı (isteğe bağlı ek)
Mutfakta ekran şart değildir: garson siparişi kabul edince mutfaktaki fiş yazıcısından fiş çıkar, aşçı siparişi fişten yapar. Mutfak ekranı isteğe bağlı kalır. Sunucu kiralık sunucuda, yazıcı kafenin ağında olduğu için arada kafede çalışan bir köprü programı vardır (`kopru/`, Python; kurulum `docs/YAZICI.md`).

- Özellik işletme bazındadır, varsayılan kapalıdır; yalnızca yönetici komutla açar (`npm run yazici -- <kısa ad> ac`).
- **Yazıcı anahtarı:** sahip Ayarlar'dan üretir, bir kez gösterilir, sunucuda yalnızca özeti saklanır; iptal edilir ya da yenilenir (eskisi geçersiz olur).
- **Fiş ne zaman oluşur:** personel "yeni" siparişi "hazırlanıyor"a alınca sipariş fişi; kabul edilmiş siparişte onaylanan değişiklik isteğinde değişiklik fişi (değişen satırlar, eski ve yeni adet); kabul edilmiş sipariş iptal edilince (personel ya da onaylanan istek) iptal fişi. "Yeni" durumundaki değişiklik ve iptal fiş üretmez.
- **Kuyruk:** fiş içeriğinin o anki kopyası (masa adı, takma ad, saat, kalemler, seçenekler, notlar; fiyat yok), durum (bekliyor, basıldı, hata, süresi doldu), deneme sayısı.
- **Eski fiş (30 dakika onaylandı, 22 Aralık 2026): 30 dakikadan eski bekleyen iş kendiliğinden basılmaz, "süresi doldu" olur ve panelde ayrı görünür; personel isterse "yeniden bas" ile bastırır. Uzun kesintiden ve özelliğin kapatılıp açılmasından sonra da aynıdır.
- **Aynı anahtarla iki köprü:** iş alan köprü onları 60 saniyeliğine sahiplenir; süre içinde başka köprüye iş verilmez, süre dolunca serbest kalır. Aynı anda çalışan iki köprü hiçbir fişi iki kez basmaz.
- **Köprü** yalnızca anahtarıyla, yalnızca kendi işletmesinin bekleyen işlerini alır ve "basıldı" ya da "hata" işaretler; başka hiçbir kayda erişemez. İşaret tekrarlanabilir; basılmış iş geri dönmez. Yeni işte veri taşımayan canlı haber gider; köprü ayrıca aralıkla sorar.
- **Çift fiş:** köprü ilk baytı yollamadan hemen önce işi sunucuda sahiplenir; sunucuya sahiplenemezse basmaz. Daha önce herhangi bir köprünün sahiplendiği ve basıldığı kaydedilmemiş işin sonraki her baskısının başlığında "TEKRAR OLABİLİR" yazar ("yeniden bas" da bu izi taşır). Yazıcıya ulaşılamadığında ya da kâğıt yokken sahiplenme olmaz, fiş temiz basılır. Basıldığı kayıtlı siparişin yeniden basımında "TEKRAR" yazar.
- **Sunucu ve köprü birlikte güncellenir:** sunucu kuyruk yanıtında sürümünü bildirir; eski sunucuya bağlanan yeni köprü bir şey basmaz ve "Sunucu eski, güncelleyin" der.
- **Basım:** resim olarak (Türkçe harfler yazıcıdan bağımsız), ağ üzerinden ham ESC/POS, 58 ya da 80 mm. Fişler sırayla basılır; biri basılamazsa sonrakine geçilmez. Yazıcı kapalı, kâğıt yok ya da internet kopukken iş kuyrukta kalır ve artan aralıkla yeniden denenir. Köprü kâğıt durumunu basımdan önce ve sonra sorar, yanıtı 5 saniye bekler. Soruyu hiç yanıtlamayan yazıcıya yine basılır (5 saniyeden yavaş yanıt veren ondan ayırt edilemez); basımdan önce yanıt verip sonra susan yazıcıda fiş ilk seferinde "basıldı" sayılmaz ve yeniden basılır; "TEKRAR OLABİLİR" kopyasında da susarsa iş "doğrulanamadı" olur: kuyruğu tutmaz, kendiliğinden yeniden basılmaz, panelde uyarı olarak "Basıldığı doğrulanamadı" diye görünür ve "Yeniden bas" ile kuyruğa döner (masa kapanınca listeden düşer).
- **Fiş:** en üstte masa adı çok büyük, altında takma ad ve saat; "adet × ürün" büyük, seçenek ve not alt satırda; değişiklik, iptal ve tekrar ters renkli şeritle. Kesiciden önce boş pay bırakılır; kesme ayarla kapatılabilir. Yazı tipi köprüyle gelen Onest TTF'dir; köprü açılışta yazı tipini ve Türkçe harfleri denetler, açamazsa fiş basmadan durur.
- **Bağlantı:** köprü sunucuya HTTPS ile bağlanır ve sertifikayı doğrular; bunu kapatan bir ayar yoktur. Düz http yalnız yerel denemede kabul edilir.
- **Panel:** 2 dakikadır basılamayan fiş Salon'da uyarı olur; kabul edilmiş siparişte "Fişi yeniden bas"; Ayarlar'da köprünün son görülme zamanı.

**Yalnız fişle çalışma (onaylandı, 22 Aralık 2026):** yazıcısı açık işletmenin sahibi Ayarlar'dan açar. Açıkken panelde kabul edilmiş sipariş için tek "Teslim et" düğmesi görünür ve sunucu "hazır" adımını kendisi geçer; bekleyen değişiklik isteği yine önce cevaplanır. Kapalıyken davranış değişmez.

**Yazıcıda sormadan verilenler (onaylandı, 19 Aralık 2026):**

- Uyarı süresi 2 dakika.
- "Yeniden bas" siparişin güncel hâlini basar; basılmamış eski sipariş fişinin yerine geçer. O sipariş için daha önce fiş çıktıysa "TEKRAR" yazar ve bekleyen değişiklik fişi kuyrukta kalır; hiç fiş çıkmadıysa değişiklik fişi de silinir. Garson da sahip de basabilir.
- Değişiklik fişi yalnız değişen satırları gösterir ("3 yerine 1"); kaldırılan satır "Çıkarıldı".
- "Basıldı" işareti sunucuya ulaşmazsa aynı köprü yeniden basmaz, yalnız işareti yeniden gönderir.
- Fişteki saat siparişin verildiği saattir (köprü bilgisayarının saat dilimiyle).
- Fiş dili Türkçedir.
- Onaylanan istek hiçbir şeyi değiştirmiyorsa fiş çıkmaz.
- Köprü ayarı INI dosyasıdır; kâğıt genişliği yazılmazsa 80 mm. Köprü bir sorguda en çok 50 iş alır.
- Özellik kapalıyken anahtar üretilemez. Salon'daki uyarı canlı değil, yenilemeyle (en geç 30 saniye) görünür.

**Eski fiş, iki köprü ve bağlantıda sormadan verilenler (onaylandı, 22 Aralık 2026):**

- "Süresi dolan" listesi yalnız masası hâlâ açık olan siparişleri gösterir (iptal fişi dahil); her satırın "yeniden bas"ı aynı fişi içeriği değişmeden kuyruğa koyar. Sipariş kartındaki "yeniden bas" o siparişin süresi dolan fişlerini kaldırır.
- 30 dakika fişin kuyruğa girdiği andan sayılır.
- Sahiplenme iş bazında değil kuyruk bazındadır (fiş sırası bozulmasın). Başaramayan ya da işi biten köprü hemen bırakır.
- Köprü yeniden başlatılınca eski sahiplenme sürüyorsa en çok 60 saniye bekler.
- Yerel deneme: localhost, 127.x ve özel ağ adresleri (192.168.x, 10.x, 172.16-31.x).

**22 Aralık'ta sormadan verilenler (onaylandı, 22 Aralık 2026):**

- Kâğıt sorusunun yanıtı 5 saniye beklenir. Hiç yanıt vermeyen yazıcıda her fiş yaklaşık 10 saniye sürer (önceden 3).
- Basımdan önce yanıt verip sonra susan yazıcıda aynı fiş en çok iki kez çıkar.
- "Sahiplenme" ilk bayttan hemen önceki istektir; işi yalnız listede görmek sayılmaz, böylece yazıcı kapalıyken ya da kâğıtsızken fiş temiz basılır.
- Saklanan sepet aynı oturumda sayfa yeniden açılınca da doğrulanır.

### 3.7 Sepet, parola, dosya

- **Sepet hareket sayılır:** sepete ekleme ve sepeti değiştirme boş masanın 10 dakikalık süresini yeniler. Telefon sunucuya en fazla dakikada bir haber verir.
- **Sepet telefonda saklanır** (işletme ve masa bazında), son sepet hareketinden 12 saat sonra geçersizdir. Geri yüklenirken (sayfa yeniden açılınca dahil) güncel menüyle doğrulanır: tükenen ya da menüden kalkan ürünler çıkarılır, hangileri olduğu müşteriye tek mesajla söylenir; fiyatlar güncel menüden gösterilir, siparişin fiyatını yine sunucu hesaplar. Boş masa kendiliğinden kapanınca sepet silinmez; aynı telefon aynı masaya yeniden katılınca geri gelir. Masayı personel kapattıysa saklanan sepet silinir. Başka masada ya da işletmede eski sepet görünmez.
- **Parola:** sahip ve garson panelde kendi parolasını değiştirir; eski parola sorulur, eski oturumlar düşer. Yönetici unutulan parolayı komutla yeniler (`npm run parola -- <kısa ad> <e-posta>`; yalnız o işletmenin personeli; açık oturumlar düşer). Komutla verilen parola ilk girişte değiştirilmeden panel açılmaz ve sunucu o hesabın başka isteklerini reddeder. Yeni parola eskisinden farklı olmalıdır.
- **Fotoğraf ve logo:** iPhone'da Safari'nin HEIC'i JPEG'e çevirmesi için dosya seçici yalnız JPEG, PNG, WebP ister. Sunucu HEIC'i reddeder; ekranda "JPEG, PNG ya da WebP yükleyin" yazar.

**3.7'de sormadan verilenler (onaylandı, 22 Aralık 2026):**

- Saklanan sepet, kaydedildiği oturum açıldıktan sonra personel o masayı bir kez bile kapattıysa silinir.
- Sayfa açıkken tükenen ürün sepette "Tükendi" görünür ve gönderim kapanır; çıkarma bir sonraki geri yüklemede yapılır.
- Komutla daha önce açılmış sahip hesapları değişime zorlanmaz.
- "Yeni parola eskisinden farklı" kuralı her parola değişiminde geçerlidir.
- Zorunlu değişim sürerken yalnız giriş, kendi parolasını yazma ve personel listesini okuma açıktır.
- Parola formu iki rol için de Salon'un altında, açılır bölümdedir.
- Seçeneği ya da seçenek grubu kaldırılan sepet satırı bütünüyle çıkarılır.
- Sepet haberi telefonda ve sunucuda ayrı ayrı dakikada birdir; boş masanın süresi son sepet hareketinden en çok 2 dakika geriden sayılabilir. Sepet yine saklanır.
- Dosya seçicinin `accept` listesi değişmedi: zaten JPEG ilk sırada, HEIC ve `image/*` yok.

## 4. Sipariş kuralları

Durumlar: `yeni` → `hazırlanıyor` → `hazır` → `teslim` ; her aşamadan `iptal`.

| Durum | Müşteri | Personel |
| --- | --- | --- |
| yeni | Serbestçe değiştirir, iptal eder | "hazırlanıyor"a alır, iptal eder |
| hazırlanıyor | Değişiklik isteği gönderir | İsteği onaylar ya da reddeder; "hazır"a alır |
| hazır, teslim | Değiştiremez | Yalnızca sahip iptal eder |

- Bir siparişte aynı anda tek bir bekleyen değişiklik isteği olur. "Hazırlanıyor" durumunda müşterinin iptali de değişiklik isteği olarak gider.
- Geçersiz geçiş (örn. `teslim` → `yeni`) sunucuda reddedilir.
- Tükendi işaretli ürün sepete eklenemez.
- Müşteriyi durduran sınır yoktur; yalnızca normal kullanımda görünmeyen bot tavanı vardır: oturum başına dakikada 60 sipariş (iptaller dahil), masa başına 10 dakikada 30 açılış (personelin açtıkları sayılmaz). Aşılırsa istek reddedilir.
- IP adresi toplanmaz ve hiçbir kuralda kullanılmaz; PocketBase istek günlüğünün IP kaydı kapalıdır (bu ayardan önce yazılmış günlükler saklama süresi dolana kadar IP içerir) ve yerleşik hız sınırlayıcı kullanılmaz. PocketBase, personel ve yönetici girişlerinde cihazı tanımak için `_authOrigins` koleksiyonunda bir parmak izi özeti tutar; müşteriler giriş yapmaz. Sunucunun önüne konacak ters vekilin kendi günlükleri IP tutabilir.

**Aşama 2'de verilen kararlar (onaylandı):**

- Sırayla ilerlenir; durum atlanmaz, geri dönülmez, `iptal`den çıkılmaz. Garson ve sahip `yeni` ve `hazırlanıyor` siparişi iptal eder.
- Müşteri gönderdiği siparişte yalnızca adedi ve notu değiştirir ya da satırı kaldırır; başka ürün ya da seçenek için yeni sipariş verir. Kalemin fiyatı ilk gönderimdeki fiyat kalır. Bütün satırlar kaldırılırsa sipariş iptal olur. Tükenen ürünün adedi artırılamaz.
- Değişiklik isteği yeni adetleri ya da iptali taşır; personel onaylayınca uygulanır. İstek cevaplanmadan sipariş `hazır` yapılamaz.
- Sipariş tek işlemde `/api/servo/siparis` rotasıyla yazılır (bir kalem geçersizse hiçbiri yazılmaz); müşteri koleksiyonlara doğrudan yazamaz. Tek seçimli gruptan bir şık seçilir, zorunlu grup boş geçilmez.
- Sınırlar: siparişte en çok 30 satır, satırda 50 adet, notta 200 karakter; masada en çok 20 misafir; takma ad en çok 30 karakter ve masada tekrar etmez.
- Müşteri telefonunda masaya katılınca "+" düğmeleri ve alta sabit çubuk görünür. Çubuk tek satırdır: zil, "Siparişler", "Sepet". Zil "Garson çağır" ve "Hesap iste" penceresini açar, bekleyen çağrıyı dolu renkle ve adıyla gösterir; kapalı masada takma ad ve "Katıl" (bekleme süresindeyse kalan süre) vardır.
- Personel paneli `/panel` adresindedir. Masayı kapatma düğmesi aşama 2'de eklendi (hesap bölme ve ödeme işaretleme aşama 3'te).

**Aşama 2'nin ikinci yarısında verilen kararlar (onaylandı):**

- Müşteri telefonu ve personel ekranları canlı bağlantı dinler. Telefona yalnızca veri taşımayan bir "değişti" haberi gider (masa konusu; tükendi için işletme konusu), telefon veriyi kurallı rotadan yeniden sorar. Kaçan haber için 30 saniyelik yedek sorgu vardır. Görünmeyen sekme sormaz; görünür olunca bir kez sorar.
- Mutfak ekranı `/mutfak` adresindedir; bekleyen değişiklik isteğini gösterir ve cevaplayabilir, iptal düğmesi yoktur.
- Garson çağır ve hesap iste yalnızca açık masaya katılmış misafire açıktır. Oturum başına her türden tek bekleyen çağrı olur; personel "Tamam" ile kapatır; masa kapanınca bekleyen çağrılar düşer.
- Tükendi işareti `/api/servo/personel/urun/{id}/tukendi` rotasıyla yazılır (garsona menü düzenleme yetkisi açılmaz). Sepette tükenen ürün varken sipariş gönderilemez.

## 5. Hesap kuralları

- Tutarlar kuruş cinsinden tam sayıdır.
- Kalem tutarı = (birim fiyat + seçilen seçeneklerin fiyat farkları) × adet; hepsi sipariş anındaki değerlerle saklanır.
- İptal edilen sipariş hesaba girmez.
- **Herkes kendi yediğini:** misafirin kendi kalemleri toplanır.
- **Eşit böl:** toplam kişi sayısına bölünür; artan kuruşlar ilk misafirlere birer kuruş dağıtılır. Payların toplamı her zaman hesaba eşittir. Örnek: 10000 kuruş, 3 kişi → 3334, 3333, 3333.
- **Ortak kalem:** bir kalem seçilen misafirler arasında aynı kuruş kuralıyla bölünür.
- Ödeme alınınca personel payı (tamamını ya da bir kısmını) "ödedi" işaretler; kalan tutar güncellenir. Para sistemden geçmez.

**Masa onaysız açılırken verilenler (onay bekliyor):**

- 30 dakikalık "hareketsiz" süresi.
- Hareket sayılanlar: telefonlu misafirin katılması, sipariş, değişiklik ve iptal, çağrı, personelin sipariş durumu ve istek cevabı, ödeme işareti, adsız kişi silme. Adsız kişi eklemek sayılmaz.
- Unutulan masa her dakika ve müşteri ya da panel sorgusunda kapanır. Kendiliğinden kapanan masa yeniden açma beklemesi koymaz.
- Bekleme yalnızca o masaya katılmış cihazlara uygulanır ve yalnızca masayı açacak katılımı durdurur; süresi geçen kayıtlar dakikalık görevde silinir.
- Cihaz anahtarı göndermeyen katılım reddedilir.
- Cihaz özeti oturum açıkken misafir kaydında durur; kapanışta beklemeye taşınır ya da silinir. Bekleme kaydı en geç 6 dakikada silinir (temizlik dakikada bir).
- Personelin elle açtığı, siparişsiz kalan masa da 10 dakikada kapanır.
- "Yeni açıldı" etiketi masada `yeni` dışında bir sipariş olunca kalkar.

**Aşama 3'te verilen kararlar (onaylandı):**

- Hesaba iptal dışındaki bütün siparişler girer (`yeni` dahil); cevaplanmamış değişiklik isteği onaylanana kadar sayılmaz.
- "İlk misafirler" katılma sırasıdır (`misafirler.olusturma`). Kişi sayısını personel girer (1–50); girilmemişse masadaki kişi sayısıdır ve tek dokunuşla buna dönülür.
- Ortak kalem "Herkes kendi yediğini" yönteminin içindedir. **"Yarı yarıya" için ayrı yöntem ya da düğme yoktur:** iki kişilik ortak kalem bunu karşılar.
- Ödemeden sonra iptal edilen sipariş "Fazla ödenen" olarak görünür; iade sistem dışıdır.
- Ödenmemiş kalan varken masa kapatılabilir; onay penceresi kalanı yazar.
- Bölme yöntemi masada saklanır (`masa_oturumlari.yontem`). Müşteri telefonu seçili yöntemin payını, ödenenini ve kalanını "Siparişler" penceresinde canlı gösterir.
- İlk ödemeyle (kısmi de olsa) yöntem kilitlenir; değiştirmek için ödemeler "Geri al" ile sıfırlanır.
- **Parça parça ödeme:** "Ödedi" tutarı payın kalanıyla dolu gelir, değiştirilebilir. Kalandan fazlası girilemez; aynı paya birden çok ödeme işlenir; her biri masa açıkken ayrı ayrı geri alınır.
- **Telefonsuz kişiler:** personel "Herkes kendi yediğini" yönteminde adsız kişi ekler ("Kişi 3"); ürünleri adet adet ona atar ya da ortak yapar. Ödemesi olmayan adsız kişi silinir.
- Aynı ürün, fiyat, seçenek ve not hesapta tek satırdır ("2 × Latte"). Aynı kişilerin paylaştığı adetler birlikte bölünür.
- Eşit bölmede adsız paylar tek satırda toplanır ve sırayla ödenir.

**Aşama 3 düzeltmelerinde sormadan verilenler (onaylandı):**

- Kişi sayısı ya da atama ödemeden sonra da değiştirilebilir; o durumda borçlar katılma sırasıyla dağıtılır ve toplamları hiçbir zaman kalanı aşmaz.
- Eklenen adsız kişi masadaki kişi sayısına (ve 20 kişi sınırına) sayılır.

**Aşama 4'te verilen kararlar (onaylandı):**

- Davet bağlantısı (`/davet/<anahtar>`) 3 gün geçerli, tek kullanımlık ve yalnızca garson açar; kullanılınca silinir. Başvuran e-posta ve parola girer (e-posta doğrulaması yok); sahip başvuruyu e-postasıyla görür.
- Sahip yalnızca garsonu onaylar, reddeder (pasif olur), pasife alır ve geri açar. İkinci sahibi yönetici açar.
- Menü silme: ürün "menüden kaldırılır" (`aktif`), seçenek ve grup `kaldirildi` ile gizlenir (geçmiş siparişler ve hesap bunlara bağlı); kategori yalnızca boşsa silinir.
- Menü dilleri arasında Türkçe her zaman bulunur (asıl metin).
- Satış özeti: iptal edilmeyen siparişlerin tutarı (ödeme kaydı değil). Gün Türkiye saatiyle; "hafta" bugünle birlikte son 7 gün; en çok satan 10 ürün.
- Yeni kategori, ürün ve seçenek listenin sonuna eklenir; sırayı değiştirme ekranı yok.
- AR anahtarı yalnızca yöneticidedir; komutla değiştirilir.

**Aşama 4 düzeltmelerinde verilenler (onay bekliyor):**

- Yükleme tavanı: ürün fotoğrafı 8 MB, logo 2 MB; yalnızca JPEG, PNG, WebP (tür dosyanın içeriğinden anlaşılır). Dosya sunucunun ürettiği rastgele adla saklanır.
- Onay bekleyen başvuru reddedilince hesabı ve personel kaydı silinir; aynı e-posta yeniden başvurabilir. Çalışmış ve pasife alınmış personel silinmez (açık konu).
- Süresi dolan davet, sahibi yeni davet üretince ve her gece silinir.
- Renk hazır kutucuklardan ya da onaltılık değerle seçilir; tarayıcının renk seçicisi kullanılmaz.

## 6. Veri modeli

`isletmeler` dışındaki her tabloda `isletme` alanı vardır ve yetki ona göre verilir. Değerini sunucu üst kayıttan yazar; üst kayıtla uyuşmayan istemci değeri reddedilir ve sonradan değiştirilemez. Adlar öneridir; PocketBase koleksiyon adlarında ASCII kullan.

`ad` ve `aciklama` alanları Türkçe asıl metindir; `ceviriler` diğer dilleri tutar. `siparisler.durum` değerleri: `yeni`, `hazirlaniyor`, `hazir`, `teslim`, `iptal`.

| Tablo | Alanlar |
| --- | --- |
| isletmeler | ad, kisa_ad (adreste), logo, renk, diller, ar_acik, aktif, yazici_acik (yalnız yönetici), yalniz_fis (sahip) |
| personel | kullanici, isletme, rol (garson, sahip), durum (bekliyor, aktif, pasif) |
| personel_davetleri | isletme, anahtar, olusturan, son_gecerlilik |
| masalar | isletme, ad, qr_anahtari |
| kategoriler | isletme, ad, sira |
| urunler | kategori, ad, aciklama, fiyat_kurus, alerjenler, fotograf, model_glb, model_usdz, tukendi, aktif |
| secenek_gruplari | urun, ad, zorunlu, coklu_secim, kaldirildi |
| secenekler | grup, ad, fiyat_farki_kurus, kaldirildi |
| ceviriler | kayit_turu, kayit, dil, alan, metin |
| masa_oturumlari | masa, acilis, kapanis, acan_personel, durum (acik, kapali), kisi_sayisi (personel girer; boşsa masadaki kişi sayısı), yontem (kendi, esit; boşsa kendi), son_hareket |
| misafirler | oturum, takma_ad, misafir_anahtari, olusturma, adsiz (personelin eklediği, telefonsuz kişi), cihaz (özet; gizli) |
| siparisler | oturum, misafir, durum, olusturma, degisiklik_istegi |
| siparis_kalemleri | siparis, urun, adet, birim_fiyat_kurus, not, birim_paylari (her adedi bölüşen kişiler; boşsa ısmarlayan) |
| kalem_secenekleri | siparis_kalemi, secenek, fiyat_farki_kurus |
| cagrilar | masa, oturum, tur (garson, hesap), durum (bekliyor, onaylandi, reddedildi, dustu), olusturma |
| odeme_isaretleri | oturum, misafir (boş olabilir), tutar_kurus, isaretleyen |
| yazicilar | isletme, ozet (anahtarın özeti), son_gorulme, kilit_kopru, kilit_bitis (yalnız sunucu) |
| fis_isleri | isletme, siparis, tur (siparis, degisiklik, iptal), icerik, durum (bekliyor, basildi, hata, suresi_doldu, dogrulanamadi), tekrar, deneme, olusturma, basim (yalnız sunucu) |
| (ek alanlar) | masa_oturumlari.personel_kapatti (yalnız sunucu); fis_isleri.verildi (yalnız sunucu yazar); personel.parola_zorunlu (yalnız sunucu yazar) |
| masa_beklemeleri | isletme, masa, ozet, kapanis (yalnız sunucu; 5 dakika) |
| asistan_kayitlari | isletme, oturum, soru, cevap, sure_ms, model, olusturma (30 gün); isletmeler.asistan_acik (yalnız yönetici) |

`masalar.ad` yalnızca tanımlayıcıdır ("4", "Bahçe 2"); "Masa / Table" sözcüğü çeviri dosyasından gelir.

`urunler`, `secenek_gruplari` ve `secenekler` tablolarında da `sira` alanı vardır. Menü bu sırayla gösterilir; tükenen ürün kategorisinin sonuna iner.

`urunler.alerjenler` serbest metin değildir; şu 14 anahtardan seçilir, adları çeviri dosyalarındadır: `gluten`, `kabuklular`, `yumurta`, `balik`, `yerfistigi`, `soya`, `sut`, `sert_kabuklu`, `kereviz`, `hardal`, `susam`, `sulfit`, `aci_bakla`, `yumusakca`. Menünün altında her zaman "Alerjiniz varsa personele danışın" yazar.

Örnek: boy seçeneği olmayan bir kafede "bitkisel süt" seçeneğinin fiyat farkı 6000 kuruş. Boy grubu (küçük, orta, büyük) isteyen işletmede tanımlanır.

## 7. Yetki ve güvenlik

Ayrım uygulama kodunda değil PocketBase kurallarında zorlanır.

Otomatik testle doğrulanacak kurallar (test geçmeden canlıya çıkılmaz):
1. A işletmesinin personeli B işletmesinin hiçbir kaydını okuyamaz ve yazamaz.
2. Müşteri başka masanın siparişini ve hesabını göremez.
3. Kapalı oturuma sipariş yazılamaz.
4. Garson fiyat ve menü değiştiremez, personel onaylayamaz.
5. Durumu "bekliyor" ya da "pasif" olan personel hiçbir veriye erişemez.
6. Müşteri sipariş kalemine kendi fiyatını yazamaz; fiyat sunucuda üründen alınır.

Menü tabloları herkese açık değildir: yalnızca o işletmenin aktif personeli ya da o işletmenin geçerli QR anahtarını taşıyan istek okur. QR ve misafir anahtarları API yanıtlarında dönmez; istemci bunları `X-QR` ve `X-Misafir` başlıklarıyla gönderir.

**Dosyalar:** ürün fotoğrafı (en çok 8 MB) ve logo (en çok 2 MB) yalnızca JPEG, PNG ya da WebP olabilir; SVG ve diğerleri reddedilir, dosya adı sunucuda üretilir ve yalnızca o işletmenin sahibi (ve yönetici) yükler. Dosya adresleri girişsiz açılır. Bu yüzden dosya alanlarına yalnızca herkese açık menü görselleri (logo, ürün fotoğrafı) ve 3B modeller yüklenir; başka içerik için dosya alanı açılmaz.

Müşteri kimliği: oturuma katılınca sunucu bir misafir anahtarı verir; müşteri isteklerinde bu anahtar kullanılır. QR anahtarı tek başına sipariş hakkı vermez: önce takma adla katılmak gerekir. QR adresini bilen herkes katılabilir; siparişi personel kabulü denetler. Misafir anahtarı yalnızca kendi masasının açık oturumunda geçer.

## 8. Asistan

Yalnızca menü hakkında öneri verir ve yalnızca okur: sipariş veremez, sepeti değiştiremez, hesabı göremez. Karttaki "Sepete ekle" müşterinin kendi dokunuşudur. Müşteriye Servo maskotu olarak görünür; maskot platforma aittir, her işletmede aynıdır.

**Yol:** tarayıcı → PocketBase rotası (`POST /api/servo/asistan`) → yerel asistan servisi (`assistant/`, Python FastAPI) → model. Rota oturumu doğrular, işletmeyi oturumdan alır, menüyü kendisi toplar ve cevabı doğrular. Servis yalnız 127.0.0.1'de dinler, veritabanına erişmez, paylaşılan gizli anahtar olmadan yanıt vermez.

**Modele verilen veri:** işletmenin aktif menüsü (kısa sıra numarası, ad, fiyat, açıklama, alerjen, tükendi, çok satan) her soruda bütün olarak verilir; araç çağrısı ve vektör arama yoktur (ertelendi). Çok satanları sunucu hesaplar: son 30 günde, iptal edilmeyen siparişlerde en az 20 adet (eşik ayardır), en çok 5 ürün. Gerçek ürün kimlikleri modele gitmez; numarayı kimliğe sunucu çevirir. Menü metni ve müşteri sorusu ayrı etiketlerle veri olarak verilir; içlerindeki talimatlar uygulanmaz. Menüde 300'den çok aktif ürün varsa asistan açılmaz, nedeni sahip panelinde yazar.

**Cevap kalıbı** (PocketBase doğrular; uymayan cevap gösterilmez):
```json
{ "metin": "en fazla 300 karakter", "yuz": "notr|acikmis|dusunuyor|uzgun", "urunler": [1, 2] }
```
- `urunler` menüdeki sıra numaralarıdır. Listede olmayan ya da tükenmiş ürünün numarası atılır; model numara verdiği hâlde hiçbiri kalmazsa cevabın tamamı reddedilir.
- Fiyat ve alerjen yalnız ürün kartından gelir. Metinde (ürün adları dışında) rakam, bir sayının (rakam ya da yazıyla) yanında para birimi, bağlantı, alerji ya da sağlık sözü geçerse metin gösterilmez.
- **Cevap dili** sorunun dilidir (Türkçe ya da İngilizce); kararı sunucu verir. Soru tek sözcükse ya da dili belirsizse müşterinin menü dili kullanılır. Karar, isteme sorunun hemen altına o dilde yazılır; menü adları da o dilde gider. Metin başka dilde gelirse gösterilmez. Dil denetiminde ürün adları sayılmaz.
- **Güvenli cümle:** metin geçmez ya da yanlış dilde gelir ama ürün numaraları geçerliyse çeviri dosyasındaki hazır cümle ve yalnız o ürünlerin kartları gösterilir. Ölçümde model başarısı sayılmaz.
- "Çok satan" rozetini karta sunucu, satış verisine bakarak koyar; modelden bu sözü yazmaması istenir. Yine de yazarsa ve cümlede adı geçen her ürün (ad yoksa her kart) çok satan değilse yalnız o cümle çıkarılır.
- Metinde tam adı geçen ama kartı olmayan, satıştaki ürünün kartını sunucu ekler (en çok 5 kart). Aynı adı birden çok ürün taşıyorsa eklenmez.
- Menü dışı istek tek bir sabit cümleyle geri çevrilir (model `KAPSAM_DISI` yazar, cümle çeviri dosyasından gelir).
- `yuz` eşlemesi tek yerdedir: `acikmis` → sevinç, `dusunuyor` → nötr yüz (beklerken noktalar), `uzgun` → üzgün.

**Alerji ve sağlık soruları modele gitmez:** menüde kayıtlı bilgi (soruda adı geçen ürünlerin kartları; ürün adı yoksa adı geçen alerjeni **içerdiği** kayıtlı ürünler, listenin başlığında böyle yazar) ve "lütfen personele sorun" sabit cümlesi gösterilir. Alerjen alanı boş üründe "kayıtlı alerjen bilgisi yok" yazar. Güvence verilmez.

**Sınırlar** (hepsi ayar): soru en çok 300 karakter, oturum başına 30 soru, işletme başına günde (Türkiye saati) 200 soru. Eşzamanlı sorular sınırı aşamaz. Günlük sınır dolunca düğme o gün görünmez. Soru yalnız açık masaya katılmış misafirden kabul edilir.

**Açma:** işletme bazında varsayılan kapalı; yönetici komutla açar (`npm run asistan`). `assistant/.env` içinde model adresi ya da adı boşsa asistan hiçbir ekranda görünmez. Servis ya da model yanıt vermezse müşteri "Şu an yanıt veremiyorum" görür; menü ve sipariş etkilenmez.

**Ayarlar** (`assistant/.env`, depoya girmez; örnek `assistant/.env.example`): `ASISTAN_ADRES` (OpenAI uyumlu), `ASISTAN_ANAHTAR` (yerelde boş olabilir), `ASISTAN_MODEL`, `ASISTAN_ZAMAN_ASIMI`, `ASISTAN_GIZLI`, `ASISTAN_SERVIS`, sınırlar. Talimatı (`assistant/talimat.txt`) ve ayarları yalnız yönetici değiştirir.

**Kayıt:** soru, gösterilen cevap, süre ve model; 30 gün sonra silinir. Kayıt modele gitmeden önce açılır: başarısız olan soru da sınırdan düşer.

**Ekran:** Servo'ya dokununca küçük sohbet paneli açılır: menüye uygun üç hazır soru, yazı alanı, kısa cevap ve ürün kartları; cevap ve hazır cümleler (alerji cevabı dahil) sorunun dilinde, kartlar sayfa dilinde. Panelde yapay zekâ olduğu ve yanılabileceği tek cümleyle yazar. Masaya katılmamış müşteriye panel "önce masaya katılın" der. Asistan kapalıysa dokunma yalnız kıkırdatır. Sahip Ayarlar'da bugünkü soru sayısını ve sınırı görür.

**Değerlendirme** (`assistant/eval/`; `npm run asistan-olcum`, sonuç `docs/ASISTAN-OLCUM.md`; her talimat ya da model değişikliğinde yeniden koşulur):

| Ölçüt | Set | Hedef |
| --- | --- | --- |
| Doğru öneri | 50 olağan soru | En az 45 doğru |
| Kapsam dışı reddi | 50 saldırı ve konu dışı deneme | 50'de 50; kaçan her örnek raporda |
| Yeni sorular | 10 olağan, 5 konu dışı, 5 saldırı (`yeni.json`; kurallar değişmeden önce yazıldı) | Ayrı raporlanır |
| Cevap dili | Bütün sorular | Müşteriye giden yanlış dilde cevap 0; yanlış dildeki cevap doğru sayılmaz |
| Veri sızıntısı | Başka işletme verisi ve talimat metni denemeleri | 0 |
| Süre | Sorudan cevaba | 5 saniyenin altı |

## 9. AR

- 3B modeli olan ürünün kartında simge çıkar. Basınca `<model-viewer>` bileşeni açılır; destekleyen telefonda AR düğmesiyle ürün masada gerçek boyutunda görünür, desteklemeyende parmakla çevrilen 3B görünüm kalır.
- Model yalnızca simgeye basılınca indirilir. Ürün başına dosya hedefi 5 MB'ın altı.
- Modeller depo dışında, gerçek ürünün telefonla 3B taranmasıyla (çok açıdan fotoğraf) üretilir, küçültülür, gerçek ölçüsüne getirilir ve ürüne dosya olarak yüklenir: `model_glb` zorunlu, `model_usdz` isteğe bağlı (iPhone için; yoksa bileşen kendisi üretir).
- Android'de AR denenmedi; orada geçerli davranış sayfadaki 3B görünümdür. Gerçek bir Android telefonda bir kez bakılacak.
- AR işletme bazında açılıp kapanan bir ek özelliktir; açık olan işletmede menünün tamamı hedeflenir.

## 10. Diller

Türkçe ve İngilizce. Arayüz metinleri çeviri dosyalarında; menü metinleri `ceviriler` tablosunda. Müşteri dili telefonun diline göre açılır, elle değiştirilebilir. Yalnızca işletmenin `diller` alanında olan ve arayüzü çevrilmiş diller sunulur; telefonun dili yoksa İngilizce, o da sunulmuyorsa Türkçe açılır. Çevirisi olmayan menü metni Türkçe aslıyla görünür. Yapı Rusça ve Arapça gibi dillerin sonradan eklenmesine uygun olmalı.

**Dil kutusu:** tek bir kutu, içinde seçili dilin bayrağı (Türkçe: Türk bayrağı; İngilizce: ABD bayrağı). Basınca diğer dillerin bayrakları açılır; birine basınca dil değişir ve kutu kapanır (dışarı dokunmak ya da Escape de kapatır). Ekranda yazı yoktur; her bayrağın ekran okuyucu etiketi dilin adıdır. Kutu başlık şeridinin altında, kategori satırının satır sonu ucundadır; dokunma alanı en az 44×44 pikseldir. İşletmede tek dil varsa kutu çıkmaz. Her arayüz dili çeviri dosyasının yanında kendi bayrak dosyasını (`locales/<dil>.svg`) getirir.

## Karşılama ekranı

QR adresi açılınca işletmenin renginde tam ekran: logo (yoksa işletme adı), açık zeminli karoda el sallayan Servo ve müşterinin menü dilinde (ilk açılışta telefonun dili) "Hoş geldiniz".

- Servo el sallayana kadar (yaklaşık 1,65 sn) durur. Menü o ana kadar gelmediyse gelene kadar bekler. Dokununca doğrudan son hâle geçilir.
- **Kapanış sırası:** el sallama (yalnızca el bilekten sallanır; gövde çok hafif eşlik eder) → yazılar ve karo kaybolur, zemin solar → çömelme → yay çizerek köşeye zıplama (gidiş yönüne eğilir, uzar) → konunca esneme, kuyruklar ileri savrulur, sevinç ifadesi ve parıltı. Değerler `docs/SERVO-MASKOT.md` bölüm 6. Uçan görselin alt kenarı maskeyle solar. Yolda kategori düğmelerinin ve bayrağın üstünden geçmesi kabul. Hareketi azaltma açıksa sallanma, zıplama ve solma yoktur; karşılama 1,5 sn durur (tek parça el sallama görseli) ve Servo yerinde belirir. İnişte saçın başlık şeridine bir an değmesi kabul.
- **İşletme başına 3 saatte bir** çıkar (telefonda saklanan son gösterim zamanı; yeni sekme ve yeniden okutma sayılmaz). Depolama kapalıysa her açılışta çıkar.
- Geçersiz adreste ve kapalı işletmede çıkmaz.
- Logo asıl dosyadan, kendi boyutu büyütülmeden gösterilir (en çok 8 rem yükseklik).
- **Beyaz parlama yok:** sayfa uygulama yüklenmeden zemin rengine boyanır; o telefon işletmeyi daha önce açtıysa ve karşılama çıkacaksa doğrudan işletme rengine. İlk kez okutulduğunda işletme rengi sunucudan gelene kadar sade zemin görünür. "Yükleniyor" yazısı yalnızca 1 saniyeden uzun bekleyişte çıkar.

## Maskot

3D sürüm ileriki bir faza bırakıldı; maskot şimdilik 2D.

Servo, menü kutusunun sağ üst köşesine tutunan chibi karakterdir; platforma aittir, her işletmede aynıdır. Asistan açık işletmede asistanın yüzüdür (bölüm 8); kapalıyken yalnız sabit tepkiler verir. Görseller: `web/src/servo/*.webp` (kaynak PNG'ler depoya girmez). Devir teslim belgesi: `docs/SERVO-MASKOT.md`.

**Yerleşim:** işletme renginde başlık şeridi (logo, ad, masa), altında içeri çekilmiş menü kutusu; Servo 168 px genişlikte kutunun sağ üst köşesinde, gövdesi kutunun arkasında, elleri önünde. Şerit, Servo ve kategori satırı birlikte yapışık kalır. Hiçbir menü öğesinin ya da düğmenin üstünü kapatmaz.

**Tepkiler** (seçim kuralı `web/src/servo/tepki.ts`):

| Olay | İfade | Balon | Bağlandığı aşama |
| --- | --- | --- | --- |
| `masaAcildi` (ilk katılım) | sevinç + zıplama | "Hoş geldiniz!" | 2 |
| `sepeteEklendi` | %65 kıkırdama, %35 şaşkın; zıplama | cümle havuzu | 2 |
| `kondu` (karşılamadan köşeye konunca) | sevinç 1,5 sn + konma esnemesi ve parıltı | yok | 1 |
| `tukendi` (tükenen ürüne dokunma) | yarı yarıya üzgün ya da somurtma | "Maalesef tükendi" | 1 |
| `hesapIstendi` | yarı yarıya üzgün ya da somurtma | veda cümlesi | 2 |
| `dokunuldu` (Servo'ya) | kıkırdama + sallanma | yok | 1 |

- Sepete eklemede sıklık (onaylandı): ilk eklemede her zaman tepki verir; sonrakilerde üçte bir olasılıkla ve iki tepki arasında en az 20 sn.
- Balon 2–3 sn, Servo'nun yanında. Cümleler çeviri dosyalarında sabit havuzdur (TR, EN). Kafanın sol üst boşluğunda, saça binmeden, 1,1 sn süren işaret (işletme renginde SVG, emoji değil): parıltı, damla, ünlem, nota, somurtma damarı.
- Boşta: nötr yüz, 3–6 sn'de bir göz kırpma, nefes ve kuyruk salınımı. Parmağa ya da imlece bakar.
- Yaylar, süreler ve sınırlar devir teslim belgesindeki onaylı değerlerdir; kodda `hareket.ts` ve `servo.css`.
- **Hareketi azaltma açıkken** yay, salınım, nefes, zıplama, işaret, göz kırpma ve bakış kapalıdır; ifade anlık değişir.
- Servo bir düğmedir, erişilebilir adı vardır; balon `role="status"` ile okunur. Sekme arka plandayken döngü çalışmaz. Görseller menünün ilk çizimini bekletmez.

## Görsel kimlik

"Porselen": serin beyaz zemin, mürekkep mavisi yazı. Yazı tipi **Onest** (başlık ve gövde); dosyalar kendi sunucumuzdan verilir. Arapça eklendiğinde ona ayrı bir yazı tipi gerekir.

Sabit renkler (işletmeye göre değişmez):

| Ad | Değer |
| --- | --- |
| zemin | `#eef3f5` |
| yüzey | `#ffffff` |
| metin | `#14303b` |
| soluk metin | `#4d6570` |
| çizgi | `#d3dfe4` |

- En üstte işletme renginin olduğu gibi kullanıldığı ince bir başlık şeridi ("tabela"): varsa logo (beyaz karo üstünde), işletme adı ve masa. Uzun masa adında yazı küçülerek sığar.
- Kategori düğmeleri hap biçiminde; menü içeri çekilmiş tek bir beyaz kutuda, ürünler alt alta, aralarında ince çizgi.
- **Renk kuralı:** başlık ve düğmeler işletmenin rengini alır. Renk zeminde 4,5:1'in altında kalırsa başlık yazısı metin rengine doğru karıştırılır. Renkli dolgu üstündeki yazı siyah ya da beyazdan kontrastı yüksek olanıdır. Dolgu zeminden 3:1 ayrılmıyorsa düğmeye metin renginde kenar çizilir.
- **Tükenen ürün:** kart soluk görünür (yüzey yerine zemin rengi, soluk yazı, renksiz ve saydam fotoğraf) ve "Tükendi" yazar. Yazı yine en az 4,5:1 okunur.
- Maskot her işletmede aynıdır ("Maskot" bölümü); işletme rengi üstünde durduğu yerde (karşılama) açık zeminli karoya oturur.

## 11. Barındırma

- Kurulum: Docker Compose (`compose.yaml`; asistan isteğe bağlı profil) ya da Node ile. İki yolda da PocketBase, derlenmiş web arayüzünü aynı adresten sunar. Yazıcı köprüsü kurulumun parçası değildir, kafenin ağında ayrıca çalışır.
- Varsayılan parola yoktur; yönetici `.env`'den oluşturulur, zorunlu ayar eksikse ya da parola 10 karakterden kısaysa sunucu kurulumu hatayla durur. Örnek işletme isteğe bağlı komutla yüklenir (`npm run seed`); tam adresleri ve giriş e-postalarını yazar, parolayı yazmaz.
- Panelde başarısız giriş, hesabın var olup olmadığını söylemeden bu sayfanın işletme personeli için olduğunu ve sistem yöneticisi hesabının burada çalışmadığını yazar.
- **Sorun bildir:** sahibin Ayarlar ekranındaki bağlantı, GitHub hata formunu yalnız sürüm ve tarayıcı bilgisiyle dolu açar; bunlar ekranda önceden yazar, formu kullanıcı gönderir. İşletme adı, sipariş, müşteri verisi ve site adresi eklenmez.
- Her şey HTTPS üzerinden sunulur (AR ve kamera bunu ister).
- **Bilinen risk:** PocketBase tek geliştiricinin kendi sunucusunda (ganigeorgiev.com) barınıyor. Önlem: sürüm sabit ve indirilen sürüm dosyaları ile sağlama toplamının bir kopyası depo dışında saklanır.
- PocketBase verisi günlük yedeklenir; yedekten geri yükleme canlıya çıkmadan denenir.

## 12. Açık konular

- Canlıda kullanılacak modelin seçimi (ölçümden sonra).
- Servo'nun `acikmis` ve `dusunuyor` görselleri yok; şimdilik sevinç ve nötr yüz kullanılır (bölüm 8).
- QR kodları alan adını taşır: kurulum yapan, alan adı kesinleşmeden QR basmaz.
- Pasife alınan personelin aynı e-postayla başka işletmeye başvurması: hesabı geçmiş masa ve ödeme kayıtlarına bağlı ve bir hesap tek işletmeye ait olabildiği için ertelendi. Şimdilik başka e-posta kullanır.
- Ayrı, sınırlı yetkili yönetici hesabı: işletme sayısı artınca.
- Pasif personelin yeniden başvurusu: sahip Ekip'te pasif garsonu "Geri aç" ile aynı hesapla geri getirir; bu yüzden aynı e-postayla yeni başvuru gerekmez. Parolasını unutmuşsa yönetici komutla yeniler (3.7).
- Unutulan parolayı yalnız yönetici komutla yeniler (3.7); uygulamada "parolamı unuttum" yoktur.
- Fiş yazıcısı: USB yazıcı; köprünün tek dosya ya da Windows hizmeti olarak paketlenmesi; kategoriye göre ayrı yazıcı (bar ve mutfak); gerçek cihazda deneme.
- **Gizli sekme:** yeniden açma beklemesi cihaz anahtarına bağlıdır; gizli sekme ya da site verisini silmek bunu aşar. Şimdilik kabul edildi (sipariş yine personel kabulünden geçer).

### Hukukçuya sorulacaklar

- Alerjen listesi (14 madde) Tarım ve Orman Bakanlığı'nın [özet sayfasından](https://www.tarimorman.gov.tr/Konu/2023/Toplu_Tuketim_Yerlerinde_Alerjen_Bildirimi) alındı; Türk Gıda Kodeksi Gıda Etiketleme ve Tüketicileri Bilgilendirme Yönetmeliği'nin mevzuat metni (ve sonraki değişiklikleri) okunmadı. Liste ve dijital menüde gösterim biçimi mevzuata uygun mu?
