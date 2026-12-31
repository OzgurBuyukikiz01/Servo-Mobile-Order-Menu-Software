// Canlı güncelleme: X-Misafir başlığıyla abone olan müşteri yalnızca kendi masasının olaylarını alır.
// Web uygulamasıyla aynı yol: PocketBase JS SDK'nın subscribe çağrısı.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import PocketBase from 'pocketbase'
import { ortamKur } from './ortam.mjs'

const TABLOLAR = ['siparisler', 'siparis_kalemleri', 'kalem_secenekleri']
let o, A, B
const aboneler = []

// başlıklarla üç tabloya abone olur; gelen olayları "eylem kayitId" olarak biriktirir
async function abone(headers) {
  const pb = new PocketBase(o.url)
  pb.autoCancellation(false)
  aboneler.push(pb)
  const gelen = []
  for (const tablo of TABLOLAR) {
    await pb.collection(tablo).subscribe('*', (e) => gelen.push(`${e.action} ${e.record.id}`), { headers })
  }
  return gelen
}
const bekle = (ms) => new Promise((r) => setTimeout(r, ms))
async function gelene(liste, olay) {
  for (let i = 0; i < 50 && !liste.includes(olay); i++) await bekle(100)
  assert.ok(liste.includes(olay), `gelmedi: ${olay}; gelenler: ${liste.join(', ')}`)
}
const degistir = async (tablo, id, body) => {
  const res = await o.api('PATCH', `${tablo}/records/${id}`, { token: o.admin, body })
  assert.equal(res.status, 200, JSON.stringify(res.body))
}

before(async () => {
  o = await ortamKur()
  ;({ A, B } = o)
})
after(async () => {
  for (const pb of aboneler) await pb.realtime.unsubscribe()
  await o?.kapat()
})

test('müşteri kendi masasının sipariş değişikliğini canlı alır, başka masanınkini almaz', async () => {
  const kendi = await abone({ 'X-Misafir': A.acik.misafir.anahtar })
  const komsu = await abone({ 'X-Misafir': A.diger.misafir.anahtar })
  const yabanci = await abone({ 'X-Misafir': B.acik.misafir.anahtar })
  const basliksiz = await abone({})
  const yalnizQr = await abone({ 'X-QR': A.masalar[0].qr })

  // önce komşu masada değişiklik, sonra kendi masasında: ikincisi geldiğinde birincisi de gelmiş olurdu
  const olaylar = async (masa) => {
    await degistir('siparisler', masa.siparis.id, { durum: 'hazirlaniyor' })
    await degistir('siparis_kalemleri', masa.kalem.id, { adet: 3 })
    const yeni = await o.ekle('siparisler', { oturum: masa.oturum.id, misafir: masa.misafir.id, durum: 'yeni' })
    const kalem = await o.ekle('siparis_kalemleri', { siparis: yeni.id, urun: A.urun.id, adet: 1 })
    const secim = await o.ekle('kalem_secenekleri', { siparis_kalemi: kalem.id, secenek: A.secenek.id })
    const sil = await o.api('DELETE', `siparisler/records/${yeni.id}`, { token: o.admin })
    assert.equal(sil.status, 204)
    return [
      `update ${masa.siparis.id}`, `update ${masa.kalem.id}`, `create ${yeni.id}`,
      `create ${kalem.id}`, `create ${secim.id}`, `delete ${yeni.id}`,
    ]
  }
  const komsununki = await olaylar(A.diger)
  const kendisinin = await olaylar(A.acik)

  for (const olay of kendisinin) await gelene(kendi, olay)
  for (const olay of komsununki) await gelene(komsu, olay)
  await bekle(500)
  for (const olay of komsununki) assert.ok(!kendi.includes(olay), `komşu masanın olayı sızdı: ${olay}`)
  for (const olay of kendisinin) assert.ok(!komsu.includes(olay), `kendi olayı komşuya gitti: ${olay}`)
  assert.deepEqual(yabanci, [], 'başka işletmenin misafiri')
  assert.deepEqual(basliksiz, [], 'başlıksız abone')
  assert.deepEqual(yalnizQr, [], 'yalnız QR anahtarlı abone')
})

test('oturum kapanınca müşteriye olay gitmez', async () => {
  const kendi = await abone({ 'X-Misafir': A.acik.misafir.anahtar })
  const komsu = await abone({ 'X-Misafir': A.diger.misafir.anahtar })
  await degistir('masa_oturumlari', A.acik.oturum.id, { durum: 'kapali' })
  await degistir('siparisler', A.acik.siparis.id, { durum: 'hazir' })
  await degistir('siparisler', A.diger.siparis.id, { durum: 'hazir' })
  await gelene(komsu, `update ${A.diger.siparis.id}`)
  await bekle(500)
  assert.deepEqual(kendi, [])
  await degistir('masa_oturumlari', A.acik.oturum.id, { durum: 'acik' })
})

test('işletme kapatılınca açık abonelere de olay gitmez', async () => {
  const kendi = await abone({ 'X-Misafir': A.acik.misafir.anahtar })
  const otekiIsletme = await abone({ 'X-Misafir': B.acik.misafir.anahtar })
  await degistir('isletmeler', A.isletme.id, { aktif: false })
  await degistir('siparisler', A.acik.siparis.id, { durum: 'teslim' })
  await degistir('siparisler', B.acik.siparis.id, { durum: 'teslim' })
  await gelene(otekiIsletme, `update ${B.acik.siparis.id}`)
  await bekle(500)
  assert.deepEqual(kendi, [])
  await degistir('isletmeler', A.isletme.id, { aktif: true })
})

// Müşteri telefonu ve mutfak için boş "bir şey değişti" haberi: veri taşımaz, telefon rotadan yeniden sorar.
test('masa konusu yalnızca o masanın değişikliğinde, veri taşımadan haber verir', async () => {
  const dinle = async (konu) => {
    const pb = new PocketBase(o.url)
    aboneler.push(pb)
    const gelen = []
    await pb.realtime.subscribe(konu, (e) => gelen.push(e))
    return gelen
  }
  const kendi = await dinle(`servo/masa/${A.masalar[0].id}`)
  const komsu = await dinle(`servo/masa/${A.masalar[1].id}`)
  const menu = await dinle(`servo/isletme/${A.isletme.id}`)
  const otekiMenu = await dinle(`servo/isletme/${B.isletme.id}`)
  const beklenen = async (n, ne) => {
    for (let i = 0; i < 50 && kendi.length < n; i++) await bekle(100)
    assert.ok(kendi.length >= n, `${ne}: haber gelmedi`)
  }

  await degistir('siparisler', A.acik.siparis.id, { durum: 'hazirlaniyor' })
  await beklenen(1, 'sipariş')
  await degistir('siparis_kalemleri', A.acik.kalem.id, { adet: 2 })
  await beklenen(2, 'kalem')
  await o.ekle('cagrilar', { isletme: A.isletme.id, masa: A.masalar[0].id, tur: 'garson', durum: 'bekliyor' })
  await beklenen(3, 'çağrı')
  await degistir('masa_oturumlari', A.acik.oturum.id, { durum: 'kapali' })
  await beklenen(4, 'kapanış')
  await degistir('urunler', A.urun.id, { tukendi: true })
  await bekle(500)
  assert.deepEqual(komsu, [], 'komşu masaya haber gitti')
  assert.equal(menu.length, 1, 'ürün haberi')
  assert.deepEqual(otekiMenu, [], 'başka işletmeye ürün haberi')
  assert.ok([...kendi, ...menu].every((e) => Object.keys(e).length === 0), 'haber veri taşıyor')
  await degistir('masa_oturumlari', A.acik.oturum.id, { durum: 'acik' })
  await degistir('urunler', A.urun.id, { tukendi: false })
})
