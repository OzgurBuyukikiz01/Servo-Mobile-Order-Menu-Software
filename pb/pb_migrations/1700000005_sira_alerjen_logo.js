/// <reference path="../pb_data/types.d.ts" />
// SPEC: alerjenler sabit listeden seçilir; ürün, grup ve seçeneklerin sırası; logo küçük resmi.
// Alan türü json -> select olduğu için eski alerjen değerleri taşınmaz (yalnızca örnek veri vardı).
migrate((app) => {
  const ANAHTARLAR = [
    'gluten', 'kabuklular', 'yumurta', 'balik', 'yerfistigi', 'soya', 'sut',
    'sert_kabuklu', 'kereviz', 'hardal', 'susam', 'sulfit', 'aci_bakla', 'yumusakca',
  ]
  const sira = () => new NumberField({ name: 'sira', onlyInt: true })
  const urunler = app.findCollectionByNameOrId('urunler')
  urunler.fields.removeByName('alerjenler')
  app.save(urunler)
  urunler.fields.add(new SelectField({ name: 'alerjenler', values: ANAHTARLAR, maxSelect: ANAHTARLAR.length }))
  urunler.fields.add(sira())
  app.save(urunler)
  for (const tablo of ['secenek_gruplari', 'secenekler']) {
    const collection = app.findCollectionByNameOrId(tablo)
    collection.fields.add(sira())
    app.save(collection)
  }
  const isletmeler = app.findCollectionByNameOrId('isletmeler')
  isletmeler.fields.getByName('logo').thumbs = ['0x96']
  app.save(isletmeler)
}, (app) => {
  const urunler = app.findCollectionByNameOrId('urunler')
  urunler.fields.removeByName('alerjenler')
  urunler.fields.removeByName('sira')
  app.save(urunler)
  urunler.fields.add(new JSONField({ name: 'alerjenler', maxSize: 100000 }))
  app.save(urunler)
  for (const tablo of ['secenek_gruplari', 'secenekler']) {
    const collection = app.findCollectionByNameOrId(tablo)
    collection.fields.removeByName('sira')
    app.save(collection)
  }
  const isletmeler = app.findCollectionByNameOrId('isletmeler')
  isletmeler.fields.getByName('logo').thumbs = []
  app.save(isletmeler)
})
