# Yönetici kılavuzu

Yönetici, PocketBase superuser hesabıdır. Uygulamada yönetici sayfası yoktur ve superuser parolası uygulamanın hiçbir ekranına girilmez: işler komutla ya da PocketBase'in kendi panelinde (`http://127.0.0.1:8090/_/`) yapılır. Komutlar superuser bilgisini `.env` dosyasından okur ve PocketBase çalışırken koşar. Yayında `/_/` internete açık olmaz.

## Yeni işletme

1. `npm run isletme -- ekle mavi-kafe "Mavi Kafe" 6` (kapalı açılır, masalar 1'den 6'ya)
2. `npm run import -- menu.csv mavi-kafe` ile raporu oku, sonra aynı komut sonuna `--yaz` (SPEC 3.5)
3. `npm run sahip -- mavi-kafe sahip@ornek.com` (parola bir kez yazılır; sahibine güvenli yoldan ilet)
4. `npm run qr -- mavi-kafe https://site-adresi` (sayfa `cikti/` altında)
5. `npm run isletme -- ac mavi-kafe`

## Sonraki işler

| İş | Komut |
| --- | --- |
| İşletmeyi hizmetten çek / geri aç | `npm run isletme -- kapat mavi-kafe` / `ac` |
| Sahibi ya da personeli pasife al / geri aç | `npm run personel -- mavi-kafe sahip@ornek.com pasif` / `aktif` |
| Unutulan parola (sahip ya da garson) | `npm run parola -- mavi-kafe garson@ornek.com` |
| Fiş yazıcısını aç / kapat (isteğe bağlı ek; kurulum `docs/YAZICI.md`) | `npm run yazici -- mavi-kafe ac` / `kapat` |
| Asistanı aç / kapat (varsayılan kapalı; model ayarı `assistant/.env`) | `npm run asistan -- mavi-kafe ac` / `kapat` |
| AR'ı aç / kapat | `npm run ar -- mavi-kafe ac` / `kapat` |

AR alanı aşama 6'ya kadar hiçbir ekranı etkilemez. Logo, renk ve dilleri sahip kendi panelinden ayarlar.

**Parola:** kullanıcı kendi parolasını panelden değiştirir. Unutulduysa `npm run parola` geçici bir parola yazar (bir kez gösterilir, güvenli yoldan ilet) ve kullanıcının açık oturumlarını kapatır. Komut yalnız o işletmenin personeli için çalışır. Kullanıcı birden fazla işletmede kayıtlıysa parolası hepsinde değişir.

`npm run sahip` ya da `npm run parola` ile verilen parola, ilk girişte değiştirilmeden panel açılmaz.

## Güncelleme

**Sunucu ve yazıcı köprüsü birlikte güncellenir.** Sunucuyu güncellediğinizde yazıcı kullanan her işletmenin köprüsünü de güncelleyin (adımlar `docs/YAZICI.md`, "Güncelleme"). Yeni köprü eski sunucuda fiş basmaz, "Sunucu eski, güncelleyin" yazar.

## Asistan

Sorular modele gider; menü ve müşterinin yazdığı soru, `assistant/.env` içindeki adrese gönderilir (bulut adresi verirseniz sunucunuzun dışına çıkar). Kurulum: `assistant/.env.example` dosyasını `assistant/.env` olarak kopyalayın, adres, model ve rastgele bir `ASISTAN_GIZLI` yazın; sanal ortamı `KILAVUZ.md` "Asistan" bölümündeki gibi kurun; `assistant/servis.py` çalışırken `npm run pb` yeniden başlatılsın. Soru kayıtları 30 gün sonra silinir. Talimat `assistant/talimat.txt` dosyasındadır.
