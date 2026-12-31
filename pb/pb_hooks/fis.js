// Fiş içeriği ve kuyruğa yazma (SPEC 3.6). Sipariş değişikliğiyle aynı işlemde çağrılır. Fiyat taşınmaz.
const bul = (app, tablo, filtre, degerler) => app.findRecordsByFilter(tablo, filtre, '', 0, 0, degerler)
const simdi = () => new Date().toISOString().replace('T', ' ')
const yaziciAcik = (app, isletme) => app.findRecordById('isletmeler', isletme).getBool('yazici_acik')

const satirlar = (app, s) => bul(app, 'siparis_kalemleri', 'siparis = {:s}', { s: s.id }).map((k) => ({
  id: k.id,
  ad: app.findRecordById('urunler', k.get('urun')).getString('ad'),
  adet: k.getInt('adet'),
  secenekler: bul(app, 'kalem_secenekleri', 'siparis_kalemi = {:k}', { k: k.id })
    .map((x) => app.findRecordById('secenekler', x.get('secenek')).getString('ad')),
  not: k.getString('not'),
}))

// yalnız değişen satırlar, eski ve yeni adetle; kaldırılan satırın yeni adedi 0
const fark = (eski, yeni) => eski
  .map((e) => {
    const y = yeni.find((x) => x.id === e.id) || { adet: 0, not: e.not }
    if (y.adet === e.adet && y.not === e.not) return null
    return { id: e.id, ad: e.ad, secenekler: e.secenekler, eski_adet: e.adet, adet: y.adet, not: y.not, not_silindi: !!e.not && !y.not }
  })
  .filter(Boolean)

const fisYaz = (app, s, tur, kalemler, tekrar, verildi) => {
  if (!yaziciAcik(app, s.get('isletme')) || !kalemler.length) return
  const oturum = app.findRecordById('masa_oturumlari', s.get('oturum'))
  app.save(new Record(app.findCollectionByNameOrId('fis_isleri'), {
    isletme: s.get('isletme'),
    siparis: s.id,
    tur,
    durum: 'bekliyor',
    tekrar: !!tekrar,
    verildi: !!verildi,
    olusturma: simdi(),
    icerik: {
      masa: app.findRecordById('masalar', oturum.get('masa')).getString('ad'),
      takma_ad: app.findRecordById('misafirler', s.get('misafir')).getString('takma_ad'),
      zaman: s.getString('olusturma').replace(' ', 'T'),
      kalemler: kalemler.map(({ id, ...k }) => k),
    },
  }))
}

module.exports = { yaziciAcik, satirlar, fark, fisYaz }
