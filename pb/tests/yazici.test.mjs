// Fiş yazıcısı (SPEC 3.6): anahtar ve işletme ayrımı, fişin ne zaman oluştuğu, köprü işaretleri,
// yeniden basım, yalnız fişle çalışma.
import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, test } from 'node:test'
import { ortamKur } from './ortam.mjs'

let o, A, B, anahtarA, anahtarB
before(async () => {
  o = await ortamKur(); ({ A, B } = o)
  for (const X of [A, B]) await yaz('isletmeler', X.isletme.id, { yazici_acik: true })
  anahtarA = await anahtarUret(A)
  anahtarB = await anahtarUret(B)
})
after(() => o?.kapat())

async function servo(yol, { method = 'POST', token, qr, misafir, yazici, kopru = 'kopru-a', body } = {}) {
  const headers = kopru ? { 'X-Kopru': kopru } : {}
  if (token) headers.authorization = token
  if (qr) headers['X-QR'] = qr
  if (misafir) headers['X-Misafir'] = misafir
  if (yazici) headers['X-Yazici'] = yazici
  if (yol === 'katil') headers['X-Cihaz'] = `cihaz-${Math.random().toString(36).slice(2)}`.padEnd(32, 'x')
  const res = await fetch(`${o.url}/api/servo/${yol}`, { method, headers, body: body && JSON.stringify(body) })
  const metin = await res.text()
  return { status: res.status, body: metin ? JSON.parse(metin) : null }
}
const oldu = (r, ne = '') => { assert.equal(r.status, 200, `${ne} ${r.status} ${JSON.stringify(r.body)}`); return r.body }
const reddedildi = (r, ne = '') => assert.ok([400, 401, 403, 404].includes(r.status), `${ne} ${r.status} ${JSON.stringify(r.body)}`)
const kod = (r) => r.body?.message?.replace(/\.$/, '').toLowerCase()
const liste = async (tablo, filtre = '') =>
  (await o.api('GET', `${tablo}/records?perPage=200&filter=${encodeURIComponent(filtre)}`, { token: o.admin })).body.items
const yaz = (tablo, id, body) => o.api('PATCH', `${tablo}/records/${id}`, { token: o.admin, body })
const once = (dakika) => new Date(Date.now() - dakika * 60000).toISOString()

const garson = (X = A) => ({ token: X.garson.token })
const sahip = (X = A) => ({ token: X.sahip.token })
const anahtarUret = async (X) => oldu(await servo('personel/yazici/anahtar', sahip(X))).anahtar
const isler = (yazici = anahtarA, kopru) => servo('kopru/isler', { method: 'GET', yazici, kopru })
const isaretle = (id, durum, yazici = anahtarA, ek = {}, kopru) => servo(`kopru/is/${id}`, { yazici, kopru, body: { durum, ...ek } })
const kilit = async () => (await liste('yazicilar', `isletme="${A.isletme.id}"`))[0]
const kilitBitir = async () => yaz('yazicilar', (await kilit()).id, { kilit_bitis: once(1) })
const durum = (id, d, X = A) => servo(`personel/siparis/${id}/durum`, { ...garson(X), body: { durum: d } })
const fisler = async (siparis) =>
  (await liste('fis_isleri', `siparis="${siparis}"`)).sort((a, b) => a.olusturma.localeCompare(b.olusturma))

// masa 3'te yeni oturum, bir misafir ve bir sipariş
let misafir
beforeEach(async () => {
  for (const X of [A, B]) {
    await servo(`personel/masa/${X.masalar[2].id}/kapat`, garson(X))
    oldu(await servo(`personel/masa/${X.masalar[2].id}/ac`, garson(X)))
  }
  await yaz('isletmeler', A.isletme.id, { yazici_acik: true, yalniz_fis: false })
  for (const y of await liste('yazicilar')) await yaz('yazicilar', y.id, { kilit_kopru: '', kilit_bitis: '' })
  for (const f of await liste('fis_isleri')) await o.api('DELETE', `fis_isleri/records/${f.id}`, { token: o.admin })
  const k = oldu(await servo('katil', { qr: A.masalar[2].qr, body: { takma_ad: 'Şükrü' } }))
  misafir = { qr: A.masalar[2].qr, misafir: k.anahtar }
})
const siparisVer = async (kalemler = [{ urun: A.urun.id, adet: 2, secenekler: [A.secenek.id], not: 'az köpüklü' }]) =>
  oldu(await servo('siparis', { ...misafir, body: { kalemler } })).id
const kalemleri = (s) => liste('siparis_kalemleri', `siparis="${s}"`)

describe('fiş ne zaman oluşur', () => {
  test('kabulde sipariş fişi; içerik o anki kopyadır, fiyat taşımaz', async () => {
    const s = await siparisVer()
    assert.deepEqual(await fisler(s), [], '"yeni" sipariş fiş üretmez')
    oldu(await durum(s, 'hazirlaniyor'))
    const [f, fazla] = await fisler(s)
    assert.ok(!fazla)
    assert.deepEqual([f.isletme, f.tur, f.durum, f.deneme, f.tekrar], [A.isletme.id, 'siparis', 'bekliyor', 0, false])
    const { zaman, ...icerik } = f.icerik
    assert.ok(!Number.isNaN(Date.parse(zaman)))
    assert.deepEqual(icerik, { masa: 'Masa 3', takma_ad: 'Şükrü', kalemler: [{ ad: 'Latte', adet: 2, secenekler: ['Bitkisel süt'], not: 'az köpüklü' }] })
    assert.ok(!/kurus|fiyat|tutar/.test(JSON.stringify(f.icerik)))
    oldu(await durum(s, 'hazir'))
    oldu(await durum(s, 'teslim'))
    assert.equal((await fisler(s)).length, 1, 'sonraki adımlar fiş üretmez')
  })

  test('"yeni"de değişen ve iptal edilen sipariş fiş üretmez', async () => {
    const s = await siparisVer()
    const [k] = await kalemleri(s)
    oldu(await servo(`siparis/${s}/degistir`, { ...misafir, body: { kalemler: [{ id: k.id, adet: 1 }] } }))
    oldu(await durum(s, 'iptal'))
    const t = await siparisVer()
    oldu(await servo(`siparis/${t}/degistir`, { ...misafir, body: { iptal: true } }))
    assert.deepEqual(await liste('fis_isleri'), [])
  })

  test('onaylanan değişiklik: eski ve yeni adet; yalnız değişen satırlar; reddedilen fiş üretmez', async () => {
    const s = await siparisVer([{ urun: A.urun.id, adet: 2 }, { urun: A.urun.id, adet: 1, not: 'sıcak' }, { urun: A.urun.id, adet: 3 }])
    const [bir, iki, uc] = (await kalemleri(s)).sort((a, b) => b.adet - a.adet)
    oldu(await durum(s, 'hazirlaniyor'))
    const istek = (kalemler) => servo(`siparis/${s}/degistir`, { ...misafir, body: { kalemler } })
    const karar = (k) => servo(`personel/siparis/${s}/istek`, { ...garson(), body: { karar: k } })
    oldu(await istek([{ id: bir.id, adet: 9 }]))
    assert.equal((await fisler(s)).length, 1, 'istek cevaplanmadan fiş yok')
    oldu(await karar('reddet'))
    assert.equal((await fisler(s)).length, 1)
    // bir: 3 → 1, iki: kaldırılır, uc: yalnız not
    oldu(await istek([{ id: bir.id, adet: 1 }, { id: iki.id, adet: 0 }, { id: uc.id, adet: uc.adet, not: 'buzlu' }]))
    oldu(await karar('onayla'))
    const [, f] = await fisler(s)
    assert.equal(f.tur, 'degisiklik')
    const beklenen = [[bir, 1, undefined], [iki, 0, undefined], [uc, uc.adet, 'buzlu']]
    assert.equal(f.icerik.kalemler.length, 3)
    for (const [k, adet, not] of beklenen) {
      const satir = f.icerik.kalemler.find((x) => x.eski_adet === k.adet)
      assert.deepEqual([satir.ad, satir.adet, satir.not], ['Latte', adet, not ?? k.not], String(k.adet))
    }
  })

  test('kabul edilmiş siparişin iptali: personel iptali, onaylanan iptal isteği, sıfırlanan kalemler', async () => {
    const hazirla = async () => { const s = await siparisVer(); oldu(await durum(s, 'hazirlaniyor')); return s }
    const onayla = (s) => servo(`personel/siparis/${s}/istek`, { ...garson(), body: { karar: 'onayla' } })
    const iptalMi = async (s, ne) => {
      const [, f, fazla] = await fisler(s)
      assert.ok(f && !fazla, ne)
      assert.deepEqual([f.tur, f.icerik.kalemler.map((k) => [k.ad, k.adet])], ['iptal', [['Latte', 2]]], ne)
    }
    const bir = await hazirla()
    oldu(await durum(bir, 'iptal'))
    await iptalMi(bir, 'personel')
    const iki = await hazirla()
    oldu(await servo(`siparis/${iki}/degistir`, { ...misafir, body: { iptal: true } }))
    oldu(await onayla(iki))
    await iptalMi(iki, 'istek')
    const uc = await hazirla()
    const [k] = await kalemleri(uc)
    oldu(await servo(`siparis/${uc}/degistir`, { ...misafir, body: { kalemler: [{ id: k.id, adet: 0 }] } }))
    oldu(await onayla(uc))
    await iptalMi(uc, 'sıfır adet')
    // hazır ve teslim siparişi sahip iptal eder
    const dort = await hazirla()
    oldu(await durum(dort, 'hazir'))
    oldu(await servo(`personel/siparis/${dort}/durum`, { ...sahip(), body: { durum: 'iptal' } }))
    await iptalMi(dort, 'hazır')
  })

  test('özellik kapalı işletmede fiş oluşmaz', async () => {
    await yaz('isletmeler', A.isletme.id, { yazici_acik: false })
    const s = await siparisVer()
    oldu(await durum(s, 'hazirlaniyor'))
    oldu(await durum(s, 'iptal'))
    assert.deepEqual(await liste('fis_isleri'), [])
  })
})

describe('anahtar ve işletme ayrımı', () => {
  const kabul = async () => { const s = await siparisVer(); oldu(await durum(s, 'hazirlaniyor')); return (await fisler(s))[0] }

  test('yalnız sahip üretir ve siler; sunucuda yalnız özet durur', async () => {
    for (const kim of [garson(), {}, misafir, { token: A.bekleyen.token }, { token: A.pasif.token }]) {
      reddedildi(await servo('personel/yazici/anahtar', kim))
      reddedildi(await servo('personel/yazici/anahtar/sil', kim))
    }
    const kayitlar = await o.api('GET', 'yazicilar/records', { token: o.admin })
    assert.ok(kayitlar.body.items.length === 2 && !JSON.stringify(kayitlar.body).includes(anahtarA))
    for (const token of [A.sahip.token, A.garson.token, B.sahip.token]) {
      for (const tablo of ['yazicilar', 'fis_isleri']) assert.notEqual((await o.api('GET', `${tablo}/records`, { token })).status, 200, tablo)
    }
    await yaz('isletmeler', A.isletme.id, { yazici_acik: false })
    reddedildi(await servo('personel/yazici/anahtar', sahip()), 'özellik kapalı')
  })

  test('köprü rotaları anahtarsız, uydurma, personel ve müşteri oturumuyla kapalı', async () => {
    const f = await kabul()
    for (const kim of [{}, { yazici: 'x'.repeat(40) }, garson(), sahip(), misafir]) {
      reddedildi(await servo('kopru/isler', { method: 'GET', ...kim }))
      reddedildi(await servo(`kopru/is/${f.id}`, { ...kim, body: { durum: 'basildi' } }))
    }
    assert.equal((await o.oku('fis_isleri', f.id)).durum, 'bekliyor')
  })

  test('köprü yalnız kendi işletmesinin işlerini görür ve işaretler; başka hiçbir şeye erişemez', async () => {
    const f = await kabul()
    assert.deepEqual(oldu(await isler()).isler.map((x) => x.id), [f.id])
    assert.deepEqual(oldu(await isler(anahtarB)).isler, [])
    reddedildi(await isaretle(f.id, 'basildi', anahtarB))
    assert.equal((await o.oku('fis_isleri', f.id)).durum, 'bekliyor')
    for (const tablo of ['siparisler', 'misafirler', 'masalar', 'isletmeler', 'personel']) {
      const r = await fetch(`${o.url}/api/collections/${tablo}/records`, { headers: { 'X-Yazici': anahtarA, authorization: anahtarA } })
      assert.ok(r.status !== 200 || (await r.json()).items.length === 0, tablo)
    }
    reddedildi(await servo('personel/hesaplar', { method: 'GET', yazici: anahtarA }))
    reddedildi(await servo(`personel/siparis/${f.siparis}/durum`, { yazici: anahtarA, body: { durum: 'hazir' } }))
  })

  test('iptal edilen ve yenilenen anahtar eskisini geçersiz kılar; özellik ya da işletme kapalıysa köprü de kapalı', async () => {
    const eski = anahtarA
    anahtarA = await anahtarUret(A)
    reddedildi(await isler(eski), 'yenilenen')
    oldu(await isler())
    oldu(await servo('personel/yazici/anahtar/sil', sahip()))
    reddedildi(await isler(), 'silinen')
    anahtarA = await anahtarUret(A)
    for (const alan of ['yazici_acik', 'aktif']) {
      await yaz('isletmeler', A.isletme.id, { [alan]: false })
      reddedildi(await isler(), alan)
      await yaz('isletmeler', A.isletme.id, { [alan]: true })
    }
    oldu(await isler())
  })

  test('tekrarlanan işaretleme sorun çıkarmaz; basılan geri düşmez; hata kuyrukta kalır', async () => {
    const f = await kabul()
    oldu(await isaretle(f.id, 'hata'))
    oldu(await isaretle(f.id, 'hata'))
    let kayit = await o.oku('fis_isleri', f.id)
    assert.deepEqual([kayit.durum, kayit.deneme, kayit.basim], ['hata', 2, ''])
    assert.equal(oldu(await isler()).isler.length, 1)
    oldu(await isaretle(f.id, 'basildi'))
    kayit = await o.oku('fis_isleri', f.id)
    assert.deepEqual([kayit.durum, kayit.deneme], ['basildi', 3])
    oldu(await isaretle(f.id, 'basildi'))
    oldu(await isaretle(f.id, 'hata'))
    assert.deepEqual(await o.oku('fis_isleri', f.id), kayit)
    assert.deepEqual(oldu(await isler()).isler, [])
    reddedildi(await isaretle(f.id, 'belki'))
    reddedildi(await isaretle('yok', 'basildi'))
  })

  test('işler eskiden yeniye gelir; canlı konu işletme kimliğinden çıkarılamaz; son görülme yazılır', async () => {
    const s = await siparisVer()
    oldu(await durum(s, 'hazirlaniyor'))
    oldu(await durum(s, 'iptal'))
    const r = oldu(await isler())
    assert.deepEqual(r.isler.map((x) => x.tur), ['siparis', 'iptal'])
    assert.ok(r.konu.startsWith('servo/yazici/') && !r.konu.includes(A.isletme.id))
    const bilgi = oldu(await servo('personel/yazici', { method: 'GET', ...sahip() }))
    assert.ok(bilgi.anahtar && Date.now() - Date.parse(bilgi.son_gorulme) < 60000)
  })
})

describe('panel: uyarı ve yeniden bas', () => {
  const bilgi = async (kim = garson()) => oldu(await servo('personel/yazici', { method: 'GET', ...kim }))
  const yenidenBas = (s, kim = garson()) => servo(`personel/siparis/${s}/yeniden-bas`, kim)

  test('2 dakikayı geçen basılmamış fiş uyarıda; basılan ve taze olan değil', async () => {
    const s = await siparisVer()
    oldu(await durum(s, 'hazirlaniyor'))
    const [f] = await fisler(s)
    assert.deepEqual((await bilgi()).gecikenler, [])
    await yaz('fis_isleri', f.id, { olusturma: once(3) })
    // olusturma sunucu alanı: yönetici güncellemesi geçmezse test burada düşer
    assert.deepEqual((await bilgi()).gecikenler.map((g) => [g.siparis, g.masa, g.tur]), [[s, 'Masa 3', 'siparis']])
    assert.deepEqual((await bilgi(garson(B))).gecikenler, [])
    oldu(await isaretle(f.id, 'basildi'))
    assert.deepEqual((await bilgi()).gecikenler, [])
  })

  test('yeniden bas yeni iş oluşturur; basılmamış eskisinin yerine geçer; "TEKRAR" yalnız fiş çıkmışsa', async () => {
    const s = await siparisVer()
    reddedildi(await yenidenBas(s), '"yeni" sipariş')
    oldu(await durum(s, 'hazirlaniyor'))
    const [ilk] = await fisler(s)
    oldu(await yenidenBas(s))
    let son = await fisler(s)
    assert.equal(son.length, 1)
    assert.ok(son[0].id !== ilk.id && son[0].tur === 'siparis' && son[0].tekrar === false)
    oldu(await isaretle(son[0].id, 'basildi'))
    oldu(await yenidenBas(s))
    son = await fisler(s)
    assert.deepEqual(son.map((x) => [x.durum, x.tekrar]).sort(), [['basildi', false], ['bekliyor', true]].sort())
    for (const kim of [garson(B), {}, misafir]) reddedildi(await yenidenBas(s, kim))
    await yaz('isletmeler', A.isletme.id, { yazici_acik: false })
    reddedildi(await yenidenBas(s), 'özellik kapalı')
  })
})

describe('yeniden bas, bekleyen değişiklik fişi', () => {
  async function degisen() {
    const s = await siparisVer()
    oldu(await durum(s, 'hazirlaniyor'))
    const [k] = await kalemleri(s)
    oldu(await servo(`siparis/${s}/degistir`, { ...misafir, body: { kalemler: [{ id: k.id, adet: 1 }] } }))
    oldu(await servo(`personel/siparis/${s}/istek`, { ...garson(), body: { karar: 'onayla' } }))
    return s
  }
  const basla = (s) => servo(`personel/siparis/${s}/yeniden-bas`, garson())

  test('ilk fiş çıktıysa bekleyen değişiklik fişi durur (mutfak neyin değiştiğini görür)', async () => {
    const s = await degisen()
    const [ilk] = await fisler(s)
    oldu(await isaretle(ilk.id, 'basildi'))
    oldu(await basla(s))
    const bekleyen = (await fisler(s)).filter((f) => f.durum !== 'basildi')
    assert.deepEqual(bekleyen.map((f) => [f.tur, f.tekrar]), [['degisiklik', false], ['siparis', true]])
  })

  test('hiç fiş çıkmadıysa güncel tek fiş yeter', async () => {
    const s = await degisen()
    oldu(await basla(s))
    assert.deepEqual((await fisler(s)).map((f) => [f.tur, f.tekrar, f.icerik.kalemler[0].adet]), [['siparis', false, 1]])
  })
})

describe('yalnız fişle çalışma', () => {
  const kabul = async () => { const s = await siparisVer(); oldu(await durum(s, 'hazirlaniyor')); return s }

  test('ayar açıkken kabul edilen sipariş tek adımda teslim edilir; kapalıyken "hazır" atlanmaz', async () => {
    const s = await kabul()
    assert.equal(kod(await durum(s, 'teslim')), 'gecis')
    await yaz('isletmeler', A.isletme.id, { yalniz_fis: true })
    oldu(await durum(s, 'teslim'))
    assert.equal((await o.oku('siparisler', s)).durum, 'teslim')
    const t = await siparisVer()
    assert.equal(kod(await durum(t, 'teslim')), 'gecis', '"yeni" atlanmaz')
  })

  test('bekleyen değişiklik isteği teslimi durdurur; yazıcı kapalıysa ayar işlemez', async () => {
    await yaz('isletmeler', A.isletme.id, { yalniz_fis: true })
    const s = await kabul()
    oldu(await servo(`siparis/${s}/degistir`, { ...misafir, body: { iptal: true } }))
    assert.equal(kod(await durum(s, 'teslim')), 'istek_bekliyor')
    const t = await kabul()
    await yaz('isletmeler', A.isletme.id, { yazici_acik: false })
    assert.equal(kod(await durum(t, 'teslim')), 'gecis')
  })

  test('ayarı sahip yazar; yazıcı özelliğini yalnız yönetici açar', async () => {
    const sahipYazar = (body, token = A.sahip.token) => o.api('PATCH', `isletmeler/records/${A.isletme.id}`, { token, body })
    oldu(await sahipYazar({ yalniz_fis: true }))
    reddedildi(await sahipYazar({ yazici_acik: true }))
    await yaz('isletmeler', A.isletme.id, { yazici_acik: false })
    reddedildi(await sahipYazar({ yazici_acik: true }))
    for (const token of [A.garson.token, B.sahip.token]) reddedildi(await sahipYazar({ yalniz_fis: false }, token))
    assert.equal((await o.oku('isletmeler', A.isletme.id)).yazici_acik, false)
  })
})

describe('eski fişler: 30 dakikayı geçen kendiliğinden basılmaz', () => {
  const bilgi = async (kim = garson()) => oldu(await servo('personel/yazici', { method: 'GET', ...kim }))
  const tekBas = (id, kim = garson()) => servo(`personel/fis/${id}/yeniden-bas`, kim)
  async function eski(dakika = 31) {
    const s = await siparisVer()
    oldu(await durum(s, 'hazirlaniyor'))
    const [f] = await fisler(s)
    await yaz('fis_isleri', f.id, { olusturma: once(dakika) })
    return { s, f }
  }
  const kayit = (id) => o.oku('fis_isleri', id)

  test('köprüye verilmez, "süresi doldu" olur, panelde ayrı görünür; 29 dakikalık basılır', async () => {
    const { f } = await eski(31)
    assert.deepEqual(oldu(await isler()).isler, [])
    assert.equal((await kayit(f.id)).durum, 'suresi_doldu')
    const b = await bilgi()
    assert.deepEqual(b.gecikenler, [])
    assert.deepEqual(b.dolanlar.map((x) => [x.id, x.masa, x.tur]), [[f.id, 'Masa 3', 'siparis']])
    assert.deepEqual((await bilgi(garson(B))).dolanlar, [])
    const { f: taze } = await eski(29)
    assert.deepEqual(oldu(await isler()).isler.map((x) => x.id), [taze.id])
    assert.deepEqual((await bilgi()).gecikenler.map((x) => x.id), [taze.id])
  })

  test('köprü hiç bağlanmasa da panel "süresi doldu" gösterir; özellik kapatılıp açılınca da basılmaz', async () => {
    const { f } = await eski()
    assert.deepEqual((await bilgi()).dolanlar.map((x) => x.id), [f.id])
    assert.equal((await kayit(f.id)).durum, 'suresi_doldu')
    const { f: iki } = await eski()
    await yaz('isletmeler', A.isletme.id, { yazici_acik: false })
    assert.deepEqual((await bilgi()).dolanlar, [])
    await yaz('isletmeler', A.isletme.id, { yazici_acik: true })
    assert.deepEqual(oldu(await isler()).isler, [])
    assert.equal((await kayit(iki.id)).durum, 'suresi_doldu')
  })

  test('"doğrulanamadı" fiş köprüye verilmez, süresi dolmaz, panelde ayrı görünür; "yeniden bas" ile kuyruğa döner', async () => {
    const { f } = await eski(0)
    oldu(await isaretle(f.id, 'dogrulanamadi'))
    assert.deepEqual(oldu(await isler()).isler, [])
    oldu(await isaretle(f.id, 'hata'))
    assert.equal((await kayit(f.id)).durum, 'dogrulanamadi', 'geç gelen işaret kuyruğa geri koymaz')
    await yaz('fis_isleri', f.id, { olusturma: once(31) })
    const b = await bilgi()
    assert.deepEqual(b.dogrulanamayanlar.map((x) => [x.id, x.masa, x.tur]), [[f.id, 'Masa 3', 'siparis']])
    assert.deepEqual([b.gecikenler, b.dolanlar], [[], []])
    assert.equal((await kayit(f.id)).durum, 'dogrulanamadi')
    assert.deepEqual((await bilgi(garson(B))).dogrulanamayanlar, [])
    reddedildi(await tekBas(f.id, garson(B)))
    oldu(await tekBas(f.id))
    assert.deepEqual(oldu(await isler()).isler.map((x) => x.id), [f.id])
    assert.deepEqual((await bilgi()).dogrulanamayanlar, [])
  })

  test('"yeniden bas" aynı fişi kuyruğa geri koyar (iptal fişi de); yetkisiz ve süresi dolmamışta reddedilir', async () => {
    const { s, f } = await eski()
    oldu(await durum(s, 'iptal'))
    const iptal = (await fisler(s)).find((x) => x.tur === 'iptal')
    await yaz('fis_isleri', iptal.id, { olusturma: once(31) })
    await bilgi()
    for (const kim of [{}, misafir, garson(B), { token: A.bekleyen.token }, { yazici: anahtarA }]) reddedildi(await tekBas(iptal.id, kim))
    oldu(await tekBas(iptal.id))
    assert.deepEqual(oldu(await isler()).isler.map((x) => [x.id, x.tur, x.tekrar]), [[iptal.id, 'iptal', false]])
    assert.equal(kod(await tekBas(iptal.id)), 'fis_yok', 'süresi dolmamış')
    await yaz('isletmeler', A.isletme.id, { yazici_acik: false })
    reddedildi(await tekBas(f.id), 'özellik kapalı')
  })

  test('sipariş kartından "yeniden bas" o siparişin süresi dolan fişlerini kaldırır; masa kapanınca listeden düşer', async () => {
    const { s, f } = await eski()
    await bilgi()
    oldu(await servo(`personel/siparis/${s}/yeniden-bas`, garson()))
    assert.ok((await fisler(s)).every((x) => x.id !== f.id))
    assert.deepEqual((await bilgi()).dolanlar, [])
    // fiş bir kez çıkmışken süresi dolan değişiklik fişi de kalkar
    const [basilan] = await fisler(s)
    oldu(await isaretle(basilan.id, 'basildi'))
    const [k] = await kalemleri(s)
    oldu(await servo(`siparis/${s}/degistir`, { ...misafir, body: { kalemler: [{ id: k.id, adet: 1 }] } }))
    oldu(await servo(`personel/siparis/${s}/istek`, { ...garson(), body: { karar: 'onayla' } }))
    const degisiklik = (await fisler(s)).find((x) => x.tur === 'degisiklik')
    await yaz('fis_isleri', degisiklik.id, { olusturma: once(31) })
    assert.equal((await bilgi()).dolanlar.length, 1)
    oldu(await servo(`personel/siparis/${s}/yeniden-bas`, garson()))
    assert.deepEqual((await bilgi()).dolanlar, [])
    await eski()
    assert.equal((await bilgi()).dolanlar.length, 1)
    oldu(await servo(`personel/masa/${A.masalar[2].id}/kapat`, garson()))
    assert.deepEqual((await bilgi()).dolanlar, [])
  })

  test('süresi dolan işe geç gelen "hata" durumu değiştirmez; "basıldı" kabul edilir', async () => {
    const { f } = await eski()
    await bilgi()
    oldu(await isaretle(f.id, 'hata'))
    assert.equal((await kayit(f.id)).durum, 'suresi_doldu')
    oldu(await isaretle(f.id, 'basildi'))
    assert.equal((await kayit(f.id)).durum, 'basildi')
  })
})

describe('çift fiş: basımdan önce sahiplenme', () => {
  const kabul = async () => { const s = await siparisVer(); oldu(await durum(s, 'hazirlaniyor')); return (await fisler(s))[0] }
  const al = async (id, yazici = anahtarA, kopru) => oldu(await isaretle(id, 'basiliyor', yazici, {}, kopru))
  const yeniden = async (s) => { oldu(await servo(`personel/siparis/${s}/yeniden-bas`, garson())); return (await fisler(s)).find((x) => x.durum === 'bekliyor') }

  test('ilk sahiplenme temizdir; basıldı kaydı yoksa sonraki her biri "tekrar olabilir"', async () => {
    const f = await kabul()
    assert.deepEqual(await al(f.id), { bas: true, tekrar_olabilir: false })
    assert.deepEqual(await al(f.id), { bas: true, tekrar_olabilir: true }, 'aynı köprü')
    oldu(await isaretle(f.id, 'hata'))
    assert.deepEqual(await al(f.id, anahtarA, 'kopru-b'), { bas: true, tekrar_olabilir: true }, '"hata" silmez')
    const kayit = await o.oku('fis_isleri', f.id)
    assert.deepEqual([kayit.durum, kayit.deneme, kayit.verildi], ['hata', 1, true], 'sahiplenme deneme sayılmaz')
  })

  test('başka köprü sahiplenmişken iş verilmez', async () => {
    const f = await kabul()
    oldu(await isler())
    assert.deepEqual(oldu(await isaretle(f.id, 'basiliyor', anahtarA, {}, 'kopru-b')), { bas: false })
    assert.equal((await o.oku('fis_isleri', f.id)).verildi, false)
  })

  test('basılmış ya da süresi dolmuş iş verilmez; başka işletmenin işi sahiplenilemez', async () => {
    const f = await kabul()
    reddedildi(await isaretle(f.id, 'basiliyor', anahtarB))
    oldu(await isaretle(f.id, 'basildi'))
    assert.equal((await al(f.id)).bas, false)
    const g = await kabul()
    await yaz('fis_isleri', g.id, { durum: 'suresi_doldu' })
    assert.equal((await al(g.id)).bas, false)
    assert.equal((await o.oku('fis_isleri', g.id)).verildi, false)
  })

  test('"yeniden bas" sahiplenilmiş ama basılmamış işin izini taşır', async () => {
    const f = await kabul()
    const temiz = await yeniden(f.siparis)
    assert.equal(temiz.verildi, false, 'hiç sahiplenilmemişti')
    await al(temiz.id)
    const sonra = await yeniden(f.siparis)
    assert.ok(sonra.id !== temiz.id)
    assert.deepEqual(await al(sonra.id), { bas: true, tekrar_olabilir: true })
  })
})

describe('aynı anahtarla iki köprü', () => {
  const kabul = async () => { const s = await siparisVer(); oldu(await durum(s, 'hazirlaniyor')); return (await fisler(s))[0] }
  const b = () => isler(anahtarA, 'kopru-b')

  test('işi alan köprü sahiplenir; süre dolunca serbest kalır', async () => {
    const f = await kabul()
    assert.equal(oldu(await isler()).isler.length, 1)
    const ikinci = oldu(await b())
    assert.deepEqual([ikinci.isler, ikinci.mesgul], [[], true])
    assert.equal(oldu(await isler()).isler.length, 1, 'sahibi yeniden alabilir')
    const k = await kilit()
    const kalan = Date.parse(k.kilit_bitis.replace(' ', 'T')) - Date.now()
    assert.ok(kalan > 30000 && kalan <= 60000, String(kalan))
    await kilitBitir()
    assert.deepEqual(oldu(await b()).isler.map((x) => x.id), [f.id])
    assert.equal(oldu(await isler()).mesgul, true)
  })

  test('aynı anda soran köprülerden yalnız biri iş alır', async () => {
    await kabul()
    const yanitlar = await Promise.all(['1', '2', '3', '4', '5', '6'].map((k) => isler(anahtarA, `kopru-${k}`)))
    assert.equal(yanitlar.filter((r) => oldu(r).isler.length).length, 1)
  })

  test('boş kuyruk sahiplenilmez; son iş basılınca serbest kalır, iş kaldıkça kalmaz', async () => {
    oldu(await isler())
    const f = await kabul()
    const g = await kabul()
    assert.equal(oldu(await b()).isler.length, 2)
    oldu(await isaretle(f.id, 'basildi', anahtarA, {}, 'kopru-b'))
    assert.equal(oldu(await isler()).mesgul, true)
    oldu(await isaretle(g.id, 'basildi', anahtarA, {}, 'kopru-b'))
    await kabul()
    assert.equal(oldu(await isler()).isler.length, 1)
  })

  test('"hata" bildiren köprü bırakır; diğeri hemen alır', async () => {
    const f = await kabul()
    oldu(await isler())
    oldu(await isaretle(f.id, 'hata'))
    assert.deepEqual(oldu(await b()).isler.map((x) => x.id), [f.id])
  })

  test('köprü kimliği olmayan istek reddedilir', async () => {
    reddedildi(await servo('kopru/isler', { method: 'GET', yazici: anahtarA, kopru: '' }))
  })
})
