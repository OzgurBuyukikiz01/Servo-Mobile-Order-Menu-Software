/// <reference path="../pb_data/types.d.ts" />
// SPEC 5: artan kuruşlar "ilk misafirlere" gider; katılma sırası kayıtlı olmalı.
migrate((app) => {
  const misafirler = app.findCollectionByNameOrId('misafirler')
  misafirler.fields.add(new AutodateField({ name: 'olusturma', onCreate: true }))
  app.save(misafirler)
}, (app) => {
  const misafirler = app.findCollectionByNameOrId('misafirler')
  misafirler.fields.removeByName('olusturma')
  app.save(misafirler)
})
