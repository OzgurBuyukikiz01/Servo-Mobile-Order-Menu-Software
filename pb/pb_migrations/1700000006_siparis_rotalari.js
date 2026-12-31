/// <reference path="../pb_data/types.d.ts" />
// Sipariş artık tek işlemde /api/servo/siparis rotasıyla yazılır (yarım sipariş kalmasın, seçenek kuralları
// tek yerde). Müşterinin koleksiyona doğrudan yazması kapanır.
migrate((app) => {
  for (const tablo of ['siparisler', 'siparis_kalemleri', 'kalem_secenekleri']) {
    const collection = app.findCollectionByNameOrId(tablo)
    collection.createRule = null
    app.save(collection)
  }
}, (app) => {
  // 1700000001 kuralları, 1700000002'nin kapalı işletme koşuluyla (pb/tests/migration.test.mjs karşılaştırır)
  const misafir = (yol) => `@request.headers.x_misafir != "" && ${yol}misafir_anahtari = @request.headers.x_misafir`
  const acik = (kural, yol) => `(${kural}) && ${yol}.aktif = true`
  const eski = {
    siparisler: acik(`${misafir('misafir.')} && misafir.oturum = oturum && oturum.durum = "acik"` +
      ` && durum = "yeni" && @request.body.degisiklik_istegi:isset = false`, 'misafir.isletme'),
    siparis_kalemleri: acik(`${misafir('siparis.misafir.')} && siparis.oturum.durum = "acik" && siparis.durum = "yeni"` +
      ` && urun.isletme = siparis.isletme && urun.aktif = true && urun.tukendi = false` +
      ` && @request.body.paylasanlar:isset = false`, 'siparis.isletme'),
    kalem_secenekleri: acik(`${misafir('siparis_kalemi.siparis.misafir.')} && siparis_kalemi.siparis.oturum.durum = "acik"` +
      ` && siparis_kalemi.siparis.durum = "yeni" && secenek.grup.urun = siparis_kalemi.urun`, 'siparis_kalemi.isletme'),
  }
  for (const [tablo, kural] of Object.entries(eski)) {
    const collection = app.findCollectionByNameOrId(tablo)
    collection.createRule = kural
    app.save(collection)
  }
})
