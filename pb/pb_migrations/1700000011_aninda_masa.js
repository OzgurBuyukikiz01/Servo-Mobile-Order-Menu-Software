/// <reference path="../pb_data/types.d.ts" />
// SPEC 3.2: masa onaysız açılır. Oturumda son hareket, misafirde cihaz özeti, yeniden açma beklemesi;
// "masa_ac" çağrı türü kalkar. İstek günlüğü IP tutmaz.
// Geri alma eski "masa_ac" kayıtlarını geri getirmez (silinirler).
const turler = (app, degerler) => {
  const cagrilar = app.findCollectionByNameOrId('cagrilar')
  cagrilar.fields.getByName('tur').values = degerler
  app.save(cagrilar)
}
const oturumlar = (app, zorunlu) => {
  const c = app.findCollectionByNameOrId('masa_oturumlari')
  c.fields.getByName('acan_personel').required = zorunlu
  app.save(c)
}
const ipGunlugu = (app, deger) => {
  const ayarlar = app.settings()
  ayarlar.logs.logIP = deger
  app.save(ayarlar)
}

migrate((app) => {
  const oturum = app.findCollectionByNameOrId('masa_oturumlari')
  oturum.fields.add(new DateField({ name: 'son_hareket' }))
  app.save(oturum)
  oturumlar(app, false)

  const misafirler = app.findCollectionByNameOrId('misafirler')
  misafirler.fields.add(new TextField({ name: 'cihaz', hidden: true, max: 64 }))
  app.save(misafirler)

  const iliski = (name, hedef) => ({
    name, type: 'relation', maxSelect: 1, required: true, cascadeDelete: true,
    collectionId: app.findCollectionByNameOrId(hedef).id,
  })
  // kurallar boş: yalnızca sunucu okur ve yazar
  app.save(new Collection({
    type: 'base',
    name: 'masa_beklemeleri',
    fields: [
      iliski('isletme', 'isletmeler'), iliski('masa', 'masalar'),
      { name: 'ozet', type: 'text', required: true, max: 64 },
      { name: 'kapanis', type: 'date', required: true },
    ],
    indexes: ['CREATE INDEX idx_masa_beklemeleri ON masa_beklemeleri (masa, ozet)'],
  }))

  app.db().newQuery("DELETE FROM cagrilar WHERE tur = 'masa_ac'").execute()
  turler(app, ['garson', 'hesap'])
  ipGunlugu(app, false)
}, (app) => {
  ipGunlugu(app, true)
  turler(app, ['masa_ac', 'garson', 'hesap'])
  app.delete(app.findCollectionByNameOrId('masa_beklemeleri'))
  for (const [tablo, alan] of [['misafirler', 'cihaz'], ['masa_oturumlari', 'son_hareket']]) {
    const c = app.findCollectionByNameOrId(tablo)
    c.fields.removeByName(alan)
    app.save(c)
  }
  oturumlar(app, true)
})
