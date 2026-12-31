// Yazıcı rotaları (SPEC 3.6): sahibin anahtarı, panelin uyarısı ve "yeniden bas", köprünün kuyruğu.
// Köprünün işletmesi yalnızca anahtarından türetilir.
const { red, yok, govde, bul, tek, tarih, personel, kendi } = require(`${__hooks}/servo.js`)
const { yaziciAcik, satirlar, fisYaz } = require(`${__hooks}/fis.js`)

const GECIKME = 2 * 60000 // bu süreyi geçen basılmamış fiş panelde uyarı olur
const ESKI = 30 * 60000 // bu süreyi geçen bekleyen fiş kendiliğinden basılmaz
const KILIT = 60000 // işi alan köprünün sahiplenme süresi; bir fişin basılmasından uzundur
const SURUM = 2 // köprünün beklediği sunucu sürümü (kopru.py SURUM); köprü yeni bir şey istediğinde ikisi birden artar
const BEKLEYEN = '(durum = "bekliyor" || durum = "hata")'
const yazi = (ms) => new Date(ms).toISOString().replace('T', ' ')
const iso = (r, alan) => r.getString(alan).replace(' ', 'T')

const acikOlmali = (app, p) => { if (!yaziciAcik(app, p.get('isletme'))) red('yazici_kapali') }
const yazicisi = (app, isletme) => tek(app, 'yazicilar', 'isletme = {:i}', { i: isletme })

const suresiDolanlar = (app, isletme) => {
  for (const f of bul(app, 'fis_isleri', `isletme = {:i} && ${BEKLEYEN} && olusturma < {:t}`, { i: isletme, t: yazi(Date.now() - ESKI) })) {
    f.set('durum', 'suresi_doldu')
    app.save(f)
  }
}

const anahtarYaz = (e, uret) => {
  const anahtar = uret ? $security.randomString(40) : ''
  e.app.runInTransaction((app) => {
    const p = personel(app, e)
    if (p.get('rol') !== 'sahip') throw new ForbiddenError()
    if (uret) acikOlmali(app, p)
    const y = yazicisi(app, p.get('isletme')) || new Record(app.findCollectionByNameOrId('yazicilar'), { isletme: p.get('isletme') })
    y.set('ozet', anahtar && $security.sha256(anahtar))
    y.set('son_gorulme', '')
    app.save(y)
  })
  return e.json(200, uret ? { anahtar } : {}) // anahtar yalnız burada, bir kez döner
}

const bilgi = (e) => {
  const p = personel(e.app, e)
  const i = p.get('isletme')
  const y = yazicisi(e.app, i)
  const acik = yaziciAcik(e.app, i)
  if (acik) suresiDolanlar(e.app, i)
  const liste = (filtre, degerler) => (acik ? bul(e.app, 'fis_isleri', filtre, { i, ...degerler }, 'olusturma') : []).map((f) => ({
    id: f.id, siparis: f.get('siparis'), tur: f.get('tur'), masa: JSON.parse(f.getString('icerik')).masa, olusturma: iso(f, 'olusturma'),
  }))
  return e.json(200, {
    anahtar: !!(y && y.getString('ozet')),
    son_gorulme: y ? iso(y, 'son_gorulme') : '',
    gecikenler: liste(`isletme = {:i} && ${BEKLEYEN} && olusturma < {:t}`, { t: yazi(Date.now() - GECIKME) }),
    // masa kapanınca liste kendiliğinden temizlenir
    dolanlar: liste('isletme = {:i} && durum = "suresi_doldu" && siparis.oturum.durum = "acik"', {}),
    dogrulanamayanlar: liste('isletme = {:i} && durum = "dogrulanamadi" && siparis.oturum.durum = "acik"', {}),
  })
}

// süresi dolan ya da doğrulanamayan fişi (iptal fişi dahil) aynı içerikle kuyruğa geri koyar
const fisiBas = (e) => {
  let f
  e.app.runInTransaction((app) => {
    const p = personel(app, e)
    f = kendi(app, p, 'fis_isleri', e.request.pathValue('id'))
    acikOlmali(app, p)
    if (!['suresi_doldu', 'dogrulanamadi'].includes(f.get('durum'))) red('fis_yok')
    f.set('durum', 'bekliyor')
    f.set('olusturma', yazi(Date.now()))
    app.save(f)
  })
  require(`${__hooks}/canli.js`)(e.app, f) // köprü aralığı beklemesin
  return e.json(200, {})
}

// Daha önce fiş çıktıysa yenisinde "TEKRAR" yazar. Basılmamış eski sipariş fişinin yerine geçer; bekleyen
// değişiklik fişi, mutfak neyin değiştiğini görsün diye, ancak hiç fiş çıkmadıysa silinir.
const yenidenBas = (e) => {
  e.app.runInTransaction((app) => {
    const p = personel(app, e)
    const s = kendi(app, p, 'siparisler', e.request.pathValue('id'))
    acikOlmali(app, p)
    if (s.get('durum') === 'yeni' || s.get('durum') === 'iptal') red('fis_yok')
    const isler = bul(app, 'fis_isleri', 'siparis = {:s}', { s: s.id })
    const basilmis = isler.some((f) => f.get('durum') === 'basildi')
    // silinen iş bir köprüye verilmiş ama basıldığı kaydedilmemişse, kâğıdı çıkmış olabilir
    let verildi = false
    for (const f of isler) {
      const d = f.get('durum')
      if (d === 'suresi_doldu' || d === 'dogrulanamadi' || (d !== 'basildi' && (!basilmis || f.get('tur') === 'siparis'))) {
        verildi = verildi || (!basilmis && f.getBool('verildi'))
        app.delete(f)
      }
    }
    fisYaz(app, s, 'siparis', satirlar(app, s), basilmis, verildi)
  })
  return e.json(200, {})
}

// --- köprü ---

const kopru = (app, e) => {
  const anahtar = e.request.header.get('X-Yazici')
  const y = anahtar && tek(app, 'yazicilar', 'ozet = {:o}', { o: $security.sha256(anahtar) })
  if (!y) throw new UnauthorizedError()
  const isletme = app.findRecordById('isletmeler', y.get('isletme'))
  if (!isletme.getBool('aktif') || !isletme.getBool('yazici_acik')) throw new UnauthorizedError()
  return y
}

const kimlik = (e) => {
  const k = e.request.header.get('X-Kopru')
  if (!k || k.length > 64) red('kopru')
  return k
}

const sahiplen = (app, y, k) => {
  y.set('kilit_kopru', k)
  y.set('kilit_bitis', k ? yazi(Date.now() + KILIT) : '')
  app.save(y)
}

const baskasinda = (y, k) => !!y.getString('kilit_kopru') && y.getString('kilit_kopru') !== k && tarih(y, 'kilit_bitis') > Date.now()

const bekleyenler = (app, isletme) =>
  app.findRecordsByFilter('fis_isleri', `isletme = {:i} && ${BEKLEYEN}`, 'olusturma', 50, 0, { i: isletme })

const isler = (e) => {
  let konu, liste, mesgul
  e.app.runInTransaction((app) => {
    const y = kopru(app, e)
    const k = kimlik(e)
    y.set('son_gorulme', yazi(Date.now()))
    suresiDolanlar(app, y.get('isletme'))
    konu = `servo/yazici/${y.id}`
    mesgul = baskasinda(y, k)
    liste = mesgul ? [] : bekleyenler(app, y.get('isletme'))
    if (liste.length) sahiplen(app, y, k)
    else app.save(y)
  })
  return e.json(200, {
    surum: SURUM, konu, mesgul,
    isler: liste.map((f) => ({ id: f.id, siparis: f.get('siparis'), tur: f.get('tur'), tekrar: f.getBool('tekrar'), icerik: JSON.parse(f.getString('icerik')) })),
  })
}

// aynı işaret tekrar gelebilir; basılmış iş bir daha değişmez. "basiliyor" ilk bayttan hemen önceki
// sahiplenmedir: yanıtı bu işin daha önce bir köprüye verilip verilmediğini söyler
const isaretle = (e) => {
  const { durum } = govde(e)
  if (!['basiliyor', 'basildi', 'hata', 'dogrulanamadi'].includes(durum)) red('durum')
  const yanit = {}
  e.app.runInTransaction((app) => {
    const y = kopru(app, e)
    const k = kimlik(e)
    let f
    try { f = app.findRecordById('fis_isleri', e.request.pathValue('id')) } catch (_) { yok() }
    if (f.get('isletme') !== y.get('isletme')) yok()
    if (durum === 'basiliyor') {
      yanit.bas = !baskasinda(y, k) && (f.get('durum') === 'bekliyor' || f.get('durum') === 'hata')
      if (!yanit.bas) return
      yanit.tekrar_olabilir = f.getBool('verildi')
      f.set('verildi', true)
      app.save(f)
      sahiplen(app, y, k)
      return
    }
    const simdiki = f.get('durum')
    if (simdiki === 'basildi' || (simdiki === 'suresi_doldu' && durum === 'hata') || (simdiki === 'dogrulanamadi' && durum !== 'basildi')) return
    f.set('durum', durum)
    f.set('deneme', f.getInt('deneme') + 1)
    if (durum === 'basildi') f.set('basim', yazi(Date.now()))
    app.save(f)
    // başaramayan ya da işi biten köprü bırakır; süren işte süre yenilenir
    if (y.getString('kilit_kopru') === k) sahiplen(app, y, durum === 'hata' || !bekleyenler(app, y.get('isletme')).length ? '' : k)
  })
  return e.json(200, yanit)
}

module.exports = {
  anahtarUret: (e) => anahtarYaz(e, true),
  anahtarSil: (e) => anahtarYaz(e, false),
  bilgi, yenidenBas, fisiBas, isler, isaretle,
}
