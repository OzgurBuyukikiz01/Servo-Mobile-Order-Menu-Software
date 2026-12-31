// Çağrılar (2.7), tükendi (2.8) ve aynı anda gelen istekler. Bot tavanı ve temizlik görevi: masa.test.mjs.
import { after, before, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { ortamKur } from './ortam.mjs'

let o, A, B
before(async () => {
  o = await ortamKur()
  ;({ A, B } = o)
})
after(() => o?.kapat())

async function servo(yol, { method = 'POST', token, qr, misafir, body } = {}) {
  const headers = {}
  if (token) headers.authorization = token
  if (qr) headers['X-QR'] = qr
  if (misafir) headers['X-Misafir'] = misafir
  if (yol === 'katil') headers['X-Cihaz'] = `cihaz-${Math.random().toString(36).slice(2)}`.padEnd(32, 'x')
  const res = await fetch(`${o.url}/api/servo/${yol}`, { method, headers, body: body && JSON.stringify(body) })
  return { status: res.status, body: await res.json() }
}
const oldu = (r, ne = '') => assert.equal(r.status, 200, `${ne} ${r.status} ${JSON.stringify(r.body)}`)
const reddedildi = (r, ne = '') => assert.ok([400, 401, 403, 404].includes(r.status), `${ne} ${r.status} ${JSON.stringify(r.body)}`)
const kod = (r) => r.body?.message?.replace(/\.$/, '').toLowerCase()
const liste = async (tablo, filtre) =>
  (await o.api('GET', `${tablo}/records?perPage=200&filter=${encodeURIComponent(filtre)}`, { token: o.admin })).body.items
const degistir = (tablo, id, body) => o.api('PATCH', `${tablo}/records/${id}`, { token: o.admin, body })
const bekle = (ms) => new Promise((r) => setTimeout(r, ms))

const musteri = (X = A) => ({ qr: X.masalar[0].qr, misafir: X.acik.misafir.anahtar })
const personel = (X = A, rol = 'garson') => ({ token: X[rol].token })
const siparis = (kim = musteri()) => servo('siparis', { ...kim, body: { kalemler: [{ urun: A.urun.id, adet: 1 }] } })
const durumlar = (sonuclar) => sonuclar.map((r) => r.status).sort()
// masayı açıp yeni bir misafirle katılır; her test temiz oturumla çalışsın
async function yeniMisafir(masa, takma = 'Deniz') {
  await servo(`personel/masa/${masa.id}/kapat`, personel())
  oldu(await servo(`personel/masa/${masa.id}/ac`, personel()))
  const r = await servo('katil', { qr: masa.qr, body: { takma_ad: takma } })
  oldu(r, 'katıl')
  return { qr: masa.qr, misafir: r.body.anahtar, oturum: r.body.oturum }
}

describe('2.7 garson çağır ve hesap iste', () => {
  const cagir = (tur, kim = musteri()) => servo('cagri', { ...kim, body: { tur } })
  const bekleyen = () => liste('cagrilar', `masa="${A.masalar[0].id}" && tur!="masa_ac" && durum="bekliyor"`)
  const bak = async (kim) => (await servo('oturum', { method: 'GET', ...kim })).body

  test('yalnızca açık masadaki misafir çağırır; her türden tek bekleyen', async () => {
    await degistir('cagrilar', A.cagri.id, { durum: 'onaylandi' }) // örnek verideki bekleyen çağrı
    for (const [ne, kim] of [['yalnız QR', { qr: A.masalar[0].qr }], ['anonim', {}], ['kapalı oturum', { misafir: A.kapali.misafir.anahtar }]]) {
      reddedildi(await cagir('garson', kim), ne)
    }
    for (const tur of ['masa_ac', 'bilinmeyen', undefined]) reddedildi(await cagir(tur), `tür ${tur}`)
    assert.deepEqual(await bekleyen(), [])
    oldu(await cagir('garson'))
    const ikinci = await cagir('garson')
    reddedildi(ikinci)
    assert.equal(kod(ikinci), 'cagri_bekliyor')
    oldu(await cagir('hesap'))
    const c = await bekleyen()
    assert.deepEqual(c.map((x) => [x.tur, x.oturum, x.isletme]).sort(), [['garson', A.acik.oturum.id, A.isletme.id], ['hesap', A.acik.oturum.id, A.isletme.id]])
    assert.deepEqual((await bak(musteri())).cagrilar.sort(), ['garson', 'hesap'])
    assert.deepEqual((await bak({ qr: A.masalar[0].qr })).cagrilar, [], 'QR sahibi çağrıları görmez')
  })

  test('yalnızca kendi işletmesinin aktif personeli kapatır', async () => {
    const [c] = await bekleyen()
    const kapat = (kim) => servo(`personel/cagri/${c.id}`, kim)
    for (const kim of [personel(B), personel(A, 'pasif'), personel(A, 'bekleyen'), musteri(), {}]) reddedildi(await kapat(kim))
    oldu(await kapat(personel()))
    assert.equal((await o.oku('cagrilar', c.id)).durum, 'onaylandi')
    reddedildi(await kapat(personel()), 'ikinci kez')
  })

  test('masa kapanınca bekleyen çağrılar düşer', async () => {
    const kim = await yeniMisafir(A.masalar[2])
    oldu(await cagir('garson', kim))
    oldu(await servo(`personel/masa/${A.masalar[2].id}/kapat`, personel()))
    assert.deepEqual((await liste('cagrilar', `oturum="${kim.oturum}"`)).map((c) => c.durum), ['dustu'])
    reddedildi(await cagir('hesap', kim), 'kapandıktan sonra')
  })

  test('kapalı işletmede çağrı ve kapatma yok', async () => {
    await degistir('isletmeler', A.isletme.id, { aktif: false })
    reddedildi(await cagir('garson'))
    for (const c of await bekleyen()) reddedildi(await servo(`personel/cagri/${c.id}`, personel()))
    await degistir('isletmeler', A.isletme.id, { aktif: true })
  })
})

describe('2.8 tükendi işaretleme', () => {
  const isaretle = (kim, tukendi, urun = A.urun.id, ek = {}) => servo(`personel/urun/${urun}/tukendi`, { ...kim, body: { tukendi, ...ek } })

  test('garson ve sahip işaretler; yalnızca tükendi alanı değişir', async () => {
    for (const rol of ['garson', 'sahip']) {
      oldu(await isaretle(personel(A, rol), true, A.urun.id, { fiyat_kurus: 1, ad: 'x', aktif: false }), rol)
      const u = await o.oku('urunler', A.urun.id)
      assert.deepEqual([u.tukendi, u.fiyat_kurus, u.ad, u.aktif], [true, 15000, 'Latte', true])
      const r = await siparis()
      reddedildi(r, 'tükenen sipariş edilemez')
      assert.equal(kod(r), 'tukendi')
      oldu(await isaretle(personel(A, rol), false))
    }
  })

  test('başka işletme, pasif ve bekleyen personel, müşteri işaretleyemez', async () => {
    for (const kim of [personel(B), personel(B, 'sahip'), personel(A, 'pasif'), personel(A, 'bekleyen'), musteri(), {}]) reddedildi(await isaretle(kim, true))
    reddedildi(await isaretle(personel(), true, B.urun.id), 'B ürünü')
    for (const deger of ['evet', 1, undefined]) reddedildi(await isaretle(personel(), deger), `değer ${deger}`)
    await degistir('isletmeler', A.isletme.id, { aktif: false })
    reddedildi(await isaretle(personel(), true), 'kapalı işletme')
    await degistir('isletmeler', A.isletme.id, { aktif: true })
    assert.equal((await o.oku('urunler', A.urun.id)).tukendi, false)
  })
})

describe('aynı anda gelen istekler', () => {
  test('iki misafirin siparişi: ikisi de yazılır, kalemler karışmaz', async () => {
    const bir = await yeniMisafir(A.masalar[2], 'Bir')
    const iki = { qr: bir.qr, misafir: (await servo('katil', { qr: bir.qr, body: { takma_ad: 'İki' } })).body.anahtar }
    const gonder = (kim, adet) => servo('siparis', { ...kim, body: { kalemler: [{ urun: A.urun.id, adet, secenekler: [A.secenek.id] }] } })
    const [x, y] = await Promise.all([gonder(bir, 1), gonder(iki, 2)])
    oldu(x); oldu(y)
    for (const [r, adet] of [[x, 1], [y, 2]]) {
      const kalemler = await liste('siparis_kalemleri', `siparis="${r.body.id}"`)
      assert.deepEqual(kalemler.map((k) => [k.adet, k.birim_fiyat_kurus]), [[adet, 15000]])
      assert.equal((await liste('kalem_secenekleri', `siparis_kalemi="${kalemler[0].id}"`)).length, 1)
    }
  })

  test('çift açma, çift katılma ve çift durum değişikliği birer kez olur', async () => {
    const masa = A.masalar[2]
    await servo(`personel/masa/${masa.id}/kapat`, personel())
    const ac = () => servo(`personel/masa/${masa.id}/ac`, personel())
    assert.deepEqual(durumlar(await Promise.all([ac(), ac(), ac()])), [200, 400, 400])
    assert.equal((await liste('masa_oturumlari', `masa="${masa.id}" && durum="acik"`)).length, 1)
    const katil = () => servo('katil', { qr: masa.qr, body: { takma_ad: 'Aynı' } })
    assert.deepEqual(durumlar(await Promise.all([katil(), katil()])), [200, 400])
    const s = await siparis(musteri())
    oldu(s)
    const ilerlet = () => servo(`personel/siparis/${s.body.id}/durum`, { ...personel(), body: { durum: 'hazirlaniyor' } })
    assert.deepEqual(durumlar(await Promise.all([ilerlet(), ilerlet()])), [200, 400])
  })
})

