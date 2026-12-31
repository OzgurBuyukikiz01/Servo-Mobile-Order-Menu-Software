// Sipariş akışının rotaları. Rotalar koleksiyon kurallarını atlar: işletme ayrımı, kapalı işletme ve
// yetki burada denetlenir. İşletme her zaman QR anahtarından, misafir anahtarından ya da oturumdan türetilir.
const { gecisUygun, musteriDegisikligi } = require(`${__hooks}/siparis-kurallari.js`)
const { hesapla } = require(`${__hooks}/hesap.js`)
const { satirlar, fark, fisYaz } = require(`${__hooks}/fis.js`)

// SPEC 3.2: süreler (ms)
const BOS_MASA = 10 * 60000 // siparişsiz masa bu kadar hareketsiz kalınca kapanır
const HAREKETSIZ = 30 * 60000 // siparişli masa panelde işaretlenir
const BEKLEME = 5 * 60000 // kapatılan masayı aynı cihaz yeniden açamaz
// bot tavanları: normal kullanımda görünmez
const EN_COK_SIPARIS = 60 // oturum başına, son 60 saniyede (iptaller dahil)
const EN_COK_ACILIS = 30 // masa başına, müşterinin açtığı, son 10 dakikada
const EN_COK_MISAFIR = 20
const EN_COK_SATIR = 30
const CAGRI_TURLERI = ['garson', 'hesap']

const red = (kod) => { throw new BadRequestError(kod) }
const yok = () => { throw new NotFoundError() }
const tarih = (kayit, alan) => new Date(kayit.getString(alan).replace(' ', 'T')).getTime()
const gecmis = (ms) => new Date(Date.now() - ms).toISOString().replace('T', ' ')
const simdi = () => gecmis(0)

const govde = (e) => {
  try {
    const b = JSON.parse(toString(e.request.body) || '{}')
    if (b && typeof b === 'object') return b
  } catch (_) { /* aşağıda reddedilir */ }
  red('govde')
}

const bul = (app, tablo, filtre, degerler, sira) => app.findRecordsByFilter(tablo, filtre, sira || '', 0, 0, degerler)
const tek = (app, tablo, filtre, degerler) => bul(app, tablo, filtre, degerler)[0]
const kayit = (app, tablo, id) => {
  if (typeof id !== 'string' || !id) yok()
  try { return app.findRecordById(tablo, id) } catch (_) { yok() }
}
const ekle = (app, tablo, veri) => {
  const r = new Record(app.findCollectionByNameOrId(tablo), veri)
  app.save(r)
  return r
}
const hizmette = (app, isletme) => {
  if (!app.findRecordById('isletmeler', isletme).getBool('aktif')) yok()
}
const acikOturum = (app, masa) => tek(app, 'masa_oturumlari', 'masa = {:m} && durum = "acik"', { m: masa })

// --- kimlikler ---

const masaQr = (app, e) => {
  const qr = e.request.header.get('X-QR')
  if (!qr) yok()
  let masa
  try { masa = app.findFirstRecordByData('masalar', 'qr_anahtari', qr) } catch (_) { yok() }
  hizmette(app, masa.get('isletme'))
  return masa
}

// açık oturumdaki misafir; yoksa null
const misafirBul = (app, e) => {
  const anahtar = e.request.header.get('X-Misafir')
  if (!anahtar) return null
  let misafir
  try { misafir = app.findFirstRecordByData('misafirler', 'misafir_anahtari', anahtar) } catch (_) { return null }
  const oturum = app.findRecordById('masa_oturumlari', misafir.get('oturum'))
  if (oturum.get('durum') !== 'acik') return null
  hizmette(app, misafir.get('isletme'))
  return misafir
}

const personel = (app, e) => {
  if (!e.auth || e.auth.collection().name !== 'users') throw new UnauthorizedError()
  const p = tek(app, 'personel', 'kullanici = {:k} && durum = "aktif"', { k: e.auth.id })
  if (!p) throw new ForbiddenError()
  hizmette(app, p.get('isletme'))
  return p
}

// personelin kendi işletmesindeki kayıt; başkasınınki "yok"tur
const kendi = (app, p, tablo, id) => {
  const r = kayit(app, tablo, id)
  if (r.get('isletme') !== p.get('isletme')) yok()
  return r
}

// --- masa oturumu ---

const hareket = (o) => tarih(o, 'son_hareket') || tarih(o, 'acilis')
const dokun = (app, oturum) => {
  const o = app.findRecordById('masa_oturumlari', oturum)
  o.set('son_hareket', simdi())
  app.save(o)
}
const siparisiVar = (app, oturum) => !!tek(app, 'siparisler', 'oturum = {:o} && durum != "iptal"', { o: oturum })

const oturumYaz = (app, isletme, masa, acan) =>
  ekle(app, 'masa_oturumlari', { isletme, masa, durum: 'acik', acilis: simdi(), son_hareket: simdi(), acan_personel: acan })

// kapanınca bekleyen çağrılar düşer; personel kapattıysa masadaki cihazlar için bekleme başlar
const oturumKapat = (app, o, bekletilsin) => {
  o.set('durum', 'kapali')
  o.set('kapanis', simdi())
  o.set('personel_kapatti', bekletilsin) // telefondaki sepet bu durumda silinir
  app.save(o)
  for (const c of bul(app, 'cagrilar', 'oturum = {:o} && durum = "bekliyor"', { o: o.id })) {
    c.set('durum', 'dustu')
    app.save(c)
  }
  for (const m of bul(app, 'misafirler', 'oturum = {:o} && cihaz != ""', { o: o.id })) {
    if (bekletilsin) ekle(app, 'masa_beklemeleri', { isletme: o.get('isletme'), masa: o.get('masa'), ozet: m.getString('cihaz'), kapanis: simdi() })
    m.set('cihaz', '')
    app.save(m)
  }
}

// unutulan masa: iptal dışı siparişi olmayan ve hareketsiz kalan oturum kapanır (bekleme koymadan)
const bosKapat = (app, filtre, degerler) => {
  for (const o of bul(app, 'masa_oturumlari', `durum = "acik"${filtre || ''}`, degerler || {})) {
    if (hareket(o) > Date.now() - BOS_MASA || siparisiVar(app, o.id)) continue
    oturumKapat(app, o, false)
  }
}

// cihaz anahtarı tarayıcıda üretilir; sunucuda yalnızca özeti durur
const cihazOzeti = (e) => {
  const c = e.request.header.get('X-Cihaz')
  return /^[A-Za-z0-9_-]{20,100}$/.test(c) ? $security.sha256(c) : ''
}
const beklemeSaniyesi = (app, masa, ozet) => {
  if (!ozet) return 0
  const [son] = bul(app, 'masa_beklemeleri', 'masa = {:m} && ozet = {:o}', { m: masa, o: ozet }, '-kapanis')
  return son ? Math.max(0, Math.ceil((tarih(son, 'kapanis') + BEKLEME - Date.now()) / 1000)) : 0
}

// --- hesap ---

const birimPaylari = (k) => JSON.parse(k.getString('birim_paylari') || 'null') || []

const oturumHesabi = (app, o) => {
  const misafirler = bul(app, 'misafirler', 'oturum = {:o}', { o: o.id }, 'olusturma,id').map((m) => m.id)
  const siparisler = bul(app, 'siparisler', 'oturum = {:o}', { o: o.id }).map((s) => ({
    misafir: s.get('misafir'),
    durum: s.get('durum'),
    kalemler: bul(app, 'siparis_kalemleri', 'siparis = {:s}', { s: s.id }).map((k) => ({
      birim_fiyat_kurus: k.getInt('birim_fiyat_kurus'),
      adet: k.getInt('adet'),
      fiyat_farklari: bul(app, 'kalem_secenekleri', 'siparis_kalemi = {:k}', { k: k.id }).map((x) => x.getInt('fiyat_farki_kurus')),
      birim_paylari: birimPaylari(k),
    })),
  }))
  const odemeler = bul(app, 'odeme_isaretleri', 'oturum = {:o}', { o: o.id })
    .map((x) => ({ id: x.id, misafir: x.getString('misafir'), tutar_kurus: x.getInt('tutar_kurus') }))
  return {
    ...hesapla({ siparisler, misafirler, kisi: o.getInt('kisi_sayisi'), odemeler }),
    yontem: o.getString('yontem') || 'kendi',
    elle: o.getInt('kisi_sayisi') > 0,
    odemeler,
  }
}

// --- müşteri ---

const istekOku = (siparis) => JSON.parse(siparis.getString('degisiklik_istegi') || 'null')

const siparisGorunumu = (app, s, ben) => ({
  id: s.id,
  durum: s.get('durum'),
  benim: s.get('misafir') === ben.id,
  takma_ad: app.findRecordById('misafirler', s.get('misafir')).get('takma_ad'),
  istek: istekOku(s),
  kalemler: bul(app, 'siparis_kalemleri', 'siparis = {:s}', { s: s.id }).map((k) => ({
    id: k.id,
    urun: k.get('urun'),
    adet: k.get('adet'),
    not: k.get('not'),
    birim_fiyat_kurus: k.get('birim_fiyat_kurus'),
    secenekler: bul(app, 'kalem_secenekleri', 'siparis_kalemi = {:k}', { k: k.id })
      .map((x) => ({ secenek: x.get('secenek'), fiyat_farki_kurus: x.get('fiyat_farki_kurus') })),
  })),
})

// telefonda saklanan sepetin oturumundan beri masayı personel kapattıysa sepet silinir
const sepetDustu = (app, masa, id) => {
  let eski
  try { eski = app.findRecordById('masa_oturumlari', id) } catch (_) { return false }
  if (eski.get('masa') !== masa) return false
  return !!tek(app, 'masa_oturumlari', 'masa = {:m} && personel_kapatti = true && kapanis >= {:t}', { m: masa, t: eski.getString('acilis') })
}

// sepete ekleme ve değiştirme de "hareket"tir; telefon da sunucu da dakikada bir yeter
const sepet = (e) => {
  e.app.runInTransaction((app) => {
    const masa = masaQr(app, e)
    bosKapat(app, ' && masa = {:m}', { m: masa.id })
  })
  e.app.runInTransaction((app) => {
    const masa = masaQr(app, e)
    const ben = misafirBul(app, e)
    const acik = ben && app.findRecordById('masa_oturumlari', ben.get('oturum'))
    if (!acik || acik.get('masa') !== masa.id) red('masa_kapali')
    if (hareket(acik) <= Date.now() - 60000) dokun(app, acik.id)
  })
  return e.json(200, {})
}

const oturum = (e) => {
  const masa = masaQr(e.app, e)
  let acik = acikOturum(e.app, masa.id)
  if (acik && hareket(acik) <= Date.now() - BOS_MASA) {
    e.app.runInTransaction((app) => bosKapat(app, ' && masa = {:m}', { m: masa.id }))
    acik = acikOturum(e.app, masa.id)
  }
  let ben = misafirBul(e.app, e)
  if (ben && (!acik || ben.get('oturum') !== acik.id)) ben = null
  // telefon yalnızca masanın toplamını ve kendi payını alır
  let hesap = null
  if (ben) {
    const h = oturumHesabi(e.app, acik)
    // eşit bölmede kişi sayısı misafirden azsa payı olmayan misafir olur
    const benim = h[h.yontem].find((s) => s.misafir === ben.id) || { pay: 0, borc: 0 }
    const odenen = h.odemeler.filter((x) => x.misafir === ben.id).reduce((t, x) => t + x.tutar_kurus, 0)
    hesap = { toplam: h.toplam, payim: benim.pay, odenen, borcum: benim.borc }
  }
  const eskiSepet = e.request.header.get('X-Sepet-Oturum')
  return e.json(200, {
    ...(eskiSepet ? { sepet_sil: sepetDustu(e.app, masa.id, eskiSepet) } : {}),
    hesap,
    acik: !!acik,
    asistan: !require(`${__hooks}/asistan.js`).kapaliNedeni(e.app, masa.get('isletme')),
    bekleme: acik ? 0 : beklemeSaniyesi(e.app, masa.id, cihazOzeti(e)),
    oturum: ben ? acik.id : null,
    misafir: ben ? { id: ben.id, takma_ad: ben.get('takma_ad') } : null,
    cagrilar: ben
      ? bul(e.app, 'cagrilar', 'oturum = {:o} && durum = "bekliyor"', { o: acik.id }).map((c) => c.get('tur'))
      : [],
    siparisler: ben ? bul(e.app, 'siparisler', 'oturum = {:o}', { o: acik.id }, 'olusturma').map((s) => siparisGorunumu(e.app, s, ben)) : [],
  })
}

// görünmez ve yön değiştiren karakterler takma adla taşınmasın
const GORUNMEZ = /[\u0000-\u001f\u007f-\u009f\u00ad\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g

const katil = (e) => {
  const body = govde(e)
  const takma = typeof body.takma_ad === 'string' ? body.takma_ad.replace(GORUNMEZ, '').replace(/\s+/g, ' ').trim() : ''
  if (!takma || takma.length > 30) red('takma_ad')
  const ozet = cihazOzeti(e)
  let yanit
  e.app.runInTransaction((app) => {
    const masa = masaQr(app, e)
    if (!ozet) red('cihaz')
    bosKapat(app, ' && masa = {:m}', { m: masa.id })
    // oturum ilk misafir katılınca açılır; reddedilen katılım işlemle birlikte geri alınır
    let acik = acikOturum(app, masa.id)
    if (!acik) {
      if (beklemeSaniyesi(app, masa.id, ozet)) red('bekleme')
      const yakin = bul(app, 'masa_oturumlari', 'masa = {:m} && acan_personel = "" && acilis > {:t}', { m: masa.id, t: gecmis(10 * 60000) })
      if (yakin.length >= EN_COK_ACILIS) red('cok_acilis')
      acik = oturumYaz(app, masa.get('isletme'), masa.id, '')
    }
    const digerleri = bul(app, 'misafirler', 'oturum = {:o}', { o: acik.id })
    if (digerleri.length >= EN_COK_MISAFIR) red('masa_dolu')
    if (digerleri.some((m) => m.get('takma_ad').toLowerCase() === takma.toLowerCase())) red('takma_ad_alinmis')
    const anahtar = $security.randomString(32)
    const m = ekle(app, 'misafirler', { isletme: masa.get('isletme'), oturum: acik.id, takma_ad: takma, misafir_anahtari: anahtar, cihaz: ozet })
    dokun(app, acik.id)
    // masadaki ilk telefonlu misafir: Servo karşılar
    yanit = { id: m.id, takma_ad: takma, anahtar, oturum: acik.id, ilk: !digerleri.some((x) => !x.getBool('adsiz')) }
  })
  return e.json(200, yanit)
}

const tamSayi = (v, enAz) => typeof v === 'number' && Number.isInteger(v) && v >= enAz && v <= 50
const notu = (v) => {
  if (v === undefined || v === null) return ''
  if (typeof v !== 'string' || v.length > 200) red('not')
  return v.replace(GORUNMEZ, '').trim()
}

const satilabilir = (urun) => urun.getBool('aktif') && !urun.getBool('tukendi')

const siparis = (e) => {
  const kalemler = govde(e).kalemler
  if (!Array.isArray(kalemler) || !kalemler.length || kalemler.length > EN_COK_SATIR) red('kalemler')
  let id
  e.app.runInTransaction((app) => {
    const ben = misafirBul(app, e)
    // anahtar, okutulan masanın oturumuna ait olmalı
    if (!ben || app.findRecordById('masa_oturumlari', ben.get('oturum')).get('masa') !== masaQr(app, e).id) red('masa_kapali')
    const isletme = ben.get('isletme')
    // sayım yazmayla aynı işlemde: aynı anda gelenler sırayla sayılır
    const son = bul(app, 'siparisler', 'oturum = {:o} && olusturma > {:t}', { o: ben.get('oturum'), t: gecmis(60000) })
    if (son.length >= EN_COK_SIPARIS) red('cok_siparis')
    const s = ekle(app, 'siparisler', { isletme, oturum: ben.get('oturum'), misafir: ben.id, durum: 'yeni' })
    for (const satir of kalemler) {
      if (!satir || !tamSayi(satir.adet, 1)) red('adet')
      const urun = kendi(app, ben, 'urunler', satir.urun)
      if (!satilabilir(urun)) red('tukendi')
      const secimler = satir.secenekler || []
      if (!Array.isArray(secimler) || secimler.some((x, i) => secimler.indexOf(x) !== i)) red('secenek')
      const gruplar = bul(app, 'secenek_gruplari', 'urun = {:u} && kaldirildi = false', { u: urun.id })
      const secilen = secimler.map((x) => kendi(app, ben, 'secenekler', x))
      if (secilen.some((x) => x.getBool('kaldirildi') || !gruplar.some((g) => g.id === x.get('grup')))) red('secenek')
      for (const g of gruplar) {
        const n = secilen.filter((x) => x.get('grup') === g.id).length
        if ((g.getBool('zorunlu') && !n) || (!g.getBool('coklu_secim') && n > 1)) red('secenek')
      }
      // birim fiyat ve fiyat farkları kancada üründen ve seçenekten yazılır
      const k = ekle(app, 'siparis_kalemleri', { isletme, siparis: s.id, urun: urun.id, adet: satir.adet, not: notu(satir.not) })
      for (const x of secilen) ekle(app, 'kalem_secenekleri', { isletme, siparis_kalemi: k.id, secenek: x.id })
    }
    dokun(app, ben.get('oturum'))
    id = s.id
  })
  return e.json(200, { id })
}

// istek: { iptal: true } ya da { kalemler: [{ id, adet, not }] }; adet 0 satırı kaldırır
const istekDenetle = (app, s, body) => {
  if (body.iptal === true) return { iptal: true }
  const liste = body.kalemler
  if (!Array.isArray(liste) || !liste.length || liste.length > EN_COK_SATIR) red('kalemler')
  const mevcut = bul(app, 'siparis_kalemleri', 'siparis = {:s}', { s: s.id })
  return {
    kalemler: liste.map((x, i) => {
      const k = x && mevcut.find((m) => m.id === x.id)
      if (!k || liste.findIndex((y) => y && y.id === x.id) !== i) red('kalem')
      if (!tamSayi(x.adet, 0)) red('adet')
      // tükenen ürün azaltılır ya da kaldırılır, artırılamaz
      if (x.adet > k.get('adet') && !satilabilir(app.findRecordById('urunler', k.get('urun')))) red('tukendi')
      return { id: x.id, adet: x.adet, not: x.not === undefined ? k.get('not') : notu(x.not) }
    }),
  }
}

const uygula = (app, s, istek) => {
  const mevcut = bul(app, 'siparis_kalemleri', 'siparis = {:s}', { s: s.id })
  const yeniAdet = (k) => {
    const x = istek.kalemler && istek.kalemler.find((y) => y.id === k.id)
    return x ? x.adet : k.get('adet')
  }
  // hiçbir şey kalmıyorsa sipariş iptal olur; kalemler kayıtta durur
  if (istek.iptal || mevcut.every((k) => yeniAdet(k) === 0)) s.set('durum', 'iptal')
  else {
    for (const x of istek.kalemler) {
      const k = mevcut.find((m) => m.id === x.id)
      if (!k) continue // istek beklerken satır kalmamış
      if (x.adet === 0) app.delete(k)
      else {
        k.set('adet', x.adet)
        k.set('not', x.not)
        k.set('birim_paylari', birimPaylari(k).slice(0, x.adet)) // kaldırılan adedin ataması kalmasın
        app.save(k)
      }
    }
  }
  s.set('degisiklik_istegi', null)
  app.save(s)
}

const degistir = (e) => {
  const body = govde(e)
  let sonuc
  e.app.runInTransaction((app) => {
    const ben = misafirBul(app, e)
    if (!ben) red('masa_kapali')
    const s = kayit(app, 'siparisler', e.request.pathValue('id'))
    if (s.get('misafir') !== ben.id) yok()
    const nasil = musteriDegisikligi(s.get('durum'), !!istekOku(s))
    if (!nasil) red(istekOku(s) ? 'istek_bekliyor' : 'degisemez')
    const istek = istekDenetle(app, s, body)
    if (nasil === 'uygula') uygula(app, s, istek)
    else {
      s.set('degisiklik_istegi', istek)
      app.save(s)
    }
    dokun(app, s.get('oturum'))
    sonuc = nasil === 'uygula' ? 'uygulandi' : 'istek'
  })
  return e.json(200, { sonuc })
}

// --- personel ---

const oturumAc = (app, p, masa) => {
  if (acikOturum(app, masa)) red('masa_acik')
  oturumYaz(app, p.get('isletme'), masa, p.id)
}

const personelIslemi = (e, is) => {
  e.app.runInTransaction((app) => is(app, personel(app, e), e.request.pathValue('id')))
  return e.json(200, {})
}

const masayiAc = (e) => personelIslemi(e, (app, p, id) => oturumAc(app, p, kendi(app, p, 'masalar', id).id))

const masayiKapat = (e) => personelIslemi(e, (app, p, id) => {
  const o = acikOturum(app, kendi(app, p, 'masalar', id).id)
  if (!o) red('masa_kapali')
  oturumKapat(app, o, true)
})

// --- çağrılar ve tükendi ---

// yalnız QR yetmez: kodun fotoğrafı olan biri paneli çağrıyla dolduramasın
const cagri = (e) => {
  const tur = govde(e).tur
  if (!CAGRI_TURLERI.includes(tur)) red('tur')
  e.app.runInTransaction((app) => {
    const ben = misafirBul(app, e)
    if (!ben) red('masa_kapali')
    const o = app.findRecordById('masa_oturumlari', ben.get('oturum'))
    if (tek(app, 'cagrilar', 'oturum = {:o} && tur = {:t} && durum = "bekliyor"', { o: o.id, t: tur })) red('cagri_bekliyor')
    ekle(app, 'cagrilar', { isletme: ben.get('isletme'), masa: o.get('masa'), oturum: o.id, tur, durum: 'bekliyor' })
    dokun(app, o.id)
  })
  return e.json(200, {})
}

const cagriKapat = (e) => personelIslemi(e, (app, p, id) => {
  const c = kendi(app, p, 'cagrilar', id)
  if (!CAGRI_TURLERI.includes(c.get('tur')) || c.get('durum') !== 'bekliyor') red('cagri_yok')
  c.set('durum', 'onaylandi')
  app.save(c)
})

// kurallar garsona menüyü açmaz; bu rota yalnızca tükendi alanını yazar
const tukendi = (e) => {
  const deger = govde(e).tukendi
  if (typeof deger !== 'boolean') red('tukendi_degeri')
  return personelIslemi(e, (app, p, id) => {
    const u = kendi(app, p, 'urunler', id)
    u.set('tukendi', deger)
    app.save(u)
  })
}

const durum = (e) => {
  const yeni = govde(e).durum
  return personelIslemi(e, (app, p, id) => {
    const s = kendi(app, p, 'siparisler', id)
    const eski = s.get('durum')
    const i = app.findRecordById('isletmeler', p.get('isletme'))
    const fisle = i.getBool('yazici_acik') && i.getBool('yalniz_fis')
    if (!gecisUygun(eski, yeni, p.get('rol'), fisle)) red('gecis')
    // "hazır"a geçerken (yalnız fişle: atlayarak teslimde) önce müşterinin isteği cevaplanır
    if (eski === 'hazirlaniyor' && yeni !== 'iptal' && istekOku(s)) red('istek_bekliyor')
    s.set('durum', yeni)
    if (yeni === 'iptal') s.set('degisiklik_istegi', null)
    app.save(s)
    if (eski === 'yeni' && yeni === 'hazirlaniyor') fisYaz(app, s, 'siparis', satirlar(app, s))
    if (eski !== 'yeni' && yeni === 'iptal') fisYaz(app, s, 'iptal', satirlar(app, s))
    dokun(app, s.get('oturum'))
  })
}

const istek = (e) => {
  const karar = govde(e).karar
  return personelIslemi(e, (app, p, id) => {
    const s = kendi(app, p, 'siparisler', id)
    const bekleyen = istekOku(s)
    if (!bekleyen || s.get('durum') !== 'hazirlaniyor') red('istek_yok')
    if (karar === 'onayla') {
      const once = satirlar(app, s)
      uygula(app, s, bekleyen)
      if (s.get('durum') === 'iptal') fisYaz(app, s, 'iptal', once)
      else fisYaz(app, s, 'degisiklik', fark(once, satirlar(app, s)))
    }
    else if (karar === 'reddet') {
      s.set('degisiklik_istegi', null)
      app.save(s)
    } else red('karar')
    dokun(app, s.get('oturum'))
  })
}

// --- personel: hesap ---

const hesaplar = (e) => {
  const p = personel(e.app, e)
  const i = p.get('isletme')
  e.app.runInTransaction((app) => bosKapat(app, ' && isletme = {:i}', { i }))
  const sonuc = {}
  for (const o of bul(e.app, 'masa_oturumlari', 'isletme = {:i} && durum = "acik"', { i })) {
    const hareketsiz = hareket(o) <= Date.now() - HAREKETSIZ && siparisiVar(e.app, o.id)
    sonuc[o.id] = { ...oturumHesabi(e.app, o), hareketsiz }
  }
  return e.json(200, { hesaplar: sonuc })
}

const acikMasa = (app, p, id) => {
  const o = acikOturum(app, kendi(app, p, 'masalar', id).id)
  if (!o) red('masa_kapali')
  return o
}

const kisi = (e) => {
  const n = govde(e).kisi
  if (typeof n !== 'number' || !Number.isInteger(n) || n < 0 || n > 50) red('kisi')
  return personelIslemi(e, (app, p, id) => {
    const o = acikMasa(app, p, id)
    o.set('kisi_sayisi', n)
    app.save(o)
  })
}

const odemesiVar = (app, oturum) => !!tek(app, 'odeme_isaretleri', 'oturum = {:o}', { o: oturum })

// yöntem ilk ödemeyle (kısmi de olsa) kilitlenir; ödemeler geri alınınca açılır
const yontem = (e) => {
  const yeni = govde(e).yontem
  if (yeni !== 'kendi' && yeni !== 'esit') red('yontem')
  return personelIslemi(e, (app, p, id) => {
    const o = acikMasa(app, p, id)
    if ((o.getString('yontem') || 'kendi') === yeni) return
    if (odemesiVar(app, o.id)) red('yontem_kilitli')
    o.set('yontem', yeni)
    app.save(o)
  })
}

// Tutarı personel yazar (parça parça ödeme), sınırı sunucu koyar. Ekrandaki yöntem ve ödenen toplam
// uyuşmazsa (çift dokunuş, başka cihaz) hiçbir şey yazılmaz.
const odeme = (e) => {
  const { yontem, misafir, tutar_kurus, odenen_kurus } = govde(e)
  if (typeof tutar_kurus !== 'number' || !Number.isInteger(tutar_kurus) || tutar_kurus < 1) red('tutar')
  return personelIslemi(e, (app, p, id) => {
    const o = acikMasa(app, p, id)
    const h = oturumHesabi(app, o)
    if (yontem !== h.yontem || h.odenen !== odenen_kurus) red('hesap_degisti')
    const satir = h[h.yontem].find((s) => (misafir ? s.misafir === misafir : !s.misafir && s.borc > 0))
    if (!satir || !satir.borc) red('hesap_degisti')
    if (tutar_kurus > satir.borc) red('tutar_fazla')
    ekle(app, 'odeme_isaretleri', { isletme: p.get('isletme'), oturum: o.id, misafir: satir.misafir || '', tutar_kurus, isaretleyen: p.id })
    dokun(app, o.id)
  })
}

// telefonla katılmamış kişi: adı tutulmaz, ekranda "Kişi N" diye görünür
const adsizEkle = (e) => personelIslemi(e, (app, p, id) => {
  const o = acikMasa(app, p, id)
  if (bul(app, 'misafirler', 'oturum = {:o}', { o: o.id }).length >= EN_COK_MISAFIR) red('masa_dolu')
  ekle(app, 'misafirler', {
    isletme: p.get('isletme'), oturum: o.id, adsiz: true,
    takma_ad: `+${$security.randomString(12)}`, misafir_anahtari: $security.randomString(32),
  })
})

const adsizSil = (e) => personelIslemi(e, (app, p, id) => {
  const m = kendi(app, p, 'misafirler', id)
  if (app.findRecordById('masa_oturumlari', m.get('oturum')).get('durum') !== 'acik') red('masa_kapali')
  if (!m.getBool('adsiz')) red('kisi_silinemez')
  if (tek(app, 'odeme_isaretleri', 'misafir = {:m}', { m: m.id })) red('odemesi_var')
  app.delete(m)
})

// yanlış işaret geri alınır
const odemeSil = (e) => personelIslemi(e, (app, p, id) => {
  const x = kendi(app, p, 'odeme_isaretleri', id)
  if (app.findRecordById('masa_oturumlari', x.get('oturum')).get('durum') !== 'acik') red('masa_kapali')
  app.delete(x)
  dokun(app, x.get('oturum'))
})

// Kalemin bir adedine kişi ekler ya da çıkarır; tek dokunuş tek değişiklik, aynı anda gelenler birbirini ezmez.
// Boş adet ısmarlayanındır.
const paylas = (e) => {
  const { birim, misafir, secili } = govde(e)
  if (typeof secili !== 'boolean') red('secim')
  return personelIslemi(e, (app, p, id) => {
    const k = kendi(app, p, 'siparis_kalemleri', id)
    const s = app.findRecordById('siparisler', k.get('siparis'))
    const o = app.findRecordById('masa_oturumlari', s.get('oturum'))
    if (o.get('durum') !== 'acik') red('masa_kapali')
    if (!Number.isInteger(birim) || birim < 0 || birim >= k.getInt('adet')) red('birim')
    const masadakiler = bul(app, 'misafirler', 'oturum = {:o}', { o: o.id }).map((m) => m.id)
    if (!masadakiler.includes(misafir)) red('misafirler')
    const paylar = birimPaylari(k)
    while (paylar.length < k.getInt('adet')) paylar.push([])
    let secilenler = paylar[birim].filter((x) => masadakiler.includes(x))
    if (!secilenler.length) secilenler = [s.get('misafir')]
    secilenler = secilenler.filter((x) => x !== misafir)
    if (secili) secilenler.push(misafir)
    paylar[birim] = secilenler
    k.set('birim_paylari', paylar)
    app.save(k)
  })
}

// dakikalık görev: unutulan masalar kapanır, süresi geçen bekleme kayıtları silinir
const temizle = () => {
  $app.runInTransaction((app) => {
    bosKapat(app)
    for (const x of bul(app, 'masa_beklemeleri', 'kapanis < {:s}', { s: gecmis(BEKLEME) })) app.delete(x)
  })
}

module.exports = { red, yok, govde, bul, tek, ekle, tarih, personel, kendi, hizmette, masaQr, misafirBul, sepet, oturum, katil, siparis, degistir, masayiAc, masayiKapat, durum, istek, cagri, cagriKapat, tukendi, temizle, hesaplar, kisi, odeme, odemeSil, paylas, yontem, adsizEkle, adsizSil }
