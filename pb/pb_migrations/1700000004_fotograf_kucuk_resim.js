/// <reference path="../pb_data/types.d.ts" />
// Menü kartındaki fotoğraf telefona tam boy inmesin.
migrate((app) => {
  const urunler = app.findCollectionByNameOrId('urunler')
  urunler.fields.getByName('fotograf').thumbs = ['240x240']
  app.save(urunler)
}, (app) => {
  const urunler = app.findCollectionByNameOrId('urunler')
  urunler.fields.getByName('fotograf').thumbs = []
  app.save(urunler)
})
