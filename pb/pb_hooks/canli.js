// Boş "bir şey değişti" haberi. Konu adı yalnızca QR sahibinin ya da personelin bildiği kayıt kimliğidir;
// haber veri taşımaz, telefon veriyi kurallı yoldan yeniden sorar.
const masasi = (app, r) => {
  const tablo = r.collection().name
  if (tablo === 'siparisler') return app.findRecordById('masa_oturumlari', r.get('oturum')).get('masa')
  if (tablo === 'siparis_kalemleri') return masasi(app, app.findRecordById('siparisler', r.get('siparis')))
  if (tablo === 'misafirler' || tablo === 'odeme_isaretleri') return app.findRecordById('masa_oturumlari', r.get('oturum')).get('masa')
  return r.get('masa')
}

module.exports = (app, r) => {
  let konu
  try {
    if (r.collection().name === 'fis_isleri') {
      // köprünün konusu kayıt kimliğidir; işletme kimliği müşteriye açık olduğu için kullanılmaz
      konu = `servo/yazici/${app.findFirstRecordByData('yazicilar', 'isletme', r.get('isletme')).id}`
    } else konu = r.collection().name === 'urunler' ? `servo/isletme/${r.get('isletme')}` : `servo/masa/${masasi(app, r)}`
  } catch (_) {
    return // üst kayıt da silinmiş
  }
  const haber = new SubscriptionMessage({ name: konu, data: '{}' })
  const aboneler = $app.subscriptionsBroker().clients()
  for (const id in aboneler) {
    if (aboneler[id].hasSubscription(konu)) aboneler[id].send(haber)
  }
}
