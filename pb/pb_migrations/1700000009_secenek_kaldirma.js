/// <reference path="../pb_data/types.d.ts" />
// Sipariş edilmiş seçenek silinemez (kalem_secenekleri ona bağlı); sahip onu menüden "kaldırır".
const TABLOLAR = ['secenek_gruplari', 'secenekler']

migrate((app) => {
  for (const tablo of TABLOLAR) {
    const collection = app.findCollectionByNameOrId(tablo)
    collection.fields.add(new BoolField({ name: 'kaldirildi' }))
    app.save(collection)
  }
}, (app) => {
  for (const tablo of TABLOLAR) {
    const collection = app.findCollectionByNameOrId(tablo)
    collection.fields.removeByName('kaldirildi')
    app.save(collection)
  }
})
