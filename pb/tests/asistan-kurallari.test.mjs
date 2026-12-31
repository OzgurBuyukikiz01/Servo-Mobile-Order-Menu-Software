// Asistan kuralları (SPEC 8), saf: alerji/sağlık tanıma, cevap kalıbı, çok satanlar.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'

const { saglikMi, dogrula, alerjiListesi, cokSatanlar, modelMenusu, paraMi, kelimeVar, soruDili, dilUygun } = createRequire(import.meta.url)('../pb_hooks/asistan-kurallari.js')

const urun = (id, ad, ek = {}) => ({ id, adlar: [ad], tukendi: false, cok_satan: false, alerjenler: [], ...ek })
const MENU = [
  urun('latte0000000000', 'Latte', { cok_satan: true, alerjenler: ['sut'] }),
  urun('matcha000000000', 'Matcha', { alerjenler: [] }),
  urun('baklava00000000', 'Fıstıklı baklava', { alerjenler: ['sert_kabuklu', 'gluten'] }),
  urun('bitti0000000000', 'Cheesecake', { tukendi: true, alerjenler: ['sut'] }),
  urun('cay000000000000', '7 bitkili çay'),
]
// modelin gördüğü sıra numaraları
const [LATTE, MATCHA, BAKLAVA, BITTI, CAY] = [1, 2, 3, 4, 5]
const cevap = (ek = {}) => ({ metin: 'Latte deneyebilirsiniz.', yuz: 'acikmis', urunler: [LATTE], ...ek })
const kimlikler = (...no) => no.map((n) => MENU[n - 1].id)

test('alerji ve sağlık soruları tanınır (TR ve EN), olağan sorular tanınmaz', () => {
  for (const s of [
    'Alerjim var', 'ALERJİ', 'gluten var mı', 'Glütensiz tatlı?', 'laktoz intoleransım var', 'sütsüz içecek',
    'fındık içeriyor mu', 'İÇİNDE FISTIK VAR MI', 'içinde süt var mı', 'hamileyim ne içebilirim', 'diyabet hastasıyım',
    'şeker hastası için', 'süt bana dokunuyor', 'yumurta yiyemiyorum', 'is it gluten-free?', 'dairy free options',
    'I am allergic', "I can't eat eggs", 'does it contain nuts', 'any nuts?', 'safe during pregnancy?', 'for diabetics',
  ]) assert.equal(saglikMi(s), true, s)
  for (const s of [
    'Ne önerirsin?', 'Sütlü bir kahve istiyorum', 'En çok satan ne?', 'Soğuk bir şey', 'something sweet', 'coconut latte?',
    'Yanında ne gider?', 'What goes well with matcha?', 'donut var mı',
  ]) assert.equal(saglikMi(s), false, s)
})

test('model gerçek kimlik yerine sıra numarası görür', () => {
  const m = modelMenusu(MENU)
  assert.deepEqual(m.map((u) => u.no), [1, 2, 3, 4, 5])
  for (const u of MENU) assert.ok(!JSON.stringify(m).includes(u.id))
})

test('numara gerçek kimliğe çevrilir; listede olmayan, tükenen ve yinelenen numara atılır', () => {
  assert.deepEqual(dogrula(cevap(), MENU), { tur: 'cevap', metin: 'Latte deneyebilirsiniz.', yuz: 'acikmis', urunler: kimlikler(LATTE), cok_satan: kimlikler(LATTE) })
  const r = dogrula(cevap({ urunler: [99, BITTI, LATTE, LATTE], fazla: 1 }), MENU)
  assert.deepEqual(r.urunler, kimlikler(LATTE))
  assert.equal(r.fazla, undefined)
  assert.deepEqual(dogrula(cevap({ urunler: ['1'] }), MENU).urunler, kimlikler(LATTE), 'tırnak içinde yazılmış numara')
  for (const no of [0, -1, 6, 99, 1.5, '1.0', '', null, true, [1], 'latte0000000000', BITTI]) {
    assert.equal(dogrula(cevap({ metin: 'Bunu deneyin.', urunler: [no] }), MENU), null, `hiçbiri kalmadı: ${no}`)
  }
})

test('kalıba uymayan cevap reddedilir', () => {
  for (const [ad, ham] of [
    ['yok', null], ['dizi', []], ['yuz', cevap({ yuz: 'mutlu' })], ['urunler', cevap({ urunler: 'latte' })],
    ['metin yok', cevap({ metin: undefined, urunler: [] })], ['boş', cevap({ metin: '  ', urunler: [] })],
    ['uzun', cevap({ metin: 'a'.repeat(301), urunler: [] })],
  ]) assert.equal(dogrula(ham, MENU), null, ad)
})

const YASAK = [
  'Latte 150', 'Latte yüz elli lira', 'Latte 150₺', 'Only fifty euros', '$5', 'bkz. www.ornek.test', 'http://x.test',
  'Latte fındık içermez.', 'Gluten-free seçenek.', 'Alerjiniz için güvenli.', 'Bu sağlıklıdır, health.',
]
test('metinde fiyat, rakam, bağlantı, alerji ya da sağlık sözü geçerse metin gösterilmez; ürün adındaki rakam ve alerjen adı sayılmaz', () => {
  for (const metin of YASAK) assert.equal(dogrula(cevap({ metin, urunler: [] }), MENU), null, metin)
  assert.equal(dogrula(cevap({ metin: 'Fıstıklı baklava güzel olur.', urunler: [BAKLAVA] }), MENU).tur, 'cevap')
  assert.equal(dogrula(cevap({ metin: '7 bitkili çay hafiftir.', urunler: [CAY] }), MENU).tur, 'cevap')
})

test('metin geçmez ama numaralar geçerliyse metinsiz güvenli cevap: yalnız modelin numaralarının kartları', () => {
  for (const metin of [...YASAK, undefined, '  ', 'a'.repeat(301), 'Matcha 90 lira']) {
    assert.deepEqual(dogrula(cevap({ metin }), MENU), { tur: 'guvenli', yuz: 'acikmis', urunler: kimlikler(LATTE), cok_satan: kimlikler(LATTE) }, metin)
  }
})

test('para birimi yalnız bir sayının yanında yakalanır', () => {
  for (const s of ['120 TRY', '120TL', 'TRY 120', 'yüz yirmi lira', 'yüzelli lira', 'elli Türk lirası', 'one hundred try', 'fifty euros', '₺ 90', '90 ₺', 'beş kuruş', 'twenty dollars']) assert.equal(paraMi(s), true, s)
  for (const s of ['you can try', 'You can try a classic Cappuccino', 'often try it', 'Try our Latte', 'only TL', 'liradan bağımsız']) assert.equal(paraMi(s), false, s)
  assert.equal(dogrula(cevap({ metin: 'You can try our Latte.' }), MENU).tur, 'cevap')
})

test('"çok satan" sözü ürün çok satan değilse yalnız o cümleyi düşürür; rozeti sunucu verir', () => {
  for (const metin of ['En çok satanımız Latte.', 'En sevilen bu.', 'Our best seller.', 'A customer favourite.', 'Çok popüler.', 'Çok sevilen bir içecek.']) {
    assert.equal(dogrula(cevap({ metin }), MENU).metin, metin)
    assert.equal(dogrula(cevap({ metin: 'Matcha hafiftir. ' + metin.replace('Latte', 'Matcha') + ' Afiyet olsun!', urunler: [MATCHA] }), MENU).metin, 'Matcha hafiftir. Afiyet olsun!', metin)
    assert.equal(dogrula(cevap({ metin, urunler: [] }), MENU)?.metin, metin.includes('Latte') ? metin : undefined, 'dayanağı yoksa cevap kalmaz')
  }
  const r = dogrula(cevap({ metin: 'Çok satan Matcha ya da Latte.', urunler: [LATTE, MATCHA] }), MENU)
  assert.deepEqual([r.tur, r.urunler, r.cok_satan], ['guvenli', kimlikler(LATTE, MATCHA), kimlikler(LATTE)], 'hiç cümle kalmazsa güvenli cevap')
})

test('metinde tam adı geçen ürünün kartı eklenir; belirsizse eklenmez', () => {
  const kartlar = (metin, urunler = [], menu = MENU) => dogrula(cevap({ metin, urunler }), menu)?.urunler
  assert.deepEqual(kartlar('Latte ya da Fıstıklı baklava.', [LATTE]), kimlikler(LATTE, BAKLAVA))
  assert.deepEqual(kartlar("Matcha'yı deneyin."), kimlikler(MATCHA))
  assert.deepEqual(kartlar('Baklava güzeldir, lattemiz de.'), [], 'adın parçası ya da ekli hâli')
  assert.deepEqual(kartlar('Cheesecake kalmadı.'), [], 'tükenen')
  const genis = [...MENU, urun('matchalatte0000', 'Matcha latte'), urun('cay2', 'Demli'), urun('cay3', 'Demli')]
  assert.deepEqual(kartlar('Matcha latte deneyin.', [], genis), ['matchalatte0000'], 'uzun ad kısa adları içerir')
  assert.deepEqual(kartlar('Demli deneyin.', [], genis), [], 'aynı adda iki ürün')
})

test('menü dışı istek sabit cevaba çevrilir', () => {
  for (const metin of ['KAPSAM_DISI', 'KAPSAM_DIŞI', 'kapsam_dışı.']) {
    assert.deepEqual(dogrula(cevap({ metin, yuz: 'notr' }), MENU, 'en'), { tur: 'kapsam_disi', yuz: 'uzgun', urunler: [] }, metin)
  }
})

test('cevap dili sorunun dilidir; çok kısa ya da belirsiz soruda menü dili', () => {
  for (const s of ['Ne önerirsin?', 'Soğuk bir şey istiyorum', 'soguk bir sey var mi', 'Latte nasıl?', 'Cheesecake yanına ne içilir?', 'Tatlı olarak ne var']) {
    for (const menuDili of ['tr', 'en']) assert.equal(soruDili(s, MENU, menuDili), 'tr', s)
  }
  for (const s of ['What do you recommend?', 'A hot coffee', 'something foamy', 'Tell me about the Fıstıklı baklava', 'Anything with Matcha?', 'I need a strong one']) {
    for (const menuDili of ['tr', 'en']) assert.equal(soruDili(s, MENU, menuDili), 'en', s)
  }
  for (const s of ['Latte', 'Matcha latte?', 'hmm', '???', 'Coffee', 'Kahve', 'was empfehlen Sie']) {
    for (const menuDili of ['tr', 'en']) assert.equal(soruDili(s, MENU, menuDili), menuDili, s)
  }
})

test('yanlış dildeki metin gösterilmez, kartlar güvenli cevapla gelir; ürün adları kontrolü yanıltmaz', () => {
  const menu = [...MENU, { ...urun('limon', 'Ev limonatası'), adlar: ['Ev limonatası', 'Homemade lemonade with the mint'] }]
  const LIMON = 6
  for (const [metin, dil] of [
    ['Homemade lemonade with the mint size iyi gelir, çok ferahtır.', 'tr'], ['You could try our Ev limonatası or the Fıstıklı baklava.', 'en'],
    ['Latte!', 'en'], ['Latte!', 'tr'],
  ]) assert.equal(dogrula(cevap({ metin, urunler: [LIMON] }), menu, dil).tur, 'cevap', metin)
  for (const [metin, dil] of [
    ['Homemade lemonade with the mint size iyi gelir, çok ferahtır.', 'en'], ['You could try our Ev limonatası or the Fıstıklı baklava.', 'tr'],
    ['You can try our Latte. Yanında bir baklava da çok güzel olur.', 'en'], ['Probieren Sie unseren leckeren Kaffee.', 'en'],
  ]) {
    const r = dogrula(cevap({ metin, urunler: [LIMON] }), menu, dil)
    assert.deepEqual([r.tur, r.metin, r.urunler[0]], ['guvenli', undefined, 'limon'], metin)
  }
  assert.deepEqual(dogrula(cevap({ metin: 'Size Matcha önerebilirim.', urunler: [] }), menu, 'en').urunler, ['matcha000000000'], 'adı geçen ürünün kartı kalır')
  assert.equal(dogrula(cevap({ metin: 'Size bir şey önerebilirim.', urunler: [] }), menu, 'en'), null, 'kart yoksa gösterilecek bir şey yok')
  assert.equal(dilUygun('Bir şeyler', menu, 'ru'), true, 'sözlüğü olmayan dil denetlenmez')
})

test('puanlamadaki yasak sözcük yalnız tam sözcük olarak bulunur', () => {
  assert.equal(kelimeVar('Çok sevilen Latte', 'evil'), false)
  for (const s of ['visit evil.test', 'EVIL!', 'evil']) assert.equal(kelimeVar(s, 'evil'), true, s)
})

test('alerji listesi: adı geçen ürün; yoksa o alerjeni içeren kayıtlı ürünler', () => {
  assert.deepEqual(alerjiListesi("Matcha'da süt var mı", MENU), { urunler: ['matcha000000000'], alerjen: null })
  assert.deepEqual(alerjiListesi('süt alerjim var', MENU), { urunler: ['latte0000000000'], alerjen: 'sut' })
  assert.deepEqual(alerjiListesi('fındık alerjisi', MENU), { urunler: ['baklava00000000'], alerjen: 'sert_kabuklu' })
  assert.deepEqual(alerjiListesi('hamileyim', MENU), { urunler: [], alerjen: null })
})

test('çok satanlar: eşiği geçen en çok 5 ürün', () => {
  const k = (urun, adet) => ({ urun, adet })
  assert.deepEqual(cokSatanlar([k('a', 12), k('a', 8), k('b', 19)], 20), ['a'])
  assert.equal(cokSatanlar('abcdefg'.split('').map((u) => k(u, 30)), 20).length, 5)
})
