/// <reference path="../pb_data/types.d.ts" />
// aktif = false olan işletmede personel ve müşteri hiçbir şeye erişemez; yönetici (superuser) erişir, veri durur.
// Her açık kurala koşul eklenir. Sonradan açılan her yeni kural bu koşulu kendisi taşımalıdır.
migrate((app) => {
  // createRule anında kaydın isletme alanı henüz boş olabilir; üst kayıt üzerinden bakılır.
  const USTTEN = {
    kategoriler: 'isletme', urunler: 'kategori.isletme', secenek_gruplari: 'urun.isletme',
    secenekler: 'grup.isletme', ceviriler: 'isletme', siparisler: 'misafir.isletme',
    siparis_kalemleri: 'siparis.isletme', kalem_secenekleri: 'siparis_kalemi.isletme',
  }
  for (const tablo of [
    'isletmeler', 'personel', 'masalar', 'kategoriler', 'urunler', 'secenek_gruplari', 'secenekler', 'ceviriler',
    'masa_oturumlari', 'misafirler', 'odeme_isaretleri', 'cagrilar', 'siparisler', 'siparis_kalemleri', 'kalem_secenekleri',
  ]) {
    const collection = app.findCollectionByNameOrId(tablo)
    const mevcut = tablo === 'isletmeler' ? 'aktif = true' : 'isletme.aktif = true'
    for (const kural of ['listRule', 'viewRule', 'createRule', 'updateRule', 'deleteRule']) {
      if (collection[kural] === null || collection[kural] === undefined) continue
      let kosul = mevcut
      if (kural === 'createRule') {
        if (!USTTEN[tablo]) throw new Error(`${tablo}: createRule için işletme yolu tanımlı değil`)
        kosul = `${USTTEN[tablo]}.aktif = true`
      }
      collection[kural] = `(${collection[kural]}) && ${kosul}`
    }
    app.save(collection)
  }
}, (app) => {
  for (const collection of app.findAllCollections('base')) {
    for (const kural of ['listRule', 'viewRule', 'createRule', 'updateRule', 'deleteRule']) {
      if (!collection[kural]) continue
      collection[kural] = String(collection[kural]).replace(/^\(([\s\S]*)\) && [a-z_.]*aktif = true$/, '$1')
    }
    app.save(collection)
  }
})
