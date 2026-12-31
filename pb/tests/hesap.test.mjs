// SPEC bölüm 5: hesap kuralları (saf hesap). Beklenen sayılar elle hesaplanmış sabitlerdir.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const { bol, hesapla } = createRequire(import.meta.url)('../pb_hooks/hesap.js')

const kalem = (birim, adet = 1, farklar = [], birim_paylari = []) => ({ birim_fiyat_kurus: birim, adet, fiyat_farklari: farklar, birim_paylari })
const siparis = (misafir, kalemler, durum = 'teslim') => ({ misafir, durum, kalemler })
const hesap = (ek) => hesapla({ siparisler: [], misafirler: ['a', 'b', 'c'], kisi: 0, odemeler: [], ...ek })
const paylar = (satirlar) => satirlar.map((s) => [s.misafir, s.pay, s.borc])
const topla = (x) => x.reduce((t, v) => t + v, 0)

test('artan kuruşlar ilk kişilere birer birer gider; toplam her zaman tutar', () => {
  assert.deepEqual(bol(10000, 3), [3334, 3333, 3333])
  assert.deepEqual(bol(2, 3), [1, 1, 0])
  assert.deepEqual(bol(0, 2), [0, 0])
  for (const tutar of [1, 99, 100, 10001, 999999]) {
    for (let n = 1; n <= 50; n++) {
      const p = bol(tutar, n)
      assert.equal(p.length, n)
      assert.equal(topla(p), tutar)
      assert.ok(p.every(Number.isInteger) && Math.max(...p) - Math.min(...p) <= 1)
    }
  }
})

test('kalem tutarı = (birim + seçenek farkları) × adet; iptal edilen sipariş girmez', () => {
  const h = hesap({
    siparisler: [
      siparis('a', [kalem(15000, 2, [6000, -500])], 'yeni'),
      siparis('b', [kalem(9000)], 'hazirlaniyor'),
      siparis('b', [kalem(100)], 'hazir'),
      siparis('c', [kalem(50000)], 'iptal'),
    ],
  })
  assert.equal(h.toplam, 50100)
  assert.deepEqual(paylar(h.kendi), [['a', 41000, 41000], ['b', 9100, 9100], ['c', 0, 0]])
})

test('herkes kendi yediğini: ortak kalem seçilenlere katılma sırasıyla bölünür', () => {
  // c'nin ısmarladığı tatlı b ile a arasında: sıra seçim sırası değil katılma sırasıdır
  const h = hesap({ siparisler: [siparis('c', [kalem(10001, 1, [], [['b', 'a']])]), siparis('a', [kalem(500)])] })
  assert.deepEqual(paylar(h.kendi), [['a', 5501, 5501], ['b', 5000, 5000], ['c', 0, 0]])
  assert.equal(topla(h.kendi.map((s) => s.pay)), h.toplam)
})

test('eşit böl: kişi sayısı girilmişse o, yoksa misafir sayısı', () => {
  const siparisler = [siparis('a', [kalem(10000)])]
  assert.deepEqual(paylar(hesap({ siparisler }).esit), [['a', 3334, 3334], ['b', 3333, 3333], ['c', 3333, 3333]])
  const dort = hesap({ siparisler, kisi: 4 })
  assert.deepEqual(paylar(dort.esit), [['a', 2500, 2500], ['b', 2500, 2500], ['c', 2500, 2500], [null, 2500, 2500]])
  assert.equal(dort.kisi, 4)
  assert.equal(hesap({ siparisler, kisi: 2 }).esit.length, 2)
  assert.deepEqual(hesap({ misafirler: [] }).esit, [])
})

test('ödenen düşülür; kalan güncellenir; kimse hesaptan fazlasını borçlanmaz', () => {
  const siparisler = [siparis('a', [kalem(9000)]), siparis('b', [kalem(3000)])]
  const h = hesap({ siparisler, misafirler: ['a', 'b'], odemeler: [{ misafir: 'a', tutar_kurus: 9000 }] })
  assert.deepEqual([h.toplam, h.odenen, h.kalan, h.fazla], [12000, 9000, 3000, 0])
  assert.deepEqual(paylar(h.kendi), [['a', 9000, 0], ['b', 3000, 3000]])
  // a kendi yediğini ödedi; yöntem eşite dönerse b'nin borcu kalanı aşamaz
  assert.deepEqual(paylar(h.esit), [['a', 6000, 0], ['b', 6000, 3000]])
})

test('kişiye bağlı olmayan ödemeler adsız paylara sırayla sayılır', () => {
  const siparisler = [siparis('a', [kalem(9000)])]
  const h = hesap({ siparisler, misafirler: ['a'], kisi: 3, odemeler: [{ misafir: '', tutar_kurus: 3000 }] })
  assert.deepEqual(h.esit.map((s) => [s.misafir, s.odenen, s.borc]), [['a', 0, 3000], [null, 3000, 0], [null, 0, 3000]])
  assert.equal(h.kisisiz, 3000)
  assert.equal(h.kalan, 6000)
})

test('ödemeden sonra sipariş iptal edilirse fazla ödeme görünür, kalan eksiye düşmez', () => {
  const h = hesap({ siparisler: [siparis('a', [kalem(5000)], 'iptal')], odemeler: [{ misafir: 'a', tutar_kurus: 5000 }] })
  assert.deepEqual([h.toplam, h.kalan, h.fazla], [0, 0, 5000])
  assert.ok(h.kendi.every((s) => s.borc === 0))
})

test('adet başına atama: her adet ayrı kişiye yazılabilir; boş adet ısmarlayanındır', () => {
  // 3 × 5000: biri adsız x'e, biri a ile x'e ortak, biri kimseye atanmamış (a ısmarladı)
  const h = hesap({ misafirler: ['a', 'x'], siparisler: [siparis('a', [kalem(5000, 3, [], [['x'], ['x', 'a']])])] })
  assert.deepEqual(paylar(h.kendi), [['a', 7500, 7500], ['x', 7500, 7500]])
})

test('aynı kişilerce paylaşılan adetler birlikte bölünür: kuruş artanı adet sayısıyla büyümez', () => {
  const h = hesap({ siparisler: [siparis('a', [kalem(5000, 2, [], [['a', 'b', 'c'], ['c', 'b', 'a']])])] })
  assert.deepEqual(h.kendi.map((s) => s.pay), [3334, 3333, 3333])
})

test('adetten fazla ya da masada olmayan kişiye yazılmış atama yok sayılır', () => {
  const h = hesap({ siparisler: [siparis('a', [kalem(5000, 1, [], [['gitti'], ['b']])])] })
  assert.deepEqual(h.kendi.map((s) => s.pay), [5000, 0, 0])
})

test('parça parça ödemeler toplanır', () => {
  const siparisler = [siparis('a', [kalem(9000)])]
  const h = hesap({ siparisler, misafirler: ['a'], odemeler: [{ misafir: 'a', tutar_kurus: 2500 }, { misafir: 'a', tutar_kurus: 1500 }] })
  assert.deepEqual(h.kendi.map((s) => [s.pay, s.odenen, s.borc]), [[9000, 4000, 5000]])
  const esit = hesap({ siparisler, misafirler: ['a'], kisi: 3, odemeler: [{ misafir: '', tutar_kurus: 1000 }, { misafir: '', tutar_kurus: 2500 }] })
  assert.deepEqual(esit.esit.map((s) => [s.odenen, s.borc]), [[0, 3000], [3000, 0], [500, 2500]])
})

test('satır borçlarının toplamı her zaman kalana eşit: kimseden fazlası istenmez', () => {
  const siparisler = [siparis('a', [kalem(9000)]), siparis('b', [kalem(3000)])]
  const durumlar = []
  for (const kisi of [0, 1, 2, 3, 7]) {
    for (const odemeler of [[], [{ misafir: 'a', tutar_kurus: 6000 }], [{ misafir: 'b', tutar_kurus: 4000 }], [{ misafir: '', tutar_kurus: 11999 }]]) {
      durumlar.push(hesap({ siparisler, misafirler: ['a', 'b'], kisi, odemeler }))
    }
  }
  for (const h of durumlar) {
    for (const yontem of ['kendi', 'esit']) {
      // eşit bölmede masadakilerden az kişi girilmişse de toplam tutar
      assert.equal(topla(h[yontem].map((s) => s.borc)), h.kalan, `${yontem} ${JSON.stringify(h)}`)
    }
  }
})
