/// <reference path="../pb_data/types.d.ts" />
// SPEC 8: işletme bazında açma (yalnız yönetici) ve soru kaydının zamanı (günlük sınır, 30 günde silme).
const EK = ' && @request.body.asistan_acik:isset = false'
const INDEKS = 'CREATE INDEX idx_asistan_kayitlari ON asistan_kayitlari (isletme, olusturma)'

migrate((app) => {
  const isletmeler = app.findCollectionByNameOrId('isletmeler')
  isletmeler.fields.add(new BoolField({ name: 'asistan_acik' }))
  isletmeler.updateRule += EK
  app.save(isletmeler)
  const kayitlar = app.findCollectionByNameOrId('asistan_kayitlari')
  kayitlar.fields.add(new DateField({ name: 'olusturma' }))
  kayitlar.indexes = [...kayitlar.indexes, INDEKS]
  app.save(kayitlar)
}, (app) => {
  const kayitlar = app.findCollectionByNameOrId('asistan_kayitlari')
  kayitlar.indexes = kayitlar.indexes.filter((x) => !x.includes('idx_asistan_kayitlari'))
  kayitlar.fields.removeByName('olusturma')
  app.save(kayitlar)
  const isletmeler = app.findCollectionByNameOrId('isletmeler')
  isletmeler.updateRule = isletmeler.updateRule.replace(EK, '')
  isletmeler.fields.removeByName('asistan_acik')
  app.save(isletmeler)
})
