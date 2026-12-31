/// <reference path="../pb_data/types.d.ts" />
// SPEC 3.6: fiş yazıcısı. İşletmede iki ayar, yazıcı anahtarının özeti ve basılacaklar kuyruğu.
const EK = ' && @request.body.yazici_acik:isset = false'

migrate((app) => {
  const isletmeler = app.findCollectionByNameOrId('isletmeler')
  isletmeler.fields.add(new BoolField({ name: 'yazici_acik' })) // ücretli ek: yalnız yönetici açar
  isletmeler.fields.add(new BoolField({ name: 'yalniz_fis' })) // sahip yazar
  isletmeler.updateRule += EK
  app.save(isletmeler)

  const iliski = (name, hedef) => ({
    name, type: 'relation', maxSelect: 1, required: true, cascadeDelete: true,
    collectionId: app.findCollectionByNameOrId(hedef).id,
  })
  // kurallar boş: yalnızca sunucu okur ve yazar
  app.save(new Collection({
    type: 'base',
    name: 'yazicilar',
    fields: [
      iliski('isletme', 'isletmeler'),
      { name: 'ozet', type: 'text', max: 64 }, // boş: anahtar iptal edilmiş
      { name: 'son_gorulme', type: 'date' },
    ],
    indexes: ['CREATE UNIQUE INDEX idx_yazicilar_isletme ON yazicilar (isletme)'],
  }))
  app.save(new Collection({
    type: 'base',
    name: 'fis_isleri',
    fields: [
      iliski('isletme', 'isletmeler'), iliski('siparis', 'siparisler'),
      { name: 'tur', type: 'select', maxSelect: 1, required: true, values: ['siparis', 'degisiklik', 'iptal'] },
      { name: 'icerik', type: 'json', required: true },
      { name: 'durum', type: 'select', maxSelect: 1, required: true, values: ['bekliyor', 'basildi', 'hata'] },
      { name: 'tekrar', type: 'bool' },
      { name: 'deneme', type: 'number', onlyInt: true, min: 0 },
      { name: 'olusturma', type: 'date', required: true },
      { name: 'basim', type: 'date' },
    ],
    indexes: ['CREATE INDEX idx_fis_isleri ON fis_isleri (isletme, durum, olusturma)'],
  }))
}, (app) => {
  app.delete(app.findCollectionByNameOrId('fis_isleri'))
  app.delete(app.findCollectionByNameOrId('yazicilar'))
  const isletmeler = app.findCollectionByNameOrId('isletmeler')
  isletmeler.updateRule = String(isletmeler.updateRule).replace(EK, '')
  isletmeler.fields.removeByName('yazici_acik')
  isletmeler.fields.removeByName('yalniz_fis')
  app.save(isletmeler)
})
