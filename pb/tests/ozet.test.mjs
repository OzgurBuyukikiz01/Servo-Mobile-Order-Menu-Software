// Satış özeti (SPEC 4.3): gün sınırı Türkiye saatidir (UTC+3); tutarlar kuruş tam sayı.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const { baslangiclar, ozetle } = createRequire(import.meta.url)('../pb_hooks/ozet.js')
const an = (s) => Date.parse(s)

test('gün Türkiye gece yarısında başlar; hafta bugünle birlikte son 7 gündür', () => {
  // 19 Aralık 00:30 (TR) = 18 Aralık 21:30 UTC
  assert.deepEqual(baslangiclar(an('2026-12-18T21:30:00Z')), { bugun: an('2026-12-18T21:00:00Z'), hafta: an('2026-12-12T21:00:00Z') })
  assert.deepEqual(baslangiclar(an('2026-12-18T20:59:00Z')), { bugun: an('2026-12-17T21:00:00Z'), hafta: an('2026-12-11T21:00:00Z') })
})

test('gün ve hafta toplamı ile en çok satanlar', () => {
  const simdi = an('2026-12-19T12:00:00Z')
  const kalem = (zaman, siparis, urun, adet, birim_kurus) => ({ zaman: an(zaman), siparis, urun, ad: urun.toUpperCase(), adet, birim_kurus })
  const o = ozetle([
    kalem('2026-12-19T09:00:00Z', 's1', 'latte', 2, 21000),
    kalem('2026-12-19T09:00:00Z', 's1', 'kek', 1, 9000),
    kalem('2026-12-18T20:59:59Z', 's2', 'kek', 5, 9000), // dün 23:59
    kalem('2026-12-12T21:00:00Z', 's3', 'latte', 1, 15000), // haftanın ilk anı
    kalem('2026-12-12T20:59:59Z', 's4', 'latte', 9, 15000), // hafta dışı
  ], simdi)
  assert.deepEqual(o.bugun, { toplam: 51000, siparis: 1 })
  assert.deepEqual(o.hafta, { toplam: 111000, siparis: 3 })
  assert.deepEqual(o.cokSatan, [{ ad: 'KEK', adet: 6 }, { ad: 'LATTE', adet: 3 }])
})

test('en çok 10 ürün; eşit adette ada göre sıralanır', () => {
  const kalemler = Array.from({ length: 12 }, (_, i) => ({ zaman: 0, siparis: 's', urun: `u${i}`, ad: `U${String(11 - i).padStart(2, '0')}`, adet: 1, birim_kurus: 1 }))
  const o = ozetle(kalemler, 1000)
  assert.equal(o.cokSatan.length, 10)
  assert.equal(o.cokSatan[0].ad, 'U00')
})
