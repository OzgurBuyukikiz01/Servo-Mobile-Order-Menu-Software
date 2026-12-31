/// <reference path="../pb_data/types.d.ts" />
// SPEC 3.6: basımdan sonra yazıcı yanıt vermezse fiş "dogrulanamadi" olur; panelden yeniden basılır.
migrate((app) => {
  const isler = app.findCollectionByNameOrId('fis_isleri')
  isler.fields.getByName('durum').values = ['bekliyor', 'basildi', 'hata', 'suresi_doldu', 'dogrulanamadi']
  app.save(isler)
}, (app) => {
  app.db().newQuery("UPDATE fis_isleri SET durum = 'basildi' WHERE durum = 'dogrulanamadi'").execute()
  const isler = app.findCollectionByNameOrId('fis_isleri')
  isler.fields.getByName('durum').values = ['bekliyor', 'basildi', 'hata', 'suresi_doldu']
  app.save(isler)
})
