// İşletme ayrımı: bir kaydın bağlandığı her üst kayıt aynı işletmeden olmalı.
// isletme boşsa üst kayıttan yazılır; dolu ve farklıysa reddedilir; sonradan değiştirilemez.
// Kurallardan farklı olarak superuser yazımlarında da çalışır.
module.exports = (app, record) => {
  if (!record.isNew() && record.original().get('isletme') !== record.get('isletme')) {
    throw new BadRequestError('isletme değiştirilemez')
  }

  const ust = []
  for (const field of record.collection().fields) {
    if (field.type() !== 'relation' || field.name === 'isletme') continue
    const hedef = app.findCollectionByNameOrId(field.collectionId)
    if (!hedef.fields.getByName('isletme')) continue
    for (const id of record.getStringSlice(field.name)) if (id) ust.push([hedef, id])
  }
  if (record.collection().name === 'ceviriler' && record.get('kayit_turu')) {
    ust.push([record.get('kayit_turu'), record.get('kayit')])
  }

  for (const [tablo, id] of ust) {
    const isletme = app.findRecordById(tablo, id).get('isletme')
    if (!record.get('isletme')) record.set('isletme', isletme)
    else if (record.get('isletme') !== isletme) throw new BadRequestError('üst kayıt başka işletmeye ait')
  }
}
