// Asistan rotası (SPEC 8): oturumu doğrular, menüyü yalnız o işletmeden toplar, sınırı uygular, modele giden
// servisi çağırır ve cevabı doğrular. İşletme misafir anahtarından türetilir.
const { red, govde, bul, ekle, masaQr, misafirBul, personel } = require(`${__hooks}/servo.js`)
const K = require(`${__hooks}/asistan-kurallari.js`)
const { baslangiclar } = require(`${__hooks}/ozet.js`)

const MENU_SINIRI = 300
const GUN = 24 * 60 * 60 * 1000
const ortam = (ad) => $os.getenv(ad)
const sayi = (ad, varsayilan) => parseInt(ortam(ad), 10) || varsayilan
const yazi = (ms) => new Date(ms).toISOString().replace('T', ' ')
const ilk = (app, tablo, filtre, degerler, adet) => app.findRecordsByFilter(tablo, filtre, '', adet, 0, degerler)

const gunlukSinir = () => sayi('ASISTAN_GUNLUK_SINIR', 200)
const bugunSorulan = (app, isletme) => ilk(app, 'asistan_kayitlari', 'isletme = {:i} && olusturma >= {:t}',
  { i: isletme, t: yazi(baslangiclar(Date.now()).bugun) }, gunlukSinir()).length

// boşsa asistan kullanılabilir
const kapaliNedeni = (app, isletme) => {
  if (!ortam('ASISTAN_ACIK')) return 'ayar'
  if (!app.findRecordById('isletmeler', isletme).getBool('asistan_acik')) return 'kapali'
  if (ilk(app, 'urunler', 'isletme = {:i} && aktif = true', { i: isletme }, MENU_SINIRI + 1).length > MENU_SINIRI) return 'menu_buyuk'
  return bugunSorulan(app, isletme) >= gunlukSinir() ? 'gunluk' : ''
}

// modele ve kurallara giden menü: aktif ürünler, sayfa dilinde
const menuTopla = (app, isletme, dil) => {
  const ceviriler = bul(app, 'ceviriler', 'isletme = {:i} && kayit_turu = "urunler"', { i: isletme })
  const ceviri = (u, alan) => ceviriler.find((c) => c.get('kayit') === u.id && c.get('dil') === dil && c.get('alan') === alan)
  const kalemler = bul(app, 'siparis_kalemleri', 'isletme = {:i} && siparis.durum != "iptal" && siparis.olusturma >= {:t}',
    { i: isletme, t: yazi(Date.now() - 30 * GUN) })
  const cok = K.cokSatanlar(kalemler.map((k) => ({ urun: k.get('urun'), adet: k.getInt('adet') })), sayi('ASISTAN_SATIS_ESIGI', 20))
  return bul(app, 'urunler', 'isletme = {:i} && aktif = true', { i: isletme }, 'id').map((u) => {
    const ad = ceviri(u, 'ad')
    const aciklama = ceviri(u, 'aciklama')
    return {
      id: u.id,
      ad: ad ? ad.getString('metin') : u.getString('ad'),
      adlar: [u.getString('ad'), ...ceviriler.filter((c) => c.get('kayit') === u.id && c.get('alan') === 'ad').map((c) => c.getString('metin'))],
      fiyat_tl: u.getInt('fiyat_kurus') / 100,
      aciklama: aciklama ? aciklama.getString('metin') : u.getString('aciklama'),
      alerjenler: u.getStringSlice('alerjenler'),
      tukendi: u.getBool('tukendi'),
      cok_satan: cok.includes(u.id),
    }
  })
}

// servise istek; her türlü hata null
const modeleSor = (soru, dil, menu) => {
  try {
    const r = $http.send({
      url: `${ortam('ASISTAN_SERVIS')}/sor`,
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Gizli': ortam('ASISTAN_GIZLI') },
      body: JSON.stringify({ soru, dil, menu: K.modelMenusu(menu) }),
      timeout: sayi('ASISTAN_ZAMAN_ASIMI', 20) + 5, // servis modelden vazgeçtikten sonra
    })
    return r.statusCode === 200 ? r.json.ham : null
  } catch (_) {
    return null
  }
}

const sor = (e) => {
  const basla = Date.now()
  const b = govde(e)
  const soru = typeof b.soru === 'string' ? b.soru.trim() : ''
  let kayit, isletme, dil
  // sınır ve kayıt tek kısa işlemde: eşzamanlı sorular sınırı aşamaz. Model çağrısı işlemin dışındadır.
  e.app.runInTransaction((app) => {
    const masa = masaQr(app, e)
    const ben = misafirBul(app, e)
    if (!ben || app.findRecordById('masa_oturumlari', ben.get('oturum')).get('masa') !== masa.id) red('oturum_yok')
    isletme = masa.get('isletme')
    if (!soru || soru.length > K.METIN_SINIRI) red('soru')
    const neden = kapaliNedeni(app, isletme)
    if (neden) red('asistan_kapali')
    const sinir = sayi('ASISTAN_SORU_SINIRI', 30)
    if (ilk(app, 'asistan_kayitlari', 'oturum = {:o}', { o: ben.get('oturum') }, sinir).length >= sinir) red('soru_siniri')
    const diller = JSON.parse(app.findRecordById('isletmeler', isletme).getString('diller') || 'null') || ['tr']
    dil = diller.includes(b.dil) ? b.dil : 'tr'
    kayit = ekle(app, 'asistan_kayitlari', { isletme, oturum: ben.get('oturum'), soru, olusturma: yazi(basla) })
  })

  // cevap dilini sunucu belirler; menü adları da o dilde gider
  const menuDilinde = menuTopla(e.app, isletme, dil)
  const cevapDili = K.soruDili(soru, menuDilinde, dil)
  const menu = cevapDili === dil ? menuDilinde : menuTopla(e.app, isletme, cevapDili)
  let yanit
  if (K.saglikMi(soru)) {
    yanit = { tur: 'alerji', yuz: 'notr', ...K.alerjiListesi(soru, menu) }
  } else {
    yanit = K.dogrula(modeleSor(soru, cevapDili, menu), menu, cevapDili) || { tur: 'yok', yuz: 'uzgun', urunler: [] }
  }
  // yeniden okunur: yeni eklenen nesnenin "özgün" hâli boştur, işletme denetimi onu değişmiş sanar
  const son = e.app.findRecordById('asistan_kayitlari', kayit.id)
  if (yanit.tur !== 'alerji') son.set('model', ortam('ASISTAN_MODEL'))
  son.set('cevap', yanit.metin || yanit.tur)
  son.set('sure_ms', Date.now() - basla)
  e.app.save(son)
  return e.json(200, { ...yanit, dil: cevapDili }) // hazır cümleler de bu dilde gösterilir
}

// sahibin Ayarlar ekranı: durum ve bugünkü soru sayısı
const durum = (e) => {
  const p = personel(e.app, e)
  if (p.get('rol') !== 'sahip') throw new ForbiddenError()
  const i = p.get('isletme')
  return e.json(200, { durum: kapaliNedeni(e.app, i) || 'acik', bugun: bugunSorulan(e.app, i), sinir: gunlukSinir() })
}

const temizle = (app) => {
  for (const k of bul(app, 'asistan_kayitlari', 'olusturma < {:t}', { t: yazi(Date.now() - 30 * GUN) })) app.delete(k)
}

module.exports = { kapaliNedeni, sor, durum, temizle }
