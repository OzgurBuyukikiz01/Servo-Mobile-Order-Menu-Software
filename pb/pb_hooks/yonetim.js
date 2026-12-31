// İşletme yönetimi rotaları: davet, ekip, satış özeti. Menü ve ayarlar koleksiyon kurallarıyla yazılır.
// İşletme her zaman oturumdan ya da davet kaydından türetilir.
const { red, yok, govde, bul, tek, ekle, tarih, personel, kendi, hizmette } = require(`${__hooks}/servo.js`)
const { baslangiclar, ozetle } = require(`${__hooks}/ozet.js`)

const DAVET_SURESI = 72 * 60 * 60 * 1000
const tarihYaz = (ms) => new Date(ms).toISOString().replace('T', ' ')

const sahip = (app, e) => {
  const p = personel(app, e)
  if (p.get('rol') !== 'sahip') throw new ForbiddenError()
  return p
}

// süresi dolan davet saklanmaz: yeni davet üretilirken (kendi işletmesi) ve her gece (hepsi) silinir
const davetTemizle = (app, isletme) => {
  const [filtre, degerler] = isletme ? ['isletme = {:i} && ', { i: isletme }] : ['', {}]
  for (const d of bul(app, 'personel_davetleri', `${filtre}son_gecerlilik < {:s}`, { ...degerler, s: tarihYaz(Date.now()) })) app.delete(d)
}

const davet = (e) => {
  const p = sahip(e.app, e)
  davetTemizle(e.app, p.get('isletme'))
  const son = Date.now() + DAVET_SURESI
  const d = ekle(e.app, 'personel_davetleri', { isletme: p.get('isletme'), olusturan: p.id, son_gecerlilik: tarihYaz(son) })
  return e.json(200, { anahtar: d.getString('anahtar'), son_gecerlilik: new Date(son).toISOString() })
}

// kullanılmış (silinmiş), süresi dolmuş ve uydurma bağlantı ayırt edilmez: hepsi "yok"
const gecerliDavet = (app, anahtar) => {
  if (typeof anahtar !== 'string' || !anahtar) yok()
  let d
  try { d = app.findFirstRecordByData('personel_davetleri', 'anahtar', anahtar) } catch (_) { yok() }
  if (!(tarih(d, 'son_gecerlilik') > Date.now())) yok()
  hizmette(app, d.get('isletme'))
  return d
}

const davetBilgisi = (e) => {
  const d = gecerliDavet(e.app, govde(e).anahtar)
  return e.json(200, { isletme: e.app.findRecordById('isletmeler', d.get('isletme')).getString('ad') })
}

// hesap ve "bekliyor" personel kaydı tek işlemde açılır, davet silinir (tek kullanım)
const davetKatil = (e) => {
  const { anahtar, eposta, parola } = govde(e)
  e.app.runInTransaction((app) => {
    const d = gecerliDavet(app, anahtar)
    const adres = typeof eposta === 'string' ? eposta.trim().toLowerCase() : ''
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adres) || adres.length > 200) red('eposta')
    if (typeof parola !== 'string' || parola.length < 8 || parola.length > 70) red('parola')
    let var_ = true
    try { app.findAuthRecordByEmail('users', adres) } catch (_) { var_ = false }
    if (var_) red('eposta_kullaniliyor')
    const u = new Record(app.findCollectionByNameOrId('users'))
    u.setEmail(adres)
    u.setPassword(parola)
    app.save(u)
    ekle(app, 'personel', { isletme: d.get('isletme'), kullanici: u.id, rol: 'garson', durum: 'bekliyor' })
    app.delete(d)
  })
  return e.json(200, {})
}

const ekip = (e) => {
  const p = sahip(e.app, e)
  return e.json(200, {
    ekip: bul(e.app, 'personel', 'isletme = {:i}', { i: p.get('isletme') }).map((x) => ({
      id: x.id,
      eposta: e.app.findRecordById('users', x.get('kullanici')).getString('email'),
      rol: x.get('rol'),
      durum: x.get('durum'),
    })),
  })
}

// sahip yalnızca garsonu onaylar, reddeder, pasife alır ya da geri açar
const uyeDurum = (e) => {
  const yeni = govde(e).durum
  e.app.runInTransaction((app) => {
    const p = sahip(app, e)
    const uye = kendi(app, p, 'personel', e.request.pathValue('id'))
    if (uye.get('rol') !== 'garson') red('rol')
    if (yeni !== 'aktif' && yeni !== 'pasif') red('durum')
    // reddedilen başvurunun geçmişi yok: hesabı da silinir, e-posta yeniden kullanılabilir
    if (uye.get('durum') === 'bekliyor' && yeni === 'pasif') {
      const hesap = app.findRecordById('users', uye.get('kullanici'))
      app.delete(uye)
      app.delete(hesap)
      return
    }
    uye.set('durum', yeni)
    app.save(uye)
  })
  return e.json(200, {})
}

// shortcut: kalem başına sorgu; bir kafenin haftalık hacmi için yeterli, yavaşlarsa tek SQL'e çevrilir
const ozet = (e) => {
  const p = sahip(e.app, e)
  const simdi = Date.now()
  const siparisler = bul(e.app, 'siparisler', 'isletme = {:i} && durum != "iptal" && olusturma >= {:t}',
    { i: p.get('isletme'), t: tarihYaz(baslangiclar(simdi).hafta) })
  const kalemler = []
  for (const s of siparisler) {
    for (const k of bul(e.app, 'siparis_kalemleri', 'siparis = {:s}', { s: s.id })) {
      const farklar = bul(e.app, 'kalem_secenekleri', 'siparis_kalemi = {:k}', { k: k.id })
      kalemler.push({
        zaman: tarih(s, 'olusturma'),
        siparis: s.id,
        urun: k.get('urun'),
        ad: e.app.findRecordById('urunler', k.get('urun')).getString('ad'),
        adet: k.getInt('adet'),
        birim_kurus: farklar.reduce((t, x) => t + x.getInt('fiyat_farki_kurus'), k.getInt('birim_fiyat_kurus')),
      })
    }
  }
  return e.json(200, ozetle(kalemler, simdi))
}

module.exports = { davetTemizle, davet, davetBilgisi, davetKatil, ekip, uyeDurum, ozet }
