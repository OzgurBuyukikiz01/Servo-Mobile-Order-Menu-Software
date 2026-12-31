/// <reference path="../pb_data/types.d.ts" />
// Kayıt işlemi tamamlandıktan sonra ilgili masaya (ürünse işletmeye) haber verir (canli.js).
for (const kanca of [onRecordAfterCreateSuccess, onRecordAfterUpdateSuccess, onRecordAfterDeleteSuccess]) {
  kanca((e) => {
    require(`${__hooks}/canli.js`)(e.app, e.record)
    e.next()
  }, 'masa_oturumlari', 'cagrilar', 'siparisler', 'siparis_kalemleri', 'urunler', 'misafirler', 'odeme_isaretleri')
}

// köprüye yalnız yeni iş haber verilir
onRecordAfterCreateSuccess((e) => {
  require(`${__hooks}/canli.js`)(e.app, e.record)
  e.next()
}, 'fis_isleri')
