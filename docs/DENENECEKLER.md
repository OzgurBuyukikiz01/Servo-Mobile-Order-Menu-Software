# Gerçek cihazda denenecekler

Otomatik denemelerin kapsamadıkları. Her adımda beklenen sonuç okla yazılıdır.

## Hazırlık

1. `npm run pb` (yeniden başlatın; yeni veritabanı değişiklikleri açılışta uygulanır) ve `npm run dev -- --host`.
2. `npm run qr -- ornek-kafe http://<IP>:5173`; çıkan sayfadaki kodu telefonla okutun.

## Telefon (iPhone Safari ve Android Chrome, ikisinde de)

1. Masaya katılın, sepete iki ürün koyun, sayfayı kapatıp kodu yeniden okutun. → Sepet duruyor.
2. Sipariş vermeden 11 dakika bekleyin, yeniden katılın. → Sepet geri geliyor.
3. Personel panelinden masayı kapatın. → Sepet siliniyor.
4. Sepette ürün varken o ürünü "Tükendi" yapın, sayfayı yenileyin. → Ürün çıkıyor, adı tek mesajla söyleniyor.
5. Panelde giriş yapın, parolayı değiştirin. → Giriş ekranına düşmeden "parola değişti" yazıyor.
6. Sahip olarak iPhone'dan bir ürüne kamera fotoğrafı yükleyin. → Yükleniyor ya da "JPEG, PNG ya da WebP yükleyin" yazıyor.
7. Ekranı yan çevirin, yazı boyutunu büyütün, klavyeyi açın. → Düğmeler ve alanlar erişilebilir kalıyor.

## Asistan (kurulum `docs/YONETICI.md`; `npm run asistan -- ornek-kafe ac`)

1. Masaya katılın, Servo'ya dokunun. → Sohbet paneli açılıyor; "yapay zekâ, yanılabilir" yazıyor.
2. iPhone ve Android'de yazı alanına dokunun. → Klavye açılınca alan ve "Sor" düğmesi görünür kalıyor.
3. Hazır sorulardan birine dokunun. → Kısa cevap ve ürün kartları geliyor; karttaki "+" ürün penceresini açıyor.
4. Asistan servisini kapatıp sorun. → "Şu an yanıt veremiyorum"; menü ve sipariş çalışıyor.

## Yazıcı (`docs/YAZICI.md`)

1. `python kopru/kopru.py --deneme`. → Fiş çıkıyor, Türkçe harfler doğru, kesici çalışıyor.
2. Köprüyü başlatın, bir siparişi kabul edin. → Tek fiş; panelde uyarı yok.
3. Kâğıdı çıkarıp sipariş kabul edin, 1 dakika sonra kâğıdı takın. → Fiş temiz basılıyor ("TEKRAR" yok), kaybolmuyor.
4. Yazıcıyı kapatın, sipariş kabul edin, 3 dakika bekleyin. → Panelde "Basılamayan fiş"; açınca basılıyor.
5. Basım sürerken yazıcının elektriğini kesin, açın. → Yeniden basılan fişte "TEKRAR OLABİLİR".
6. Kâğıt sorusuna yazıcının kaç saniyede yanıt verdiğine bakın (basım başına 5 saniyeden uzun bekliyorsa not edin).
7. Panelde "Basıldığı doğrulanamadı" çıkarsa yazıcıdaki kâğıda bakın. → Gerçekte ne olduğu not edilsin.
