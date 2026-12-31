// SPEC 3.7: sepet hareketi, kapanan masanın sepeti, parola değiştirme.
import assert from 'node:assert/strict'
import { after, before, describe, test } from 'node:test'
import { ortamKur } from './ortam.mjs'

const PAROLA = 'test-parolasi-123'
let o, A, B
before(async () => { o = await ortamKur(); ({ A, B } = o) })
after(() => o?.kapat())

async function istek(yol, { method = 'POST', token, qr, misafir, sepet, body } = {}) {
  const headers = { 'content-type': 'application/json', 'X-Cihaz': `cihaz-${Math.random().toString(36).slice(2)}`.padEnd(32, 'x') }
  if (token) headers.authorization = token
  if (qr) headers['X-QR'] = qr
  if (misafir) headers['X-Misafir'] = misafir
  if (sepet) headers['X-Sepet-Oturum'] = sepet
  const r = await fetch(`${o.url}/api/${yol}`, { method, headers, body: body && JSON.stringify(body) })
  const metin = await r.text()
  return { status: r.status, body: metin ? JSON.parse(metin) : null }
}
const oldu = (r, ne = '') => { assert.equal(r.status, 200, `${ne} ${r.status} ${JSON.stringify(r.body)}`); return r.body }
const reddedildi = (r, ne = '') => assert.ok([400, 401, 403, 404].includes(r.status), `${ne} ${r.status} ${JSON.stringify(r.body)}`)
const kod = (r) => r.body?.message?.replace(/\.$/, '').toLowerCase()
const yaz = (tablo, id, body) => o.api('PATCH', `${tablo}/records/${id}`, { token: o.admin, body })
const once = (saniye) => new Date(Date.now() - saniye * 1000).toISOString().replace('T', ' ')
const yas = async (oturum) => (Date.now() - Date.parse((await o.oku('masa_oturumlari', oturum)).son_hareket.replace(' ', 'T'))) / 1000

describe('sepet hareketi boş masanın süresini yeniler', () => {
  const masa = () => A.masalar[2]
  async function otur(X = A) {
    const m = X.masalar[2]
    await istek(`servo/personel/masa/${m.id}/kapat`, { token: X.garson.token })
    const k = oldu(await istek('servo/katil', { qr: m.qr, body: { takma_ad: 'Ece' } }))
    return { qr: m.qr, misafir: k.anahtar, oturum: k.oturum }
  }
  const sepet = (kim) => istek('servo/sepet', kim)

  test('9 dakikadır sessiz boş masa, sepet hareketiyle açık kalır', async () => {
    const g = await otur()
    await yaz('masa_oturumlari', g.oturum, { son_hareket: once(9 * 60) })
    oldu(await sepet(g))
    assert.ok((await yas(g.oturum)) < 5)
  })

  test('sunucu en fazla dakikada bir yazar', async () => {
    const g = await otur()
    await yaz('masa_oturumlari', g.oturum, { son_hareket: once(30) })
    oldu(await sepet(g))
    assert.ok((await yas(g.oturum)) >= 29)
    await yaz('masa_oturumlari', g.oturum, { son_hareket: once(61) })
    oldu(await sepet(g))
    assert.ok((await yas(g.oturum)) < 5)
  })

  test('yalnız o masanın açık oturumundaki misafir yeniler', async () => {
    const g = await otur()
    const baska = await otur(B)
    await yaz('masa_oturumlari', g.oturum, { son_hareket: once(5 * 60) })
    for (const [ne, kim] of [
      ['misafirsiz', { qr: g.qr }], ['QR\'sız', { misafir: g.misafir }], ['başka işletme', { qr: g.qr, misafir: baska.misafir }],
      ['başka masanın QR\'ı', { qr: A.masalar[0].qr, misafir: g.misafir }], ['personel', { qr: g.qr, token: A.garson.token }],
    ]) reddedildi(await sepet(kim), ne)
    assert.ok((await yas(g.oturum)) > 250)
    await istek(`servo/personel/masa/${masa().id}/kapat`, { token: A.garson.token })
    reddedildi(await sepet(g), 'kapalı masa')
  })

  test('süresi dolmuş boş masayı sepet hareketi diriltmez', async () => {
    const g = await otur()
    await yaz('masa_oturumlari', g.oturum, { son_hareket: once(11 * 60) })
    reddedildi(await sepet(g))
    assert.equal((await o.oku('masa_oturumlari', g.oturum)).durum, 'kapali')
  })

  test('saklanan sepeti boş masanın kapanışı değil, personelin kapatması siler', async () => {
    const durum = async (eski, m = masa()) => oldu(await istek('servo/oturum', { method: 'GET', qr: m.qr, sepet: eski })).sepet_sil
    const g = await otur()
    assert.equal(await durum(g.oturum), false, 'açık oturum')
    // boş masa kendiliğinden kapanır: sepet kalır
    await yaz('masa_oturumlari', g.oturum, { son_hareket: once(11 * 60) })
    assert.equal(await durum(g.oturum), false, 'kendiliğinden kapandı')
    // sonradan başkaları oturur, personel kapatır: eski sepet de düşer
    const h = await otur()
    assert.equal(await durum(g.oturum), false)
    await istek(`servo/personel/masa/${masa().id}/kapat`, { token: A.garson.token })
    assert.equal(await durum(h.oturum), true, 'personel kapattı')
    assert.equal(await durum(g.oturum), true, 'arada personel kapattı')
    // başka masanın oturumu (o masada da kapatma olsa) ve uydurma kimlik bir şey söylemez
    await istek(`servo/personel/masa/${A.masalar[0].id}/kapat`, { token: A.garson.token })
    assert.equal(await durum(h.oturum, A.masalar[0]), false)
    assert.equal(await durum('yokboylebirsey0'), false)
  })
})

describe('parola değiştirme', () => {
  const giris = (email, password) => istek('collections/users/auth-with-password', { body: { identity: email, password } })
  const degistir = (kim, id, oldPassword, password) =>
    istek(`collections/users/records/${id}`, { method: 'PATCH', token: kim, body: { oldPassword, password, passwordConfirm: password } })
  async function yeniKisi(rol, zorunlu = false) {
    const email = `${rol}-${Math.random().toString(36).slice(2, 8)}@ornek.test`
    const user = (await o.api('POST', 'users/records', { token: o.admin, body: { email, password: PAROLA, passwordConfirm: PAROLA } })).body
    const p = (await o.api('POST', 'personel/records', { token: o.admin, body: { isletme: A.isletme.id, kullanici: user.id, rol, durum: 'aktif', parola_zorunlu: zorunlu } })).body
    return { email, id: user.id, personel: p.id, token: (await giris(email, PAROLA)).body.token }
  }

  test('sahip ve garson kendi parolasını değiştirir; eski oturum ve eski parola geçmez', async () => {
    for (const rol of ['sahip', 'garson']) {
      const k = await yeniKisi(rol)
      oldu(await degistir(k.token, k.id, PAROLA, 'yepyeni-parola-1'), rol)
      reddedildi(await istek('servo/personel/hesaplar', { method: 'GET', token: k.token }), 'eski oturum')
      reddedildi(await giris(k.email, PAROLA))
      oldu(await giris(k.email, 'yepyeni-parola-1'))
    }
  })

  test('yanlış ya da eksik eski parola reddedilir', async () => {
    const k = await yeniKisi('garson')
    reddedildi(await degistir(k.token, k.id, 'yanlis-parola', 'yepyeni-parola-1'))
    reddedildi(await istek(`collections/users/records/${k.id}`, { method: 'PATCH', token: k.token, body: { password: 'yepyeni-parola-1', passwordConfirm: 'yepyeni-parola-1' } }))
    oldu(await giris(k.email, PAROLA))
  })

  test('başkasının parolası değiştirilemez (sahip bile)', async () => {
    const k = await yeniKisi('garson')
    for (const [ne, token] of [['sahip', A.sahip.token], ['garson', A.garson.token], ['başka işletme', B.sahip.token], ['girişsiz', undefined]]) {
      reddedildi(await degistir(token, k.id, PAROLA, 'yepyeni-parola-1'), ne)
    }
    oldu(await giris(k.email, PAROLA))
  })

  test('zorunlu değişim bitmeden hiçbir iş yapılamaz; yeni parola eskisinden farklı olmalı', async () => {
    const k = await yeniKisi('sahip', true)
    const kendi = () => istek(`collections/personel/records?filter=${encodeURIComponent(`kullanici="${k.id}"`)}&expand=isletme`, { method: 'GET', token: k.token })
    assert.equal(oldu(await kendi()).items[0].parola_zorunlu, true)
    for (const [yol, ek] of [
      ['collections/urunler/records', { method: 'GET' }], ['collections/masalar/records', { method: 'GET' }],
      ['servo/personel/hesaplar', { method: 'GET' }], [`servo/personel/masa/${A.masalar[2].id}/ac`, {}],
      [`collections/urunler/records/${A.urun.id}`, { method: 'PATCH', body: { ad: 'x' } }],
      [`collections/personel/records/${k.personel}`, { method: 'PATCH', body: { parola_zorunlu: false } }],
      ['realtime', { body: { clientId: 'x', subscriptions: ['siparisler'] } }],
    ]) {
      const r = await istek(yol, { token: k.token, ...ek })
      assert.equal(r.status, 403, `${yol} ${r.status}`)
      assert.equal(kod(r), 'parola_degismeli', yol)
    }
    assert.equal(kod(await degistir(k.token, k.id, PAROLA, PAROLA)), 'parola_ayni')
    reddedildi(await degistir(k.token, k.id, 'yanlis-parola', 'yepyeni-parola-1'))
    assert.equal((await o.oku('personel', k.personel)).parola_zorunlu, true)
    oldu(await degistir(k.token, k.id, PAROLA, 'yepyeni-parola-1'))
    assert.equal((await o.oku('personel', k.personel)).parola_zorunlu, false)
    const yeni = (await giris(k.email, 'yepyeni-parola-1')).body.token
    oldu(await istek('servo/personel/hesaplar', { method: 'GET', token: yeni }))
  })

  test('sahip garsonun zorunluluk işaretini yazamaz', async () => {
    const r = await istek(`collections/personel/records/${A.garson.personel.id}`, { method: 'PATCH', token: A.sahip.token, body: { parola_zorunlu: true } })
    reddedildi(r)
    assert.equal((await o.oku('personel', A.garson.personel.id)).parola_zorunlu, false)
  })

  test('yöneticinin parola yazması zorunluluğu kaldırmaz', async () => {
    const k = await yeniKisi('sahip', true)
    await yaz('users', k.id, { password: 'yonetici-verdi-1', passwordConfirm: 'yonetici-verdi-1' })
    assert.equal((await o.oku('personel', k.personel)).parola_zorunlu, true)
  })
})
