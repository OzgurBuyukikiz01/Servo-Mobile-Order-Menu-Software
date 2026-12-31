/// <reference path="../pb_data/types.d.ts" />
// SPEC 3.1 ve 3.3: masayı kimin kapattığı (saklanan sepet için) ve komutla verilen parolayı değiştirme zorunluluğu.
const EK = ' && @request.body.parola_zorunlu:isset = false'

migrate((app) => {
  const oturumlar = app.findCollectionByNameOrId('masa_oturumlari')
  oturumlar.fields.add(new BoolField({ name: 'personel_kapatti' }))
  app.save(oturumlar)
  const personel = app.findCollectionByNameOrId('personel')
  personel.fields.add(new BoolField({ name: 'parola_zorunlu' }))
  personel.updateRule += EK
  app.save(personel)
}, (app) => {
  const personel = app.findCollectionByNameOrId('personel')
  personel.updateRule = String(personel.updateRule).replace(EK, '')
  personel.fields.removeByName('parola_zorunlu')
  app.save(personel)
  const oturumlar = app.findCollectionByNameOrId('masa_oturumlari')
  oturumlar.fields.removeByName('personel_kapatti')
  app.save(oturumlar)
})
