// Aşama 2 yetki kuralları ve sipariş akışı: masa talebi, katılma, sipariş, değişiklik, personel işlemleri.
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
  const headers = { 'content-type': 'application/json' }
  if (token) headers.authorization = token
  if (qr) headers['X-QR'] = qr
  if (misafir) headers['X-Misafir'] = misafir
  if (yol === 'katil') headers['X-Cihaz'] = `cihaz-${Math.random().toString(36).slice(2)}`.padEnd(32, 'x')
  const res = await fetch(`${o.url}/api/servo/${yol}`, { method, headers, body: body && JSON.stringify(body) })
  const metin = await res.text()
  return { status: res.status, body: metin ? JSON.parse(metin) : null }
}
const bak = (kim) => servo('oturum', { method: 'GET', ...kim })
const oldu = (r, ne = '') => assert.equal(r.status, 200, `${ne} ${r.status} ${JSON.stringify(r.body)}`)
const reddedildi = (r, ne = '') => assert.ok([400, 401, 403, 404].includes(r.status), `${ne} ${r.status} ${JSON.stringify(r.body)}`)
const kod = (r) => r.body?.message?.replace(/\.$/, '').toLowerCase()
const say = async (tablo, filtre) =>
  (await o.api('GET', `${tablo}/records?filter=${encodeURIComponent(filtre)}`, { token: o.admin })).body.totalItems
const degistirAdmin = (tablo, id, body) => o.api('PATCH', `${tablo}/records/${id}`, { token: o.admin, body })

const musteri = (X = A) => ({ qr: X.masalar[0].qr, misafir: X.acik.misafir.anahtar })
const personel = (X = A, rol = 'garson') => ({ token: X[rol].token })
const kalem = (X = A, ek = {}) => ({ urun: X.urun.id, adet: 1, secenekler: [], ...ek })
const siparisVer = async (X = A, kalemler = [kalem(X)]) => {
  const r = await servo('siparis', { ...musteri(X), body: { kalemler } })
  oldu(r, 'sipariş')
  return r.body.id
}
const kalemleri = async (siparis) =>
  (await o.api('GET', `siparis_kalemleri/records?filter=${encodeURIComponent(`siparis="${siparis}"`)}`, { token: o.admin })).body.items
const durumYap = (id, durum, kim = personel()) => servo(`personel/siparis/${id}/durum`, { ...kim, body: { durum } })

describe('doğrudan koleksiyon yazımı kapalı', () => {
  test('müşteri ve personel sipariş, kalem, seçenek, misafir, çağrı ve oturum yazamaz', async () => {
    for (const kim of [musteri(), personel(A, 'sahip')]) {
      for (const [tablo, body] of [
        ['siparisler', { oturum: A.acik.oturum.id, misafir: A.acik.misafir.id, durum: 'yeni' }],
        ['siparis_kalemleri', { siparis: A.acik.siparis.id, urun: A.urun.id, adet: 1 }],
        ['kalem_secenekleri', { siparis_kalemi: A.acik.kalem.id, secenek: A.secenek.id }],
        ['misafirler', { isletme: A.isletme.id, oturum: A.acik.oturum.id, takma_ad: 'x' }],
        ['cagrilar', { isletme: A.isletme.id, masa: A.masalar[0].id, tur: 'masa_ac', durum: 'bekliyor' }],
        ['masa_oturumlari', { isletme: A.isletme.id, masa: A.masalar[2].id, durum: 'acik' }],
      ]) reddedildi(await o.api('POST', `${tablo}/records`, { ...kim, body }), tablo)
      reddedildi(await o.api('PATCH', `siparisler/records/${A.acik.siparis.id}`, { ...kim, body: { durum: 'teslim' } }))
      reddedildi(await o.api('PATCH', `siparis_kalemleri/records/${A.acik.kalem.id}`, { ...kim, body: { 'birim_fiyat_kurus-': 1 } }))
    }
  })
})

describe('sipariş gönderme', () => {
  test('fiyatlar sunucudan; istemcinin fiyatı yok sayılır; not ve seçenek saklanır', async () => {
    const id = await siparisVer(A, [kalem(A, { adet: 2, not: 'soğansız', secenekler: [A.secenek.id], birim_fiyat_kurus: 1 })])
    const [k] = await kalemleri(id)
    assert.deepEqual([k.adet, k.birim_fiyat_kurus, k.not, k.isletme], [2, 15000, 'soğansız', A.isletme.id])
    const secim = (await o.api('GET', `kalem_secenekleri/records?filter=${encodeURIComponent(`siparis_kalemi="${k.id}"`)}`, { token: o.admin })).body.items
    assert.deepEqual(secim.map((s) => s.fiyat_farki_kurus), [6000])
    assert.equal((await o.oku('siparisler', id)).durum, 'yeni')
  })

  test('yalnızca QR, anahtarsız, kapalı masa ve başka işletme reddedilir', async () => {
    const body = { kalemler: [kalem()] }
    reddedildi(await servo('siparis', { qr: A.masalar[0].qr, body }), 'yalnız QR')
    reddedildi(await servo('siparis', { body }), 'anonim')
    reddedildi(await servo('siparis', { misafir: A.kapali.misafir.anahtar, body }), 'kapalı oturum')
    reddedildi(await servo('siparis', { ...musteri(), body: { kalemler: [kalem(B)] } }), 'B ürünü')
    reddedildi(await servo('siparis', { ...musteri(), body: { kalemler: [kalem(A, { secenekler: [B.secenek.id] })] } }), 'B seçeneği')
    reddedildi(await servo('siparis', { ...musteri(), body: { kalemler: [{ urun: B.urun.id, adet: 1 }] } }), 'B ürünü')
    reddedildi(await servo('siparis', { ...musteri(), body: { kalemler: [kalem(A, { secenekler: [A.baskaSecenek.id] })] } }), 'başka ürünün seçeneği')
  })

  test('biri bile geçersizse hiçbir şey yazılmaz', async () => {
    const once = await say('siparisler', `oturum="${A.acik.oturum.id}"`)
    const kalemOnce = await say('siparis_kalemleri', `isletme="${A.isletme.id}"`)
    const r = await servo('siparis', { ...musteri(), body: { kalemler: [kalem(), kalem(A, { urun: A.tukendi.id })] } })
    reddedildi(r)
    assert.equal(kod(r), 'tukendi')
    assert.equal(await say('siparisler', `oturum="${A.acik.oturum.id}"`), once)
    assert.equal(await say('siparis_kalemleri', `isletme="${A.isletme.id}"`), kalemOnce)
  })

  test('adet, not ve satır sınırları', async () => {
    for (const kalemler of [
      [], 'x', [kalem(A, { adet: 0 })], [kalem(A, { adet: -1 })], [kalem(A, { adet: 1.5 })], [kalem(A, { adet: 51 })],
      [kalem(A, { adet: '2' })], [kalem(A, { not: 'a'.repeat(201) })], Array(31).fill(kalem()),
      [kalem(A, { secenekler: [A.secenek.id, A.secenek.id] })],
    ]) reddedildi(await servo('siparis', { ...musteri(), body: { kalemler } }), JSON.stringify(kalemler).slice(0, 80))
  })

  test('tek seçimli gruptan iki şık alınmaz, zorunlu grup boş geçilmez', async () => {
    const iki = await o.ekle('secenekler', { isletme: A.isletme.id, grup: A.grup.id, ad: 'Yulaf', fiyat_farki_kurus: 4000 })
    const body = { kalemler: [kalem(A, { secenekler: [A.secenek.id, iki.id] })] }
    reddedildi(await servo('siparis', { ...musteri(), body }), 'iki şık')
    await degistirAdmin('secenek_gruplari', A.grup.id, { zorunlu: true })
    reddedildi(await servo('siparis', { ...musteri(), body: { kalemler: [kalem()] } }), 'zorunlu boş')
    await degistirAdmin('secenek_gruplari', A.grup.id, { zorunlu: false })
  })
})

describe('durum ve değişiklik', () => {
  test('personel sırayla ilerletir; atlama ve geri dönüş reddedilir', async () => {
    const id = await siparisVer()
    reddedildi(await durumYap(id, 'hazir'), 'atlama')
    reddedildi(await durumYap(id, 'teslim'), 'atlama')
    for (const d of ['hazirlaniyor', 'hazir', 'teslim']) oldu(await durumYap(id, d), d)
    for (const d of ['yeni', 'hazir', 'bitti']) reddedildi(await durumYap(id, d), d)
    reddedildi(await durumYap(id, 'iptal'), 'garson teslim iptali')
    oldu(await durumYap(id, 'iptal', personel(A, 'sahip')), 'sahip iptali')
  })

  test('başka işletmenin, bekleyen ve pasif personelin, müşterinin durum yetkisi yok', async () => {
    const id = await siparisVer()
    for (const kim of [personel(B), personel(B, 'sahip'), personel(A, 'bekleyen'), personel(A, 'pasif'), musteri(), {}]) {
      reddedildi(await durumYap(id, 'hazirlaniyor', kim))
    }
    assert.equal((await o.oku('siparisler', id)).durum, 'yeni')
  })

  test('"yeni": müşteri adedi ve notu değiştirir, satır siler, hepsi silinince iptal olur', async () => {
    const id = await siparisVer(A, [kalem(), kalem(A, { adet: 2 })])
    const [bir, iki] = (await kalemleri(id)).sort((a, b) => a.adet - b.adet)
    let r = await servo(`siparis/${id}/degistir`, { ...musteri(), body: { kalemler: [{ id: bir.id, adet: 3, not: 'az şekerli' }, { id: iki.id, adet: 0 }] } })
    oldu(r)
    assert.equal(r.body.sonuc, 'uygulandi')
    assert.deepEqual((await kalemleri(id)).map((k) => [k.adet, k.not, k.birim_fiyat_kurus]), [[3, 'az şekerli', 15000]])
    oldu(await servo(`siparis/${id}/degistir`, { ...musteri(), body: { kalemler: [{ id: bir.id, adet: 0 }] } }))
    assert.equal((await o.oku('siparisler', id)).durum, 'iptal')
    assert.equal((await kalemleri(id)).length, 1, 'iptal edilen siparişin kalemi kayıtta kalır')
  })

  test('müşteri başkasının siparişini ya da siparişte olmayan satırı değiştiremez', async () => {
    const id = await siparisVer()
    const [k] = await kalemleri(id)
    for (const kim of [{ misafir: A.diger.misafir.anahtar }, musteri(B), {}]) {
      reddedildi(await servo(`siparis/${id}/degistir`, { ...kim, body: { iptal: true } }))
    }
    reddedildi(await servo(`siparis/${id}/degistir`, { ...musteri(), body: { kalemler: [{ id: A.diger.kalem.id, adet: 2 }] } }))
    for (const adet of [-1, 1.5, 51, '2']) reddedildi(await servo(`siparis/${id}/degistir`, { ...musteri(), body: { kalemler: [{ id: k.id, adet }] } }))
    assert.equal((await o.oku('siparisler', id)).durum, 'yeni')
  })

  test('tükenen ürünün adedi artırılamaz, azaltılabilir', async () => {
    const id = await siparisVer(A, [kalem(A, { adet: 2 })])
    const [k] = await kalemleri(id)
    await degistirAdmin('urunler', A.urun.id, { tukendi: true })
    reddedildi(await servo(`siparis/${id}/degistir`, { ...musteri(), body: { kalemler: [{ id: k.id, adet: 3 }] } }))
    oldu(await servo(`siparis/${id}/degistir`, { ...musteri(), body: { kalemler: [{ id: k.id, adet: 1 }] } }))
    await degistirAdmin('urunler', A.urun.id, { tukendi: false })
  })

  test('"hazırlanıyor": tek bekleyen istek; onay uygular, ret bırakır; cevapsızken "hazır" olmaz', async () => {
    const id = await siparisVer(A, [kalem(A, { adet: 2 })])
    const [k] = await kalemleri(id)
    oldu(await durumYap(id, 'hazirlaniyor'))
    const iste = (body) => servo(`siparis/${id}/degistir`, { ...musteri(), body })
    const cevapla = (karar, kim = personel()) => servo(`personel/siparis/${id}/istek`, { ...kim, body: { karar } })

    let r = await iste({ kalemler: [{ id: k.id, adet: 1 }] })
    oldu(r)
    assert.equal(r.body.sonuc, 'istek')
    assert.equal((await kalemleri(id))[0].adet, 2)
    reddedildi(await iste({ iptal: true }), 'ikinci istek')
    reddedildi(await durumYap(id, 'hazir'), 'cevapsız istek')
    reddedildi(await cevapla('onayla', personel(B)), 'B personeli')
    oldu(await cevapla('reddet'))
    assert.equal((await kalemleri(id))[0].adet, 2)
    oldu(await iste({ kalemler: [{ id: k.id, adet: 1 }] }))
    oldu(await cevapla('onayla'))
    assert.equal((await kalemleri(id))[0].adet, 1)
    oldu(await iste({ iptal: true }))
    oldu(await cevapla('onayla'))
    assert.equal((await o.oku('siparisler', id)).durum, 'iptal')
    reddedildi(await cevapla('onayla'), 'istek yok')

    // rotalar bu durumu üretmez; superuser üretse de istek uygulanmaz
    const bitmis = await siparisVer(A, [kalem(A)])
    await degistirAdmin('siparisler', bitmis, { durum: 'teslim', degisiklik_istegi: { iptal: true } })
    reddedildi(await servo(`personel/siparis/${bitmis}/istek`, { ...personel(), body: { karar: 'onayla' } }), 'teslim edilmiş')
  })
})

describe('masa oturumu', () => {
  const masa3 = () => ({ qr: A.masalar[2].qr })
  const kapat = (masa, kim = personel()) => servo(`personel/masa/${masa}/kapat`, kim)

  test('katılma → sipariş → kapanış (açılış kuralları: masa.test.mjs)', async () => {
    reddedildi(await servo('katil', { body: { takma_ad: 'Deniz' } }), 'QR yok')
    const r = await servo('katil', { ...masa3(), body: { takma_ad: '  Deniz\u200B  ' } })
    oldu(r, 'katılma')
    assert.equal(r.body.takma_ad, 'Deniz')
    assert.ok(r.body.anahtar.length >= 20)
    for (const takma_ad of ['', '   ', 'x'.repeat(31), 'deniz', 5]) reddedildi(await servo('katil', { ...masa3(), body: { takma_ad } }), `takma ad ${takma_ad}`)

    const kim = { ...masa3(), misafir: r.body.anahtar }
    const siparis = await servo('siparis', { ...kim, body: { kalemler: [kalem()] } })
    oldu(siparis, 'yeni misafir sipariş verir')
    const gorunum = (await bak(kim)).body
    assert.equal(gorunum.misafir.takma_ad, 'Deniz')
    assert.deepEqual(gorunum.siparisler.map((s) => [s.id, s.benim, s.takma_ad, s.kalemler.length]), [[siparis.body.id, true, 'Deniz', 1]])
    assert.ok(!JSON.stringify(gorunum).includes(r.body.anahtar), 'anahtar geri dönmez')

    reddedildi(await kapat(A.masalar[2].id, personel(B)), 'B personeli kapatamaz')
    reddedildi(await kapat(A.masalar[2].id, masa3()), 'müşteri kapatamaz')
    oldu(await kapat(A.masalar[2].id))
    reddedildi(await servo('siparis', { ...kim, body: { kalemler: [kalem()] } }), 'kapandıktan sonra')
    const sonra = (await bak(kim)).body
    assert.deepEqual([sonra.acik, sonra.misafir, sonra.siparisler], [false, null, []])
  })

  test('personel elle açar; iki kez açılmaz; yabancı masa açılmaz', async () => {
    oldu(await servo(`personel/masa/${A.masalar[2].id}/ac`, personel()))
    reddedildi(await servo(`personel/masa/${A.masalar[2].id}/ac`, personel()), 'zaten açık')
    reddedildi(await servo(`personel/masa/${B.masalar[2].id}/ac`, personel()), 'B masası')
    reddedildi(await servo(`personel/masa/${A.masalar[2].id}/ac`, masa3()), 'müşteri personel rotasını kullanamaz')
    oldu(await kapat(A.masalar[2].id))
  })

  test('QR sahibi yalnızca açık mı ve talep durumunu görür; anahtar yanlışsa hiçbir sipariş görmez', async () => {
    const r = (await bak({ qr: A.masalar[0].qr })).body
    assert.deepEqual(r, { asistan: false, acik: true, bekleme: 0, oturum: null, misafir: null, hesap: null, cagrilar: [], siparisler: [] })
    const yanlis = (await bak({ qr: A.masalar[0].qr, misafir: A.diger.misafir.anahtar })).body
    assert.equal(yanlis.misafir, null, 'komşu masanın anahtarı bu masada geçmez')
    reddedildi(await bak({ qr: 'yanlis' }))
  })

  test('kapalı işletmede hiçbir rota çalışmaz', async () => {
    const id = await siparisVer()
    await degistirAdmin('isletmeler', A.isletme.id, { aktif: false })
    reddedildi(await bak(musteri()), 'oturum')
    reddedildi(await servo('katil', { qr: A.masalar[0].qr, body: { takma_ad: 'Yeni' } }), 'katil')
    reddedildi(await servo('siparis', { ...musteri(), body: { kalemler: [kalem()] } }), 'sipariş')
    reddedildi(await servo(`siparis/${id}/degistir`, { ...musteri(), body: { iptal: true } }), 'degistir')
    reddedildi(await durumYap(id, 'hazirlaniyor'), 'durum')
    reddedildi(await servo(`personel/masa/${A.masalar[2].id}/ac`, personel()), 'aç')
    reddedildi(await kapat(A.masalar[0].id), 'kapat')
    await degistirAdmin('isletmeler', A.isletme.id, { aktif: true })
  })
})
