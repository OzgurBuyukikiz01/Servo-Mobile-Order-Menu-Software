/// <reference path="../pb_data/types.d.ts" />
// SPEC bölüm 7. Burada açılmayan her şey kilitlidir (yalnızca superuser).
// Boş başlık koşulu (!= "") şart: aksi halde eksik başlık, boş ilişkiyle eşleşebilir.
migrate((app) => {
  // oturumdaki kullanıcının, verilen işletmede aktif personel olması
  // shortcut: işletme, durum ve rol ayrı ?= koşulları; yalnızca personel.kullanici benzersizken güvenli.
  // Bir kullanıcıya birden çok işletme açılacaksa bu kurallar yeniden yazılmalı.
  const personel = (isletme) =>
    `@request.auth.id != "" && @request.auth.personel_via_kullanici.isletme ?= ${isletme}` +
    ` && @request.auth.personel_via_kullanici.durum ?= "aktif"`
  const sahip = (isletme) => `${personel(isletme)} && @request.auth.personel_via_kullanici.rol ?= "sahip"`
  const qr = (masalar) => `@request.headers.x_qr != "" && ${masalar}qr_anahtari ?= @request.headers.x_qr`
  // açık oturumdaki misafir; yol, kayıttan oturuma giden ilişki zinciri ("" = kaydın kendisi oturum)
  const misafir = (yol) =>
    `@request.headers.x_misafir != "" && ${yol}durum = "acik"` +
    ` && ${yol}misafirler_via_oturum.misafir_anahtari ?= @request.headers.x_misafir`
  const veya = (...kurallar) => kurallar.map((k) => `(${k})`).join(' || ')

  const ayarla = (tablo, kurallar) => {
    const collection = app.findCollectionByNameOrId(tablo)
    Object.assign(collection, kurallar)
    app.save(collection)
  }
  const oku = (kural) => ({ listRule: kural, viewRule: kural })

  ayarla('isletmeler', {
    ...oku(veya(personel('id'), qr('masalar_via_isletme.'))),
    updateRule: `${sahip('id')} && @request.body.ar_acik:isset = false` +
      ` && @request.body.aktif:isset = false && @request.body.kisa_ad:isset = false`,
  })

  ayarla('personel', {
    ...oku(personel('isletme')),
    updateRule: `${sahip('isletme')} && rol = "garson" && @request.body.rol:isset = false` +
      ` && @request.body.kullanici:isset = false`,
  })

  ayarla('masalar', oku(veya(personel('isletme'), qr(''))))

  const menuOku = veya(personel('isletme'), qr('isletme.masalar_via_isletme.'))
  const menu = (tablo, ustIsletme, musteriKosulu) => ayarla(tablo, {
    ...oku(musteriKosulu
      ? veya(personel('isletme'), `${qr('isletme.masalar_via_isletme.')} && ${musteriKosulu}`)
      : menuOku),
    createRule: sahip(ustIsletme),
    updateRule: sahip('isletme'),
    deleteRule: sahip('isletme'),
  })
  menu('kategoriler', 'isletme')
  menu('urunler', 'kategori.isletme', 'aktif = true')
  menu('secenek_gruplari', 'urun.isletme')
  menu('secenekler', 'grup.isletme')
  menu('ceviriler', 'isletme')

  ayarla('masa_oturumlari', oku(veya(personel('isletme'), misafir(''))))
  ayarla('misafirler', oku(veya(personel('isletme'), misafir('oturum.'))))
  ayarla('odeme_isaretleri', oku(veya(personel('isletme'), misafir('oturum.'))))
  ayarla('cagrilar', oku(personel('isletme')))

  // Sipariş yazımı: yalnızca kendi adına, açık oturumda, "yeni" durumunda.
  // Güncelleme ve silme aşama 2'de, durum geçişi testleriyle birlikte açılacak.
  const kendisi = (misafirYolu) =>
    `@request.headers.x_misafir != "" && ${misafirYolu}misafir_anahtari = @request.headers.x_misafir`

  ayarla('siparisler', {
    ...oku(veya(personel('isletme'), misafir('oturum.'))),
    createRule: `${kendisi('misafir.')} && misafir.oturum = oturum && oturum.durum = "acik"` +
      ` && durum = "yeni" && @request.body.degisiklik_istegi:isset = false`,
  })
  ayarla('siparis_kalemleri', {
    ...oku(veya(personel('isletme'), misafir('siparis.oturum.'))),
    createRule: `${kendisi('siparis.misafir.')} && siparis.oturum.durum = "acik" && siparis.durum = "yeni"` +
      ` && urun.isletme = siparis.isletme && urun.aktif = true && urun.tukendi = false` +
      ` && @request.body.paylasanlar:isset = false`,
  })
  ayarla('kalem_secenekleri', {
    ...oku(veya(personel('isletme'), misafir('siparis_kalemi.siparis.oturum.'))),
    createRule: `${kendisi('siparis_kalemi.siparis.misafir.')} && siparis_kalemi.siparis.oturum.durum = "acik"` +
      ` && siparis_kalemi.siparis.durum = "yeni" && secenek.grup.urun = siparis_kalemi.urun`,
  })
}, (app) => {
  for (const tablo of [
    'isletmeler', 'personel', 'masalar', 'kategoriler', 'urunler', 'secenek_gruplari', 'secenekler', 'ceviriler',
    'masa_oturumlari', 'misafirler', 'odeme_isaretleri', 'cagrilar', 'siparisler', 'siparis_kalemleri', 'kalem_secenekleri',
  ]) {
    const collection = app.findCollectionByNameOrId(tablo)
    Object.assign(collection, { listRule: null, viewRule: null, createRule: null, updateRule: null, deleteRule: null })
    app.save(collection)
  }
})
