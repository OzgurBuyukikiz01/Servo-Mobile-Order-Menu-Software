import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { after, before, describe, test } from 'node:test'
import PocketBase from 'pocketbase'
import { aktar, coz, kurus } from '../aktar.mjs'
import { ortamKur } from './ortam.mjs'

const BASLIK = 'kategori;ad;fiyat;alerjenler;fotograf;secenekler'
const csv = (...satirlar) => Buffer.from([BASLIK, ...satirlar].join('\r\n'))
const urunler = (plan) => plan.kategoriler.flatMap((k) => k.urunler)
const hata = (plan, satir, desen) => {
  assert.ok(plan.hatalar.some((h) => h.satir === satir && desen.test(h.mesaj)), JSON.stringify(plan.hatalar))
}

test('fiyat doğrudan kuruşa okunur', () => {
  assert.equal(kurus('149,90'), 14990)
  assert.equal(kurus('149,9'), 14990)
  assert.equal(kurus('150'), 15000)
  assert.equal(kurus('1.250,00'), 125000)
  assert.equal(kurus('0,29'), 29)
  for (const yanlis of ['149.90', '1.25', '1,250.00', '149,999', '-5', '150 TL', '']) assert.equal(kurus(yanlis), null, yanlis)
})

test('başında BOM olan dosya okunur', () => {
  const plan = coz(Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), csv('Kahve;Latte;150;;;')]))
  assert.deepEqual(plan.hatalar, [])
  assert.equal(plan.kategoriler[0].ad, 'Kahve')
})

test('UTF-8 olmayan dosyada anlaşılır hata', () => {
  // "Tatlı" Windows-1254: ı = 0xFD
  const latin = Buffer.concat([Buffer.from(`${BASLIK}\r\nTatl`), Buffer.from([0xfd]), Buffer.from(';Kek;10;;;')])
  assert.throws(() => coz(latin), /UTF-8 değil.*CSV UTF-8/s)
})

test('boş satır atlanır; satır numaraları kaymaz', () => {
  const plan = coz(csv('Kahve;Latte;150;;;', '', ';;;;;', 'Kahve;Mocha;abc;;;', ''))
  assert.equal(urunler(plan).length, 1)
  assert.equal(plan.hatalar.length, 1)
  hata(plan, 5, /fiyat/)
})

test('bilinmeyen alerjen adı satır hatasıdır', () => {
  const plan = coz(csv('Kahve;Latte;150;süt, gluteen;;'))
  hata(plan, 2, /alerjen.*gluteen/)
})

test('alerjen Türkçe, İngilizce ya da anahtar adıyla yazılır', () => {
  const plan = coz(csv('Kahve;Latte;150;SÜT, egg, sert_kabuklu, Yer Fıstığı;;'))
  assert.deepEqual(urunler(plan)[0].alerjenler, ['sut', 'yumurta', 'sert_kabuklu', 'yerfistigi'])
})

test('tırnaklı alan, görünmez karakter ve ayrık harf temizlenir', () => {
  const plan = coz(csv('"Kahve";"La\u200btte; ""büyük""\u00a0";150;;;', 'Tatli\u0302;Kek;10;;;'))
  assert.equal(urunler(plan)[0].ad, 'Latte; "büyük"')
  assert.equal(plan.kategoriler[1].ad, 'Tatlî')
})

test('dil sütunları kalıpla okunur: ru için kod değişikliği gerekmez', () => {
  const plan = coz(Buffer.from(
    'kategori;kategori_ru;ad;ad_ru;fiyat;secenekler;secenekler_ru\n' +
    'Kahve;Кофе;Latte;Латте;150;Süt: Bitkisel süt=60 / Yulaf=40,50;Молоко: Растительное / Овсяное',
  ))
  assert.deepEqual(plan.hatalar, [])
  const [urun] = urunler(plan)
  assert.deepEqual(plan.kategoriler[0].ceviriler, { ru: 'Кофе' })
  assert.deepEqual(urun.ceviriler.ad, { ru: 'Латте' })
  assert.deepEqual(urun.gruplar[0].secenekler.map((s) => [s.ad, s.fiyat_farki_kurus, s.ceviriler.ru]),
    [['Bitkisel süt', 6000, 'Растительное'], ['Yulaf', 4050, 'Овсяное']])
})

test('hatalar: bilinmeyen sütun, yinelenen ürün, uyuşmayan seçenek çevirisi, fiyatsız seçenek, eksik fotoğraf', () => {
  assert.throws(() => coz(Buffer.from('kategori;ad;fiyatı\nKahve;Latte;1')), /sütun.*fiyatı/s)
  assert.throws(() => coz(Buffer.from('kategori,ad,fiyat\nKahve,Latte,1')), /noktalı virgül/)
  hata(coz(csv('Kahve;Latte;150;;;', 'Kahve;latte;150;;;')), 3, /iki kez/)
  hata(coz(csv('Kahve;Latte;150;;;Süt: Bitkisel süt')), 2, /seçenek/)
  hata(coz(Buffer.from('kategori;ad;fiyat;secenekler;secenekler_en\nK;A;1;Süt: B=1;Milk: B / C')), 2, /secenekler_en/)
  hata(coz(csv('Kahve;Latte;150;;yok.jpg;'), { fotografVar: () => false }), 2, /fotoğraf/)
})

describe('yazma', () => {
  let o, pb, bos
  before(async () => {
    o = await ortamKur()
    pb = new PocketBase(o.url)
    pb.authStore.save(o.admin)
    pb.autoCancellation(false)
    bos = (await o.ekle('isletmeler', { ad: 'Boş', kisa_ad: 'bos', aktif: true })).id
  })
  after(() => o.kapat())

  const say = async (tablo) => (await pb.collection(tablo).getList(1, 1, { filter: pb.filter('isletme = {:i}', { i: bos }) })).totalItems
  const toplam = async () => Promise.all(['kategoriler', 'urunler', 'secenek_gruplari', 'secenekler', 'ceviriler'].map(say))

  test('menüsü dolu işletme reddedilir', async () => {
    await assert.rejects(aktar(pb, o.A.isletme.id, coz(csv('Yeni;Ürün;1;;;'))), /boş değil/)
  })

  test('hatalı satır varsa hiçbir şey yazılmaz', async () => {
    await assert.rejects(aktar(pb, bos, coz(csv('Kahve;Latte;150;;;', 'Kahve;Mocha;x;;;'))), /hatalı/)
    assert.deepEqual(await toplam(), [0, 0, 0, 0, 0])
  })

  test('yarıda kalan yazma geri alınır', async () => {
    const plan = coz(csv('Kahve;Latte;150;;;Süt: Soya=1', 'Kahve;Mocha;150;;bozuk.png;'))
    await assert.rejects(aktar(pb, bos, plan, { fotografOku: () => Buffer.from('bu bir görsel değil') }))
    assert.deepEqual(await toplam(), [0, 0, 0, 0, 0])
  })

  test('örnek dosya yüklenir: sıra, seçenek ve çeviriler', async () => {
    const plan = coz(readFileSync(new URL('../../docs/ornek-menu/menu.csv', import.meta.url)))
    assert.deepEqual(plan.hatalar, [])
    await aktar(pb, bos, plan)
    assert.deepEqual(await toplam(), [3, 4, 3, 4, 16])
    const latte = await pb.collection('urunler').getFirstListItem(pb.filter('isletme = {:i} && ad = "Latte"', { i: bos }))
    assert.equal(latte.fiyat_kurus, 15000)
    assert.equal(latte.sira, 1)
    assert.deepEqual(latte.alerjenler, ['sut'])
  })
})
