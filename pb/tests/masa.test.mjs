// Masa onaysız açılır (SPEC 3.2): ilk misafir açar; boş masa kendiliğinden kapanır; kapatılan masa aynı
// cihaza 5 dakika kapalıdır; bot tavanı. Süreler, kayıtlardaki zaman geriye alınarak denenir.
import assert from 'node:assert/strict'
import { after, before, describe, test } from 'node:test'
import { ortamKur } from './ortam.mjs'

let o, A, B
before(async () => { o = await ortamKur(); ({ A, B } = o) })
after(() => o?.kapat())

async function servo(yol, { method = 'POST', token, qr, misafir, cihaz, body } = {}) {
  const headers = {}
  if (token) headers.authorization = token
  if (qr) headers['X-QR'] = qr
  if (misafir) headers['X-Misafir'] = misafir
  if (cihaz) headers['X-Cihaz'] = cihaz
  const res = await fetch(`${o.url}/api/servo/${yol}`, { method, headers, body: body && JSON.stringify(body) })
  const metin = await res.text()
  return { status: res.status, body: metin ? JSON.parse(metin) : null }
}
const oldu = (r, ne = '') => assert.equal(r.status, 200, `${ne} ${r.status} ${JSON.stringify(r.body)}`)
const reddedildi = (r, ne = '') => assert.ok([400, 401, 403, 404].includes(r.status), `${ne} ${r.status} ${JSON.stringify(r.body)}`)
const kod = (r) => r.body?.message?.replace(/\.$/, '').toLowerCase()
const liste = async (tablo, filtre, token = o.admin) =>
  (await o.api('GET', `${tablo}/records?perPage=200&filter=${encodeURIComponent(filtre)}`, { token })).body.items
const yaz = (tablo, id, body) => o.api('PATCH', `${tablo}/records/${id}`, { token: o.admin, body })
const once = (dakika) => new Date(Date.now() - dakika * 60000).toISOString()

let sayac = 0
const cihaz = () => `cihaz-${++sayac}`.padEnd(32, 'z')
const personel = (X = A) => ({ token: X.garson.token })
const bak = async (masa, ek = {}) => (await servo('oturum', { method: 'GET', qr: masa.qr, ...ek })).body
const katil = (masa, c = cihaz(), takma_ad = `m${++sayac}`) => servo('katil', { qr: masa.qr, cihaz: c, body: { takma_ad } })
const kim = async (masa, c) => {
  const r = await katil(masa, c)
  oldu(r, 'katıl')
  return { qr: masa.qr, misafir: r.body.anahtar, oturum: r.body.oturum, id: r.body.id }
}
const siparis = (k) => servo('siparis', { qr: k.qr, misafir: k.misafir, body: { kalemler: [{ urun: A.urun.id, adet: 1 }] } })
const kapat = (masa) => servo(`personel/masa/${masa.id}/kapat`, personel())
const ac = (masa) => servo(`personel/masa/${masa.id}/ac`, personel())
const acikOturumlar = (masa) => liste('masa_oturumlari', `masa="${masa.id}" && durum="acik"`)
const eskit = (oturum, dakika) => yaz('masa_oturumlari', oturum, { son_hareket: once(dakika) })
const durumu = async (oturum) => (await o.oku('masa_oturumlari', oturum)).durum
// her test boş masayla başlar; beklemeler temizlenir
let masaNo = 0
const yeniMasa = async () => {
  const qr = `yeni-masa-${++masaNo}`.padEnd(32, 'q')
  return { ...(await o.ekle('masalar', { isletme: A.isletme.id, ad: `Y${masaNo}`, qr_anahtari: qr })), qr }
}

describe('anında masa', () => {
  test('sayfayı açmak (menü ve durum okumak) oturum açmaz', async () => {
    const masa = await yeniMasa()
    await bak(masa, { cihaz: cihaz() })
    await fetch(`${o.url}/api/servo/masa`, { headers: { 'X-QR': masa.qr } })
    await o.api('GET', 'urunler/records', { qr: masa.qr })
    assert.deepEqual(await liste('masa_oturumlari', `masa="${masa.id}"`), [])
  })

  test('ilk misafir masayı açar; yalnızca ilk katılım "ilk"tir', async () => {
    const masa = await yeniMasa()
    const bir = await katil(masa)
    oldu(bir)
    const [oturum] = await acikOturumlar(masa)
    assert.deepEqual([bir.body.ilk, bir.body.oturum, oturum.acan_personel, oturum.isletme], [true, oturum.id, '', A.isletme.id])
    assert.ok(oturum.acilis && oturum.son_hareket)
    assert.equal((await katil(masa)).body.ilk, false)
    oldu(await siparis({ qr: masa.qr, misafir: bir.body.anahtar }), 'onay beklemeden sipariş')
  })

  test('aynı anda katılan iki cihaz tek oturum açar', async () => {
    const masa = await yeniMasa()
    const [x, y] = await Promise.all([katil(masa), katil(masa)])
    oldu(x); oldu(y)
    assert.equal((await acikOturumlar(masa)).length, 1)
    assert.deepEqual([x.body.ilk, y.body.ilk].sort(), [false, true])
  })

  test('geçersiz katılım masayı açmaz: anahtarsız cihaz, boş takma ad, QR yok', async () => {
    const masa = await yeniMasa()
    for (const c of [undefined, 'kisa', 'boşluk var'.padEnd(30, 'x')]) {
      const r = await servo('katil', { qr: masa.qr, cihaz: c && encodeURIComponent(c), body: { takma_ad: 'a' } })
      assert.equal(kod(r), 'cihaz', String(c))
    }
    reddedildi(await katil(masa, cihaz(), '  '))
    reddedildi(await servo('katil', { cihaz: cihaz(), body: { takma_ad: 'a' } }))
    assert.deepEqual(await acikOturumlar(masa), [])
  })

  test('personel elle açar; ilk misafir yine karşılanır', async () => {
    const masa = await yeniMasa()
    oldu(await ac(masa))
    assert.equal((await katil(masa)).body.ilk, true)
    assert.equal((await acikOturumlar(masa))[0].acan_personel, A.garson.personel.id)
  })

  test('"masayı aç" talebi ve onayı artık yok; kapalı işletmede katılınamaz', async () => {
    const masa = await yeniMasa()
    reddedildi(await servo('masa-ac', { qr: masa.qr }))
    reddedildi(await servo(`personel/talep/${A.cagri.id}`, { ...personel(), body: { karar: 'onayla' } }))
    const r = await o.api('POST', 'cagrilar/records', { token: o.admin, body: { isletme: A.isletme.id, masa: masa.id, tur: 'masa_ac', durum: 'bekliyor' } })
    assert.equal(r.status, 400, 'çağrı türü kalktı')
    await yaz('isletmeler', A.isletme.id, { aktif: false })
    reddedildi(await katil(masa))
    await yaz('isletmeler', A.isletme.id, { aktif: true })
    assert.deepEqual(await acikOturumlar(masa), [])
  })
})

describe('kapalı ve başka masanın anahtarı', () => {
  test('masa kapanınca bütün misafir anahtarları geçersiz olur', async () => {
    const masa = await yeniMasa()
    const bir = await kim(masa)
    const iki = await kim(masa)
    const s = await siparis(bir)
    oldu(await kapat(masa))
    for (const k of [bir, iki]) {
      assert.equal(kod(await siparis(k)), 'masa_kapali')
      reddedildi(await servo('cagri', { misafir: k.misafir, body: { tur: 'garson' } }))
      reddedildi(await servo(`siparis/${s.body.id}/degistir`, { misafir: k.misafir, body: { iptal: true } }))
      assert.equal((await bak(masa, k)).misafir, null)
    }
    // yeni oturum açılsa da eski anahtar geçmez
    await kim(masa)
    assert.equal(kod(await siparis(bir)), 'masa_kapali')
  })

  test('başka masanın anahtarıyla bu masanın QR adresinden sipariş verilemez', async () => {
    const [bir, iki] = [await yeniMasa(), await yeniMasa()]
    const k = await kim(bir)
    await kim(iki)
    reddedildi(await siparis({ qr: iki.qr, misafir: k.misafir }))
    reddedildi(await siparis({ misafir: k.misafir }), 'QR yok')
    reddedildi(await siparis({ qr: B.masalar[0].qr, misafir: k.misafir }), 'başka işletmenin masası')
    oldu(await siparis(k))
  })
})

describe('yeniden açma beklemesi', () => {
  test('kapatılan masayı aynı cihaz 5 dakika açamaz; başka cihaz ve başka masa serbest', async () => {
    const [masa, oteki] = [await yeniMasa(), await yeniMasa()]
    const c = cihaz()
    await kim(masa, c)
    oldu(await kapat(masa))
    assert.equal(kod(await katil(masa, c)), 'bekleme')
    const { bekleme, acik } = await bak(masa, { cihaz: c })
    assert.ok(!acik && bekleme > 280 && bekleme <= 300, String(bekleme))
    assert.equal((await bak(masa, { cihaz: cihaz() })).bekleme, 0)
    oldu(await katil(oteki, c), 'başka masa')
    oldu(await katil(masa), 'başka cihaz')
    oldu(await katil(masa, c), 'masa açıkken aynı cihaz katılır')
  })

  test('personel elle açarsa aynı cihaz katılır', async () => {
    const masa = await yeniMasa()
    const c = cihaz()
    await kim(masa, c)
    await kapat(masa)
    oldu(await ac(masa))
    oldu(await katil(masa, c))
  })

  test('yalnız özet saklanır, 5 dakika sonra bekleme biter ve kayıt silinir; kimse okuyamaz', async () => {
    const masa = await yeniMasa()
    const c = cihaz()
    const k = await kim(masa, c)
    const kayitlar = () => liste('misafirler', `oturum="${k.oturum}"`)
    const gorunen = await o.api('GET', 'misafirler/records', { misafir: k.misafir })
    assert.ok(gorunen.body.items.length && gorunen.body.items.every((m) => !('cihaz' in m)))
    await kapat(masa)
    const bekleyen = await liste('masa_beklemeleri', `masa="${masa.id}"`)
    assert.equal(bekleyen.length, 1)
    assert.ok(!JSON.stringify([bekleyen, await kayitlar()]).includes(c), 'anahtarın kendisi saklanmaz')
    assert.ok((await kayitlar()).every((m) => !m.cihaz), 'misafir kaydında özet kalmaz')
    for (const token of [A.sahip.token, A.garson.token, B.sahip.token]) {
      assert.notEqual((await o.api('GET', 'masa_beklemeleri/records', { token })).status, 200)
    }
    await yaz('masa_beklemeleri', bekleyen[0].id, { kapanis: once(6) })
    oldu(await katil(masa, c))
    await fetch(`${o.url}/api/crons/bos_masa`, { method: 'POST', headers: { authorization: o.admin } })
    await new Promise((r) => setTimeout(r, 500))
    assert.deepEqual(await liste('masa_beklemeleri', `masa="${masa.id}"`), [])
  })
})

describe('unutulan masa', () => {
  const okumalar = {
    'müşteri sorgusu': (masa) => bak(masa),
    'panel sorgusu': () => servo('personel/hesaplar', { method: 'GET', ...personel() }),
    'dakikalık görev': async () => {
      await fetch(`${o.url}/api/crons/bos_masa`, { method: 'POST', headers: { authorization: o.admin } })
      await new Promise((r) => setTimeout(r, 500))
    },
  }
  for (const [ad, oku] of Object.entries(okumalar)) {
    test(`siparişsiz masa 10 dakika hareketsizse kapanır (${ad}); 9 dakikada kapanmaz`, async () => {
      const masa = await yeniMasa()
      const c = cihaz()
      const k = await kim(masa, c)
      oldu(await servo(`personel/masa/${masa.id}/adsiz`, personel()))
      await eskit(k.oturum, 9)
      await oku(masa)
      assert.equal(await durumu(k.oturum), 'acik')
      await eskit(k.oturum, 11)
      await oku(masa)
      assert.equal(await durumu(k.oturum), 'kapali', 'adsız kişi engellemez')
      // kendiliğinden kapanan masa bekleme koymaz
      oldu(await katil(masa, c))
    })
  }

  test('adsız kişi eklemek hareket sayılmaz; çağrı sayılır', async () => {
    const masa = await yeniMasa()
    const k = await kim(masa)
    await eskit(k.oturum, 9)
    const eski = (await o.oku('masa_oturumlari', k.oturum)).son_hareket
    await servo(`personel/masa/${masa.id}/adsiz`, personel())
    assert.equal((await o.oku('masa_oturumlari', k.oturum)).son_hareket, eski)
    oldu(await servo('cagri', { misafir: k.misafir, body: { tur: 'garson' } }))
    assert.notEqual((await o.oku('masa_oturumlari', k.oturum)).son_hareket, eski)
  })

  test('siparişi olan masa kapanmaz; 30 dakika hareketsizse panelde işaretlenir', async () => {
    const masa = await yeniMasa()
    const k = await kim(masa)
    await eskit(k.oturum, 31)
    const s = await siparis(k)
    oldu(s)
    const isaret = async () => (await servo('personel/hesaplar', { method: 'GET', ...personel() })).body.hesaplar[k.oturum].hareketsiz
    assert.equal(await isaret(), false, 'sipariş saati yeniler')
    await eskit(k.oturum, 29)
    assert.equal(await isaret(), false)
    await eskit(k.oturum, 31)
    assert.equal(await isaret(), true)
    await eskit(k.oturum, 600)
    await bak(masa)
    await okumalar['dakikalık görev']()
    assert.equal(await durumu(k.oturum), 'acik')
    // personelin durum ilerletmesi de hareket
    oldu(await servo(`personel/siparis/${s.body.id}/durum`, { ...personel(), body: { durum: 'hazirlaniyor' } }))
    assert.equal(await isaret(), false)
  })

  test('bütün siparişi iptal edilen masa boş sayılır', async () => {
    const masa = await yeniMasa()
    const k = await kim(masa)
    const s = await siparis(k)
    oldu(await servo(`personel/siparis/${s.body.id}/durum`, { ...personel(), body: { durum: 'iptal' } }))
    await eskit(k.oturum, 11)
    await bak(masa)
    assert.equal(await durumu(k.oturum), 'kapali')
  })
})

describe('bot tavanı', () => {
  test('oturum başına dakikada 60 sipariş; normal sayı engellenmez', async () => {
    const masa = await yeniMasa()
    const k = await kim(masa)
    for (let i = 0; i < 60; i++) oldu(await siparis(k), `sipariş ${i + 1}`)
    assert.equal(kod(await siparis(k)), 'cok_siparis')
    oldu(await siparis(await kim(await yeniMasa())), 'başka oturum')
  })

  test('masa başına 10 dakikada 30 açılış; personel açabilir', async () => {
    const masa = await yeniMasa()
    for (let i = 0; i < 30; i++) {
      oldu(await katil(masa), `açılış ${i + 1}`)
      await kapat(masa)
    }
    assert.equal(kod(await katil(masa)), 'cok_acilis')
    oldu(await ac(masa))
    oldu(await katil(masa), 'açık masaya katılmak açılış sayılmaz')
    oldu(await katil(await yeniMasa()), 'başka masa')
  })

  test('masada en çok 20 kişi', async () => {
    const masa = await yeniMasa()
    for (let i = 0; i < 20; i++) oldu(await katil(masa))
    assert.equal(kod(await katil(masa)), 'masa_dolu')
  })
})

test('PocketBase istek günlüğü IP tutmaz', async () => {
  const r = await fetch(`${o.url}/api/settings`, { headers: { authorization: o.admin } })
  const ayar = await r.json()
  assert.equal(ayar.logs.logIP, false)
  assert.equal(ayar.rateLimits.enabled, false, 'yerleşik sınırlayıcı IP kullanır')
})
