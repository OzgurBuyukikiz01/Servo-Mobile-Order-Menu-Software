# Fiş yazıcısı: kafe kurulumu

Köprü, kafedeki bir bilgisayarda çalışan küçük bir programdır: sunucudaki fiş kuyruğunu alır, ağdaki fiş yazıcısına basar. Bilgisayar ve yazıcı açık olduğu sürece başka bir şey gerekmez.

## Gerekenler

- Ağa bağlı (Ethernet ya da Wi-Fi), ESC/POS anlayan, 9100 portunu dinleyen 58 ya da 80 mm fiş yazıcısı. USB yazıcı desteklenmiyor.
- Aynı ağda Windows ya da Linux bilgisayar, Python 3.10 ya da üstü (Windows kurulumunda "Add python.exe to PATH" işaretlenir).
- Deponun `kopru/` klasörü (yazı tipi içindedir).

## Kurulum

1. Yöneticiden özelliği açmasını isteyin (`npm run yazici -- <kısa ad> ac`).
2. `kopru` klasörünü bilgisayara kopyalayın, içinde bir komut penceresi açın: `python -m pip install -r requirements.txt` (Linux'ta `python3`).
3. Yazıcının IP adresini bulun (çoğu yazıcı, besleme düğmesi basılı tutularak açılınca ayar fişi basar) ve modemden bu adresi sabitleyin.
4. `ayar.ornek.ini` dosyasını `ayar.ini` adıyla kopyalayın; yazıcının adresini ve kâğıt genişliğini yazın. Yazıcının kesicisi yoksa `kesici = hayir` yapın.
5. `python kopru.py --deneme` — deneme fişi çıkmalı; Türkçe harfler düzgün olmalı. Sağdan kesiliyorsa `nokta` değerini küçültün.
6. Sahip panelde Ayarlar → Fiş yazıcısı → "Anahtar üret"; anahtarı kopyalayıp `ayar.ini` içine yapıştırın. Sunucu adresi `https://` ile başlamalı (sertifika doğrulanır; düz `http://` yalnız yerel denemede kabul edilir).
7. `python kopru.py`. Pencere açık kaldığı sürece çalışır. Ayarlar ekranında "Köprü son görülme" güncellenir.

## Bilgisayar açılınca kendiliğinden başlasın

- Windows: Görev Zamanlayıcı → Temel görev oluştur → "Oturum açtığımda" → Program: `pythonw.exe`, bağımsız değişken: `kopru.py`, başlangıç yeri: `kopru` klasörü. (`pythonw` pencere açmaz; günlüğünü `kopru` klasöründeki `kopru.log` dosyasına yazar.)
- Linux: `python3 /yol/kopru/kopru.py` komutunu çalıştıran bir systemd hizmeti.

## Güncelleme

**Sunucu ve köprü birlikte güncellenir.** Önce sunucuyu güncelleyip yeniden başlatın (veritabanı değişiklikleri açılışta uygulanır), sonra `kopru` klasörünü yeniden kopyalayın (`ayar.ini` ve `durum.json` kalsın) ve köprüyü yeniden başlatın. Yeni köprü eski sunucuya bağlanırsa fiş basmaz, "Sunucu eski, güncelleyin" yazar; fişler kuyrukta bekler (30 dakikadan eskiler "süresi dolan" olur). Eski köprüyü yeni sunucuyla çalıştırmayın.

## Sorun olursa

| Belirti | Bakılacak |
| --- | --- |
| Panelde "Basılamayan fiş" | Yazıcı açık mı, kâğıt var mı, köprü penceresi açık mı, son görülme yeni mi |
| "Sunucu yazıcı anahtarını kabul etmiyor" | Anahtar yenilenmiş ya da özellik kapatılmış |
| "Sunucu eski, güncelleyin" | Sunucu güncellenip yeniden başlatılmamış; güncellendiyse `ayar.ini` içindeki sunucu adresine bakın |
| "başka bir köprü" | Aynı anahtarla ikinci bir köprü açık (ör. elle ve otomatik iki kez başlatılmış); birini kapatın |
| "Yazı tipi açılamadı" | `kopru` klasörünü yeniden kopyalayın |
| Panelde "Süresi dolan fiş" | 30 dakikadan eski fiş kendiliğinden basılmaz; gerekiyorsa panelden "yeniden bas" |
| Panelde "Basıldığı doğrulanamadı" | Yazıcı basımdan sonra yanıt vermedi; yazıcıdaki fişe bakın, çıkmadıysa "yeniden bas" |
| "Yazıcıya basılamadı" | IP adresi değişmiş olabilir; `python kopru.py --deneme` |

Yazıcı ya da internet kapalıyken fişler kuyrukta bekler ve gelince sırayla basılır; 30 dakikadan eskiler basılmaz, panelde "süresi dolan" olarak görünür. Bir fişin basılıp basılmadığı kesin değilse (yarıda kalma, işaretin kaybolması, uzun kopma) yeniden basılanın üzerinde "TEKRAR OLABİLİR" yazar: mutfak aynı siparişi iki kez hazırlamamak için öncekini kontrol etsin. `durum.json` köprünün neyi gönderdiğini tutar; silmeyin. `ayar.ini` anahtarı taşır; kimseyle paylaşmayın.
