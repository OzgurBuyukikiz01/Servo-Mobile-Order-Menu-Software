# Servo maskotu: devir teslim

Maskotun görsellerini, hareket değerlerini ve davranış kurallarını anlatır. Sözü geçen deneme sayfası (`ornek/index.html`)
ve kaynak PNG'ler depoda yoktur; WebP görseller `web/src/servo/` altındadır. Buradaki hareket değerleri ve yerleşim
onaylıdır, aynı sonucu React bileşeni olarak üret. Deneme sayfasındaki kod örnektir, kopyalanacak mimari değildir.

## 1. Servo kim

Müşteri menüsünde duran chibi kız karakter. Menü kutusunun sağ üst köşesine tutunur, menüye bakar,
olaylara yüz ifadesi ve kısa bir konuşma balonuyla tepki verir. Yapay zekâ asistanı geldiğinde (aşama 5)
asistanın yüzü de o olacak; şimdilik yalnızca sabit tepkiler var, dil modeli yok.

## 2. Görseller (`gorseller/`)

Hepsi aynı tuvaldedir: 373 × 249 piksel WebP (telefon için), aynı adla 746 × 498 PNG (kaynak).
Üst üste konunca piksel piksel oturur. Toplam yaklaşık 115 KB.

| Dosya | Ne |
|---|---|
| `govde-0-notr` | Kafa ve gövde, nötr yüz. Her zaman görünür taban katman |
| `govde-1-goz-kapali` | Göz kırpma için |
| `govde-2-sevinc` | Sevinç |
| `govde-3-uzgun` | Üzgün |
| `govde-4-saskin` | Şaşkın |
| `govde-5-kikirdama` | Kıkırdama |
| `govde-6-somurtma` | Somurtma |
| `kuyruk-sol`, `kuyruk-sag` | Saç kuyrukları, ayrı parça |
| `eller` | Kutunun kenarını tutan parmaklar |
| `el-sallama-govde`, `el-sallama-el` | Karşılama ekranı: el sallayan Servo, gövde ve sallanan el ayrı katman |
| `el-sallama` | Aynı görselin tek parça hâli (hareket azaltmada kullanılır) |

Tuvalde önemli ölçüler (373 × 249 üzerinden):
- Kutu kenarı satırı: y = 229 (yüksekliğin %92'si). Bu satır menü kutusunun üst kenarına oturur.
- Kenarın altındaki 20 satır bilerek uzatılmış dolgudur; kutunun arkasında kalır, görünmez.
- Kuyruk dönme noktaları: sol (%23,5 ; %22), sağ (%74,4 ; %21). Tuval pikseli olarak y = 55 ve y = 52.

## 3. Yerleşim

Düzen: üstte işletme rengiyle başlık şeridi, altında içeri çekilmiş menü kutusu,
Servo kutunun sağ üst köşesinde.

- Servo telefon genişliğinde 168 px genişlikte durur.
- Katman sırası (arkadan öne): gövde ve kuyruklar → menü kutusunun üst kenarı → eller.
  Gövde kutunun arkasında, eller önünde olduğu için kafa eğilince kesik kenar görünmez.
- Kutunun üst bölümü (Servo + kategori çubuğu) kaydırınca başlık şeridinin altında yapışık kalır.
- Bayrak kutusunun yeri değişmez.

## 4. Hareket (onaylı değerler)

Bütün yaylar zamana bağlı hesaplanır (kare hızından bağımsız), `dt` en fazla 34 ms.
İvme = −k · (konum − hedef) − c · hız.

| Hareket | Değer |
|---|---|
| Kafa (3 eksen) | k = 70, c = 15. Dönüşüm: `perspective(520px) rotateZ rotateY rotateX`, dönme merkezi %50 ; %92 |
| Varsayılan duruş (menüye bakış) | z = −2°, y = −6°, x = −4° |
| İmlece / parmağa bakış | nx = (imleçX − servoMerkezX) / (ekranGenişliği × 0,5), ny = (imleçY − servoÜst − yükseklik × 0,45) / (ekranYüksekliği × 0,6), ikisi de −1…1 arası. Hedef: z = nx × 5, y = nx × 14, x = −ny × 12 |
| Fare | Sayfadayken sürekli izler, sayfadan çıkınca varsayılan duruşa döner |
| Dokunma | Parmak kalktıktan 1,6 sn sonra varsayılan duruşa döner |
| Kuyruk kökü | k = 49, c = 3,9, sınır ±7° |
| Kuyruk ucu | Kökü izler: k = 30, c = 3,4, sınır ±10° |
| Kuyruğu süren şey | yön = z + y × 0,5. yavaş = yönün 0,3 sn gecikmeli hâli. Kuyruk hedefi = −(yön − yavaş) × 1,1 |
| Kuyruk bükülmesi | Kuyruk `canvas`a 3 piksellik yatay dilimlerle çizilir. Dönme noktasının altındaki her dilim, açı = kök + (uç − kök) × t (t: 0 dönme noktası, 1 alt kenar) ile yana kayar. Tuval yanlardan %10 geniştir ki kuyruk kesilmesin |
| Kuyruk boşta salınım | ±0,8°, 5,2 sn, gidip gelen; sağ kuyruk 1,9 sn farklı fazda |
| Nefes | `scale(1.004, 1.022)`, 3,4 sn, gidip gelen, merkez %50 ; %92. Eller nefes almaz |
| İfade geçişi | Taban (nötr) hep görünür; ifade üstüne 0,26 sn'de solarak gelir, süresi bitince solarak gider |
| Göz kırpma | Nötrken 3–6 sn'de bir, 70 ms geçişle 130 ms kapalı |
| Zıplama (sevinç, sepete ekleme) | 0,7 sn; kuyruklara itme: sol +30, sağ −30 derece/sn |
| Kıkırdama sallanması | 0,95 sn, en fazla ±3,5°; kuyruklara sırayla +24, 230 ms sonra −34, 480 ms sonra +20 derece/sn |

Döngü yalnızca bir şey hareket ederken çalışır; her şey durunca `requestAnimationFrame` durur.

## 5. Tepki kuralları (onaylı)

| Olay | İfade | Balon |
|---|---|---|
| Masa açıldı (garson ya da işletmeci onayladı) | Sevinç + zıplama | "Hoş geldiniz!" |
| Sepete ürün eklendi | %65 kıkırdama, %35 şaşkın + zıplama | Havuzdan bir cümle |
| Tükenmiş ürüne basıldı | %50 üzgün, %50 somurtma | "Maalesef tükendi" |
| Müşteri hesap istedi | %50 üzgün, %50 somurtma | Veda cümlesi |
| Servo'ya dokunuldu | Kıkırdama + sallanma | Balon yok |
| Boşta | Nötr, göz kırpma | Yok |

- Sepete eklemede her seferinde tepki verme. Oturumdaki ilk eklemede ver, sonrakilerde yaklaşık üçte bir
  olasılıkla ve iki tepki arasında en az 20 sn olacak şekilde. (Onaylandı.)
- Balon 2–3 sn görünür, Servo'nun solunda çıkar, menüyü kapatmaz.
- Cümleler çeviri dosyalarında sabit havuz olarak durur (TR ve EN). Dil modeli üretmez.
  Deneme sayfasındaki cümleler başlangıç havuzudur.
- İfadenin yanında anime işareti belirir (1,1 sn): sevinçte parıltı, üzgünde damla, şaşkında ünlem, kıkırdamada nota, somurtmada damar. İşaretler emoji değil, işletme renginde SVG'dir; kafayla birlikte eğilmez.

## 6. Karşılama ekranı ve köşeye geçiş

QR okutulunca çıkan ekranda `el-sallama` görseli işletmenin karşılama yazısıyla birlikte görünür.
Sonra Servo köşedeki yerine düz kayarak değil, canlandırılmış bir zıplamayla gider.
Çalışan hâli `ornek/index.html` içindeki `karsila()` fonksiyonudur; sıra ve değerler:

| Adım | Ne olur | Değer |
|---|---|---|
| 1. El sallama | Yalnızca el bilekten sallanır; gövde çok hafif eşlik eder | 350 ms bekleme, sonra 1100 ms. El (`el-sallama-el`, dönme noktası %33,2 ; %85,3): 0, 14°, −3°, 13°, −3°, 11°, 0. Gövde: 0, 1,2°, −0,8°, 1°, 0 |
| 2. Bekleme | | 200 ms |
| 3. Yazılar ve karo kaybolur | Önce yazılar ve beyaz karo, sonra zemin | Yazılar 170 ms; zemin 100 ms gecikmeyle 480 ms |
| 4. Çömelme | Zıplamadan önce basılır | 140 ms, `scale(1.08, .86)` |
| 5. Zıplama | Yay çizerek köşeye gider, küçülerek gerçek boyutuna iner | 640 ms. Yatay ve dikey ilerleme yumuşak giriş-çıkışlı; üstüne 4·t·(1−t) biçiminde yay eklenir. Yay yüksekliği: en az 70 px, dikey mesafenin %35'i |
| 6. Havadaki duruş | Gidiş yönüne eğilir ve uzar | %25'te `scale(.93,1.1) rotate(9deg)`, %60'ta `scale(.97,1.04) rotate(5deg)`, sonda `scale(1.02,.98) rotate(-4deg)` |
| 7. Konma | Uçan görsel gizlenir, katmanlı Servo görünür ve esner | 550 ms: `translateY(5px) scale(1.07,.88)` → `translateY(-4px) scale(.97,1.05)` → `scale(1.015,.985)` → normal |
| 8. Konma tepkisi | Kuyruklar ileri savrulur, sevinç ifadesi ve parıltı | Kuyruk itmesi: sol −55, sağ −45 derece/sn; sevinç 1,5 sn |

- Uçan Servo iki katmandır: `el-sallama-govde` (elin arkası doldurulmuş) ve üstünde `el-sallama-el`. İkisi birlikte zıplar; el yalnızca 1. adımda döner.
- Elin açısı −3° ile 14° arasında kalmalı (artı yön yanağa doğru); dışına çıkınca arkadaki dolgu görünür.
- Uçan görselin alt kenarı maske geçişiyle solar (%78'den %93'e); düz kesik görünmez.
- Uçan görsel ile katmanlı Servo aynı tuvaldedir; konma anında üst üste oturur.
- Dokununca doğrudan son hâle geçer. Hareket azaltmada sallanma ve zıplama yok; karşılama süresi dolunca Servo yerinde belirir.
- Havadaki Servo tek parça resimdir, kuyrukları uçarken ayrı sallanmaz. Bu bilinen bir sınırdır.

## 7. Kesilmeyecek şeyler

- `prefers-reduced-motion` açıksa yaylar, salınım ve nefes kapalı; ifade değişimi anlık.
- Servo bir `button`dır, erişilebilir adı vardır; balon `role="status"` ile okunur.
- Servo hiçbir menü öğesinin ya da düğmenin üstünü kapatmaz; dokunma hedefleri en az 44 px kalır.
- Sekme arka plandayken döngü çalışmaz.
- Görseller menünün ilk çizimini geciktirmez (önce menü, sonra Servo).

## 8. Bilinen kusurlar

- Kuyruk sınırlarını (kök ±7°, uç ±10°) aşma; görseller bu aralık için hazırlandı.
- 3D sürüm ileriki bir faza bırakıldı (karar); şimdilik 2D.
- Gözbebekleri ayrı parça değildir; bakış kafanın dönmesiyle verilir. Bu bilinçli bir karardır.
- Akıcılık masaüstünde fareyle onaylandı; gerçek iPhone ve Android'de henüz denenmedi. Aşama sonu
  iki profilli denemede bunu da kontrol et.
