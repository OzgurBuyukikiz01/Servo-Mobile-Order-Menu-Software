/// <reference path="../pb_data/types.d.ts" />
// SPEC 5: bölme yöntemi masada saklanır; personel adsız kişi ekler; ortak kalem adet adet atanır.
// birim_paylari: her adet için o adedi bölüşen kişiler ([[a,b],[c]]); boş adet ısmarlayanındır.
const tasi = (app, kaynak, hedef, cevir) => {
  const satirlar = arrayOf(new DynamicModel({ id: '', adet: 0, deger: '' }))
  app.db().newQuery(`SELECT id, adet, ${kaynak} AS deger FROM siparis_kalemleri`).all(satirlar)
  for (const s of satirlar) {
    let liste = []
    try { liste = JSON.parse(s.deger || '[]') || [] } catch (_) { /* boş say */ }
    if (!liste.length) continue
    app.db().newQuery(`UPDATE siparis_kalemleri SET ${hedef} = {:v} WHERE id = {:id}`)
      .bind({ v: JSON.stringify(cevir(liste, s.adet)), id: s.id }).execute()
  }
}

migrate((app) => {
  const misafirler = app.findCollectionByNameOrId('misafirler')
  misafirler.fields.add(new BoolField({ name: 'adsiz' }))
  app.save(misafirler)

  const oturumlar = app.findCollectionByNameOrId('masa_oturumlari')
  oturumlar.fields.add(new SelectField({ name: 'yontem', maxSelect: 1, values: ['kendi', 'esit'] }))
  app.save(oturumlar)

  const kalemler = app.findCollectionByNameOrId('siparis_kalemleri')
  kalemler.fields.add(new JSONField({ name: 'birim_paylari', maxSize: 100000 }))
  app.save(kalemler)
  tasi(app, 'paylasanlar', 'birim_paylari', (liste, adet) => Array.from({ length: adet }, () => liste))
  kalemler.fields.removeByName('paylasanlar')
  app.save(kalemler)
}, (app) => {
  const kalemler = app.findCollectionByNameOrId('siparis_kalemleri')
  kalemler.fields.add(new RelationField({
    name: 'paylasanlar', maxSelect: 20, collectionId: app.findCollectionByNameOrId('misafirler').id,
  }))
  app.save(kalemler)
  // eski biçim adet ayırmıyordu: herhangi bir adette adı geçen herkes
  tasi(app, 'birim_paylari', 'paylasanlar', (liste) => [...new Set(liste.reduce((t, x) => t.concat(x || []), []))].slice(0, 20))
  kalemler.fields.removeByName('birim_paylari')
  app.save(kalemler)

  for (const [tablo, alan] of [['masa_oturumlari', 'yontem'], ['misafirler', 'adsiz']]) {
    const collection = app.findCollectionByNameOrId(tablo)
    collection.fields.removeByName(alan)
    app.save(collection)
  }
})
