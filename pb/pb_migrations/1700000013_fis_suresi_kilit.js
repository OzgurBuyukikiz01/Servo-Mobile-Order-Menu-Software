/// <reference path="../pb_data/types.d.ts" />
// SPEC 3.6: 30 dakikayı geçen fiş "suresi_doldu" olur; anahtarı paylaşan köprülerden yalnız biri iş alır.
migrate((app) => {
  const isler = app.findCollectionByNameOrId('fis_isleri')
  isler.fields.getByName('durum').values = ['bekliyor', 'basildi', 'hata', 'suresi_doldu']
  app.save(isler)
  const yazicilar = app.findCollectionByNameOrId('yazicilar')
  yazicilar.fields.add(new TextField({ name: 'kilit_kopru', max: 64 }))
  yazicilar.fields.add(new DateField({ name: 'kilit_bitis' }))
  app.save(yazicilar)
}, (app) => {
  app.db().newQuery("UPDATE fis_isleri SET durum = 'hata' WHERE durum = 'suresi_doldu'").execute()
  const isler = app.findCollectionByNameOrId('fis_isleri')
  isler.fields.getByName('durum').values = ['bekliyor', 'basildi', 'hata']
  app.save(isler)
  const yazicilar = app.findCollectionByNameOrId('yazicilar')
  yazicilar.fields.removeByName('kilit_kopru')
  yazicilar.fields.removeByName('kilit_bitis')
  app.save(yazicilar)
})
