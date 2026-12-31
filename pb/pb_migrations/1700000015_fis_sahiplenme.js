/// <reference path="../pb_data/types.d.ts" />
// SPEC 3.6: bir köprünün basmak için sahiplendiği fiş işaretlenir; sonraki baskı "TEKRAR OLABİLİR" yazar.
migrate((app) => {
  const isler = app.findCollectionByNameOrId('fis_isleri')
  isler.fields.add(new BoolField({ name: 'verildi' }))
  app.save(isler)
}, (app) => {
  const isler = app.findCollectionByNameOrId('fis_isleri')
  isler.fields.removeByName('verildi')
  app.save(isler)
})
