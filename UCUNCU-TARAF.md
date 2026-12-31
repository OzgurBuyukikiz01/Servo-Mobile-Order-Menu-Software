# Üçüncü taraf bileşenler / Third-party components

Servo'nun kendi kodu MIT lisanslıdır (`LICENSE`). Aşağıdakiler kendi lisanslarıyla gelir. Sürümler `package-lock.json`, `assistant/requirements.txt`, `kopru/requirements.txt` ve `pb/download.mjs` içinde sabittir; lisanslar 24 Aralık 2026'da paketlerin kendi kayıtlarından okundu.

## Çalışan üründe

| Bileşen | Sürüm | Lisans | Nerede |
| --- | --- | --- | --- |
| PocketBase | 0.43.1 | MIT | Sunucu; kurulumda resmi adresinden iner, depoda yoktur |
| PocketBase JS SDK | 0.29.0 | MIT | Web arayüzü ve komutlar |
| React, React DOM / scheduler | 19.3.1 / 0.28.0 | MIT | Web arayüzü |
| qrcode-generator | 2.0.4 | MIT | QR sayfası |
| FastAPI | 0.162.5 | MIT | Asistan |
| Uvicorn, Starlette, click, idna | 0.54.0, 1.7.0, 8.5.1, 3.22 | BSD-3-Clause | Asistan |
| pydantic, pydantic_core, annotated-types, annotated-doc, anyio, exceptiongroup, h11, typing-inspection | `requirements.txt` | MIT | Asistan |
| opentelemetry-api | 1.46.2 | Apache-2.0 | Asistan |
| typing_extensions | 4.16.0 | PSF-2.0 | Asistan |
| Pillow | 12.2.0 | MIT-CMU | Yazıcı köprüsü |

"QR Code", DENSO WAVE INCORPORATED'ın tescilli markasıdır.

## Yalnız geliştirmede

| Bileşen | Lisans |
| --- | --- |
| TypeScript, Playwright | Apache-2.0 |
| Vite, @vitejs/plugin-react, tip paketleri | MIT |
| lightningcss (Vite ile gelir) | MPL-2.0 |
| picocolors / source-map-js | ISC / BSD-3-Clause |

## Yazı tipi

Onest (`web/src/fonts/`, `kopru/fontlar/`): SIL Open Font License 1.1, "Copyright 2021 The Onest Project Authors". Lisans metni yazı tipinin yanındadır (`OFL.txt`). MIT ürünle birlikte dağıtılabilir; yazı tipinin kendisi OFL kalır ve tek başına satılamaz.

## Görseller ve simgeler

**Menü ve maskot görselleri MIT kapsamında değildir.** FLUX 3 Image Klein ile üretildiler (Black Forest Labs, FLUX Kommunity License) ve üretildikleri modelin şartlarına tabidirler. Modelin kendisi bu depoda yoktur. Görselleri kullanmadan ya da dağıtmadan önce güncel şartlara bakın: https://bfl.ai/models/flux-3-image-klein

| Varlık | Kaynak | Lisans |
| --- | --- | --- |
| Servo maskotu: `web/src/servo/*.webp` (13 dosya) | FLUX 3 Image Klein | FLUX Kommunity License'ın şartları; MIT değil |
| Maskotun göründüğü ekran görüntüleri: `docs/denemeler/` | Projenin kendi ekranları | Ekran MIT; içindeki maskot yukarıdaki gibi |
| Maskotsuz ekran görüntüleri | Projenin kendi ekranları | MIT |
| Maskot işaretleri (`web/src/servo/Isaretler.tsx`) | Projede yazılmış SVG | MIT |
| Bayraklar: `web/src/locales/tr.svg`, `en.svg` | Projede, resmî oranlardan basit geometriyle çizildi (Türk Bayrağı Kanunu; ABD Executive Order 10834) | MIT |
| Örnek menü ve işletmeler (`pb/seed.mjs`, `docs/ornek-menu/`, `assistant/eval/`) | Uydurma; fotoğraf içermez | MIT |

Maskot dosyalarındaki C2PA kaydı dosyaları Claude'un işleyip verdiğini söyler; özgün üretici bilgisi proje sahibinin beyanıdır.

Depoda kaynağı bilinmeyen varlık kalmadı.
