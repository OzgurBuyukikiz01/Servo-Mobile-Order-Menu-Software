# Servo kılavuzu

[README](../README.tr.md)'deki kurulumdan sonrası. [English](GUIDE.md)

Docker'da her `npm run` komutunun başına `docker compose exec servo` yazın; Linux'ta `docker`'dan önce `sudo` gerekebilir.

## `.env` içindeki parolalar

`.env` içindeki parolayı sonradan değiştirirseniz:

- `SEED_PASSWORD`: mevcut hesaplar **değişmez**; yalnız örnek veri ilk yüklenirken kullanılır. Parolayı panelden değiştirin ya da `npm run parola -- ornek-kafe sahip@ornek-kafe.test` çalıştırın.
- `PB_SUPERUSER_PASSWORD`: bir sonraki `docker compose up -d` ile (Docker'sız: `npm run setup`) geçerli olur. `PB_SUPERUSER_EMAIL` değişirse ikinci bir yönetici açılır ve **eskisi çalışmaya devam eder**; onu `/_/` adresinden silin.

## Kendi işletmeniz

[YONETICI.md](YONETICI.md) adımlarını izleyin: işletmeyi açma, menüyü CSV dosyasından yükleme ([örnek](ornek-menu/menu.csv)), sahibi oluşturma, QR kodlarını yazdırma, hizmete açma.

## Telefondan açma

Telefon bilgisayarla aynı ağda olmalıdır.

1. Servo'nun ağdan bağlantı kabul etmesini sağlayın. Docker: `.env` içinde `SERVO_DINLE=0.0.0.0` yazıp `docker compose up -d` komutunu yeniden çalıştırın. Docker'sız: Servo'yu durdurup `npm run pb -- --http=0.0.0.0:8090` ile başlatın.
2. Bilgisayarın yerel adresini bulun (Windows'ta `ipconfig`, Linux'ta `ip addr`, macOS'te `ipconfig getifaddr en0`).
3. QR sayfasını üretin: `npm run qr -- ornek-kafe http://<adres>:8090`. Sayfa `cikti` klasörüne yazılır. Docker'da: `docker compose exec servo npm run qr -- ornek-kafe http://<adres>:8090`, sonra `docker compose cp servo:/app/cikti ./cikti`.
4. Sayfayı bilgisayarda açıp kodu telefonla okutun. Güvenlik duvarı sorarsa izin verin.

Telefonda açılmıyorsa:

- Telefon bilgisayarla aynı Wi-Fi'da olmalı, mobil veride değil.
- Misafir ağları cihazları genellikle birbirinden ayırır; ana ağı kullanın.
- Telefondaki ve bilgisayardaki VPN'i kapatın.
- Tarayıcıya yerel ağ izni verin (iPhone: Ayarlar → Gizlilik ve Güvenlik → Yerel Ağ).
- Servo'nun `0.0.0.0` ile başlatıldığını (1. adım) ve adresin `127.0.0.1` değil bilgisayarın adresi olduğunu denetleyin.

Bunu yalnız güvendiğiniz bir ağda yapın: trafik şifresizdir ve yönetici paneli (`/_/`) de erişilir olur. İnternete açarken Servo'yu HTTPS sunan bir ters vekilin arkasına koyun ve `/_/` adresini dışarıya kapatın.

## Asistan (isteğe bağlı)

Asistan menüden ürün önerir. Yalnız menüyü okur; sipariş veremez, hiçbir şeyi değiştiremez. Alerji soruları modele gitmez. Varsayılan olarak kapalıdır.

OpenAI uyumlu arayüz sunan her hizmetle çalışır:

1. `assistant/.env.example` dosyasını `assistant/.env` olarak kopyalayın. Her ayarın açıklaması dosyanın içindedir.
   - **Yerel model** (ör. LM Studio): `ASISTAN_ADRES=http://127.0.0.1:1234/v1` ve model adını yazın, anahtarı boş bırakın. Docker'da `http://host.docker.internal:1234/v1` yazın ve LM Studio'yu ağdan erişime açın.
   - **Ücretli sağlayıcı:** sağlayıcının adresini, model adını ve anahtarını yazın. Menü ve müşterilerin soruları o sağlayıcıya gönderilir, ücretini siz ödersiniz.
2. `ASISTAN_GIZLI` için en az 16 karakterlik rastgele bir değer yazın.
3. Servisi başlatın. Docker: `docker compose --profile asistan up -d`. Docker'sız kurulumda Python 3.10 ya da üstü gerekir:

   ```sh
   python -m venv assistant/.venv
   assistant/.venv/bin/python -m pip install -r assistant/requirements.txt
   assistant/.venv/bin/python assistant/servis.py
   ```

   Windows'ta yol `assistant/.venv/Scripts/python` olur. Açık bırakın ve Servo'yu yeniden başlatın.
4. İşletmede açın: `npm run asistan -- ornek-kafe ac`

Yerel bir Gemma modeliyle son ölçümde 50 olağan sorunun 44'ünde önerilen ürünler doğruydu ve gösterilen her cevap sorunun dilindeydi ([rapor](ASISTAN-OLCUM.md)). Asistan Docker'da henüz denenmedi. Başka modeller daha iyi ya da kötü sonuç verebilir.

## Fiş yazıcısı (isteğe bağlı)

Kafedeki bir bilgisayarda çalışan küçük bir Python programı (`kopru/`), mutfak fişlerini ağdaki ESC/POS yazıcıya basar. Docker kurulumunun parçası değildir. Kurulum: [docs/YAZICI.md](YAZICI.md). Yalnız sahte yazıcıyla denendi.

## Yedekleme

Her şey tek klasördedir: `pb/pb_data`, Docker'da `veri` birimi. Servo'yu durdurun, kopyalayın, yeniden başlatın:

```sh
docker compose stop
docker compose cp servo:/app/pb/pb_data ./servo-yedek
docker compose start
```

Docker'sız kurulumda `npm run pb`'yi durdurup `pb/pb_data` klasörünü kopyalayın. Geri yüklemek için Servo'yu durdurup klasörü yerine koyun. Yedekte hesaplar ve siparişler vardır; `.env` dosyasının bir kopyasıyla birlikte gizli tutun.

## Güncelleme

Önce yedek alın.

```sh
git pull
docker compose up -d --build
```

Docker'sız: `git pull`, `npm ci`, `npm run setup`, `npm run build`, sonra `npm run pb`'yi yeniden başlatın. Veritabanı değişiklikleri açılışta uygulanır. Asistanı Docker'la kullanıyorsanız `--profile asistan` ekleyin. Yazıcı kullanıyorsanız `kopru` klasörünü de aynı anda güncelleyin.

## Sık sorunlar

| Sorun | Çözüm |
| --- | --- |
| `eksik ayar: ...` ya da `eksik, .env.example ...` | O ayar `.env` içinde boş. |
| `Servo'ya ulaşılamadı` | Servo çalışmıyor. Önce `npm run pb`. |
| `Yönetici girişi olmadı` | `.env` içindeki yöneticiyi değiştirdiniz. `npm run setup` (Docker: `docker compose up -d`). |
| Sayfa boş ya da 404 | Web arayüzü derlenmemiş. `npm run build`, sonra yeniden başlatın. |
| 8090 portu kullanımda | Docker: `SERVO_PORT` değerini değiştirin. Docker'sız: `npm run pb -- --http=127.0.0.1:8091` ve `.env` içindeki `PB_URL` aynı adres olsun. |
| Telefon bağlanmıyor | [Telefondan açma](#telefondan-açma) bölümüne bakın. |
| `/panel` girişi olmuyor | Sistem yöneticisi değil, personel hesabı kullanın: [İki ayrı hesap](../README.tr.md#iki-ayrı-hesap). |
| "Bu işletme şu an hizmet vermiyor" | Açın: `npm run isletme -- ac <kısa ad>` |
| Asistan görünmüyor | `assistant/.env` dolu mu, Servo yeniden başlatıldı mı, `npm run asistan -- <kısa ad> ac` çalıştırıldı mı? |
