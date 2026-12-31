// Hesap rotaları: yetki, işletme ayrımı, tutarın sunucuda hesaplanması (SPEC 3.3, 5, 7).
import { after, before, test } from 'node:test'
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
const personel = (X = A, rol = 'garson') => ({ token: X[rol].token })
const hesaplar = async (kim = personel()) => (await servo('personel/hesaplar', { method: 'GET', ...kim })).body.hesaplar
const bak = async (kim) => (await servo('oturum', { method: 'GET', ...kim })).body
const yontem = (t, y, kim = personel()) => servo(`personel/masa/${t.masa.id}/yontem`, { ...kim, body: { yontem: y } })
const ode = (t, body, kim = personel()) => servo(`personel/masa/${t.masa.id}/odeme`, { ...kim, body })
const geriAl = (id, kim = personel()) => servo(`personel/odeme/${id}/sil`, kim)
const liste = async (tablo, filtre) =>
  (await o.api('GET', `${tablo}/records?perPage=200&filter=${encodeURIComponent(filtre)}`, { token: o.admin })).body.items

// masaya üç misafir oturtur; Bir iki Latte ısmarlar
async function masaKur(masa = A.masalar[2]) {
  await servo(`personel/masa/${masa.id}/kapat`, personel())
  oldu(await servo(`personel/masa/${masa.id}/ac`, personel()))
  const m = []
  for (const ad of ['Bir', 'İki', 'Üç']) {
    const r = await servo('katil', { qr: masa.qr, body: { takma_ad: ad } })
    oldu(r, ad)
    m.push({ id: r.body.id, kim: { qr: masa.qr, misafir: r.body.anahtar } })
  }
  const s = await servo('siparis', { ...m[0].kim, body: { kalemler: [{ urun: A.urun.id, adet: 2 }] } })
  oldu(s, 'sipariş')
  const [k] = await liste('siparis_kalemleri', `siparis="${s.body.id}"`)
  return { masa, oturum: (await bak(m[0].kim)).oturum, m, kalem: k.id, siparis: s.body.id }
}

test('personel yalnızca kendi açık masalarının hesabını görür; tutar sunucuda hesaplanır', async () => {
  const t = await masaKur()
  const h = (await hesaplar())[t.oturum]
  assert.equal(h.toplam, 30000)
  assert.deepEqual(h.kendi.map((s) => [s.misafir, s.pay]), [[t.m[0].id, 30000], [t.m[1].id, 0], [t.m[2].id, 0]])
  assert.deepEqual(h.esit.map((s) => s.pay), [10000, 10000, 10000])
  const b = await hesaplar(personel(B))
  assert.ok(!b[t.oturum], 'B personeli A masasını görüyor')
  for (const kim of [{}, t.m[0].kim, personel(A, 'pasif'), personel(A, 'bekleyen')]) {
    reddedildi(await servo('personel/hesaplar', { method: 'GET', ...kim }))
  }
})

test('müşteri yalnızca masasının toplamını ve kendi payını görür', async () => {
  const t = await masaKur()
  assert.deepEqual((await bak(t.m[0].kim)).hesap, { toplam: 30000, payim: 30000, odenen: 0, borcum: 30000 })
  assert.deepEqual((await bak(t.m[1].kim)).hesap, { toplam: 30000, payim: 0, odenen: 0, borcum: 0 })
  assert.equal((await bak({ qr: t.masa.qr })).hesap, null, 'yalnız QR hesap görmez')
  const komsu = { qr: A.masalar[0].qr, misafir: A.acik.misafir.anahtar }
  assert.notEqual((await bak(komsu)).hesap.toplam, 30000)
  assert.equal((await bak({ qr: t.masa.qr, misafir: A.acik.misafir.anahtar })).hesap, null, 'başka masanın misafiri')
})

test('ödeme işaretleme: ekran güncel olmalı, tutar satırın borcunu aşamaz; çift dokunuş tek işaret', async () => {
  const t = await masaKur()
  oldu(await yontem(t, 'esit'))
  const esit = { yontem: 'esit', misafir: t.m[1].id, tutar_kurus: 10000, odenen_kurus: 0 }
  for (const kim of [personel(B), personel(A, 'pasif'), t.m[1].kim, {}]) reddedildi(await ode(t, esit, kim))
  for (const [ne, ek] of [['borçtan fazla', { tutar_kurus: 10001 }], ['sıfır', { tutar_kurus: 0 }], ['eksi', { tutar_kurus: -5 }], ['kesirli', { tutar_kurus: 1.5 }], ['metin', { tutar_kurus: '100' }], ['eski ekran', { odenen_kurus: 5 }], ['seçili olmayan yöntem', { yontem: 'kendi' }], ['yabancı misafir', { misafir: B.acik.misafir.id }]]) {
    reddedildi(await ode(t, { ...esit, ...ek }), ne)
  }
  // öbür yöntemde borcu olan satıra, o yöntemin adıyla gelen istek de reddedilir
  const bayat = await ode(t, { ...esit, yontem: 'kendi', misafir: t.m[0].id, tutar_kurus: 100 })
  assert.equal(kod(bayat), 'hesap_degisti')
  assert.equal(kod(await ode(t, { ...esit, tutar_kurus: 1.5 })), 'tutar')
  const [x, y] = await Promise.all([ode(t, esit), ode(t, esit)])
  assert.deepEqual([x.status, y.status].sort(), [200, 400])
  const isaretler = await liste('odeme_isaretleri', `oturum="${t.oturum}"`)
  assert.deepEqual(isaretler.map((i) => [i.misafir, i.tutar_kurus, i.isletme]), [[t.m[1].id, 10000, A.isletme.id]])
  assert.equal(isaretler[0].isaretleyen, A.garson.personel.id)
  let h = (await hesaplar())[t.oturum]
  assert.deepEqual([h.odenen, h.kalan], [10000, 20000])
  assert.deepEqual(h.odemeler, [{ id: isaretler[0].id, misafir: t.m[1].id, tutar_kurus: 10000 }])

  // geri alma: yalnızca kendi işletmesi
  reddedildi(await geriAl(isaretler[0].id, personel(B)), 'B siler')
  oldu(await geriAl(isaretler[0].id))
  h = (await hesaplar())[t.oturum]
  assert.equal(h.kalan, 30000)
})

test('parça parça ödeme: aynı paya birden çok ödeme, her biri ayrı geri alınır; toplam aşılamaz', async () => {
  const t = await masaKur()
  const bir = (tutar_kurus, odenen_kurus) => ode(t, { yontem: 'kendi', misafir: t.m[0].id, tutar_kurus, odenen_kurus })
  oldu(await bir(10000, 0))
  oldu(await bir(5000, 10000))
  assert.deepEqual((await bak(t.m[0].kim)).hesap, { toplam: 30000, payim: 30000, odenen: 15000, borcum: 15000 })
  reddedildi(await bir(15001, 15000), 'kalandan fazla')
  oldu(await bir(15000, 15000))
  reddedildi(await bir(1, 30000), 'ödenmiş paya')
  let h = (await hesaplar())[t.oturum]
  assert.deepEqual(h.kendi[0], { misafir: t.m[0].id, pay: 30000, odenen: 30000, borc: 0 })
  oldu(await geriAl(h.odemeler.find((o) => o.tutar_kurus === 5000).id))
  h = (await hesaplar())[t.oturum]
  assert.deepEqual([h.odenen, h.kalan, h.odemeler.length], [25000, 5000, 2])
})

test('bölme yöntemi sunucuda durur, telefona yansır ve ilk ödemeyle kilitlenir', async () => {
  const t = await masaKur()
  assert.equal((await hesaplar())[t.oturum].yontem, 'kendi')
  for (const kim of [personel(B), personel(A, 'pasif'), t.m[0].kim, {}]) reddedildi(await yontem(t, 'esit', kim))
  reddedildi(await yontem(t, 'hediye'))
  oldu(await yontem(t, 'esit'))
  assert.deepEqual((await bak(t.m[1].kim)).hesap, { toplam: 30000, payim: 10000, odenen: 0, borcum: 10000 })
  // kısmi ödeme de kilitler
  oldu(await ode(t, { yontem: 'esit', misafir: t.m[1].id, tutar_kurus: 1, odenen_kurus: 0 }))
  const r = await yontem(t, 'kendi')
  reddedildi(r)
  assert.equal(kod(r), 'yontem_kilitli')
  assert.equal((await hesaplar())[t.oturum].yontem, 'esit')
  oldu(await geriAl((await hesaplar())[t.oturum].odemeler[0].id))
  oldu(await yontem(t, 'kendi'))
  assert.equal((await bak(t.m[1].kim)).hesap.payim, 0)
})

test('eşit bölmede payı olmayan misafirin telefonu çalışmaya devam eder', async () => {
  const t = await masaKur()
  oldu(await yontem(t, 'esit'))
  oldu(await servo(`personel/masa/${t.masa.id}/kisi`, { ...personel(), body: { kisi: 2 } }))
  assert.deepEqual((await bak(t.m[2].kim)).hesap, { toplam: 30000, payim: 0, odenen: 0, borcum: 0 })
})

test('personel adsız kişi ekler, adedi ona atar; tek misafirli masada da ürün bölünür', async () => {
  const t = await masaKur()
  const ekle = (kim = personel()) => servo(`personel/masa/${t.masa.id}/adsiz`, kim)
  for (const kim of [personel(B), personel(A, 'bekleyen'), t.m[0].kim, {}]) reddedildi(await ekle(kim))
  oldu(await ekle())
  const adsizlar = await liste('misafirler', `oturum="${t.oturum}" && adsiz=true`)
  assert.equal(adsizlar.length, 1)
  assert.equal(adsizlar[0].isletme, A.isletme.id)
  const x = adsizlar[0].id
  assert.ok(!JSON.stringify(await bak(t.m[0].kim)).includes(x), 'telefona adsız kişi gitmez')

  const ata = (birim, misafir, secili, kim = personel()) => servo(`personel/kalem/${t.kalem}/paylas`, { ...kim, body: { birim, misafir, secili } })
  // 2 × Latte: ikinci adet adsız kişiye (önce eklenir, sonra ısmarlayan çıkarılır)
  oldu(await ata(1, x, true))
  oldu(await ata(1, t.m[0].id, false))
  let h = (await hesaplar())[t.oturum]
  assert.deepEqual(h.kendi.map((s) => [s.misafir, s.pay]), [[t.m[0].id, 15000], [t.m[1].id, 0], [t.m[2].id, 0], [x, 15000]])
  assert.equal(h.kisi, 4, 'eklenen kişi masadaki sayılır')
  assert.equal((await bak(t.m[0].kim)).hesap.payim, 15000)

  // adsız kişiye ödeme işlenir; ödemesi varken silinemez
  oldu(await ode(t, { yontem: 'kendi', misafir: x, tutar_kurus: 15000, odenen_kurus: 0 }))
  const sil = (id, kim = personel()) => servo(`personel/misafir/${id}/sil`, kim)
  reddedildi(await sil(x), 'ödemesi olan')
  oldu(await geriAl((await hesaplar())[t.oturum].odemeler[0].id))
  for (const kim of [personel(B), t.m[0].kim]) reddedildi(await sil(x, kim))
  reddedildi(await sil(t.m[1].id), 'telefonla katılan silinmez')
  oldu(await sil(x))
  h = (await hesaplar())[t.oturum]
  assert.deepEqual(h.kendi.map((s) => s.pay), [30000, 0, 0])
})

test('ödemeden sonra iptal: fazla ödenen görünür, yeni ödeme alınmaz', async () => {
  const t = await masaKur()
  oldu(await ode(t, { yontem: 'kendi', misafir: t.m[0].id, tutar_kurus: 30000, odenen_kurus: 0 }))
  oldu(await servo(`personel/siparis/${t.siparis}/durum`, { ...personel(), body: { durum: 'iptal' } }))
  const h = (await hesaplar())[t.oturum]
  assert.deepEqual([h.toplam, h.kalan, h.fazla], [0, 0, 30000])
  reddedildi(await ode(t, { yontem: 'kendi', misafir: t.m[0].id, tutar_kurus: 1, odenen_kurus: 30000 }))
})

test('adsız paylar sırayla işaretlenir; tutarlar farklı olsa da', async () => {
  const t = await masaKur()
  oldu(await servo(`personel/masa/${t.masa.id}/kisi`, { ...personel(), body: { kisi: 7 } }))
  oldu(await yontem(t, 'esit'))
  const adsiz = (tutar_kurus, odenen_kurus) => ode(t, { yontem: 'esit', misafir: null, tutar_kurus, odenen_kurus })
  // 30000 / 7: ilk beş paya 4286, son ikisine 4285; adsızlar 4. paydan başlar
  oldu(await adsiz(4286, 0), '4. pay')
  oldu(await adsiz(4286, 4286), '5. pay')
  oldu(await adsiz(4285, 8572), '6. pay')
  const h = (await hesaplar())[t.oturum]
  assert.deepEqual([h.kisisiz, h.kalan], [12857, 17143])
  assert.deepEqual(h.esit.map((s) => s.borc), [4286, 4286, 4286, 0, 0, 0, 4285])
})

test('ortak kalem yalnızca aynı masanın kişileriyle paylaşılır', async () => {
  const t = await masaKur()
  const paylas = (body, kim = personel(), kalem = t.kalem) => servo(`personel/kalem/${kalem}/paylas`, { ...kim, body })
  const ekle = { birim: 0, misafir: t.m[1].id, secili: true }
  for (const kim of [personel(B), personel(A, 'bekleyen'), t.m[0].kim, {}]) reddedildi(await paylas(ekle, kim))
  for (const [ne, ek] of [['B misafiri', { misafir: B.acik.misafir.id }], ['başka masanın misafiri', { misafir: A.acik.misafir.id }], ['olmayan adet', { birim: 2 }], ['eksi adet', { birim: -1 }], ['seçim metin', { secili: 'evet' }]]) {
    reddedildi(await paylas({ ...ekle, ...ek }), ne)
  }
  reddedildi(await paylas(ekle, personel(), B.acik.kalem.id), 'B kalemi')
  // aynı anda iki dokunuş birbirini ezmez
  for (const birim of [0, 1]) {
    const [x, y] = await Promise.all([1, 2].map((i) => paylas({ birim, misafir: t.m[i].id, secili: true })))
    oldu(x)
    oldu(y)
    oldu(await paylas({ birim, misafir: t.m[0].id, secili: false }))
  }
  assert.deepEqual((await hesaplar())[t.oturum].kendi.map((s) => s.pay), [0, 15000, 15000])
  // son kişi de çıkarılırsa adet ısmarlayana döner
  for (const birim of [0, 1]) for (const i of [1, 2]) oldu(await paylas({ birim, misafir: t.m[i].id, secili: false }))
  assert.deepEqual((await hesaplar())[t.oturum].kendi.map((s) => s.pay), [30000, 0, 0])
})

test('kişi sayısını personel girer', async () => {
  const t = await masaKur()
  const kisi = (n, kim = personel()) => servo(`personel/masa/${t.masa.id}/kisi`, { ...kim, body: { kisi: n } })
  for (const n of [-1, 51, 1.5, '4', undefined]) reddedildi(await kisi(n), `kişi ${n}`)
  for (const k of [personel(B), t.m[0].kim]) reddedildi(await kisi(4, k))
  oldu(await kisi(4))
  const h = (await hesaplar())[t.oturum]
  assert.deepEqual([h.kisi, h.elle, h.esit.map((s) => s.pay)], [4, true, [7500, 7500, 7500, 7500]])
  oldu(await kisi(0))
  const oto = (await hesaplar())[t.oturum]
  assert.deepEqual([oto.kisi, oto.elle], [3, false])
})

test('kapalı masada ve kapalı işletmede hesap işlemi yok', async () => {
  const t = await masaKur()
  oldu(await servo(`personel/masa/${t.masa.id}/odeme`, { ...personel(), body: { yontem: 'kendi', misafir: t.m[0].id, tutar_kurus: 10000, odenen_kurus: 0 } }))
  const [isaret] = await liste('odeme_isaretleri', `oturum="${t.oturum}"`)
  oldu(await servo(`personel/masa/${t.masa.id}/kapat`, personel()))
  reddedildi(await servo(`personel/odeme/${isaret.id}/sil`, personel()), 'kapalı oturumun işareti')
  const r = await servo(`personel/masa/${t.masa.id}/odeme`, { ...personel(), body: { yontem: 'esit', misafir: t.m[0].id, tutar_kurus: 10000, odenen_kurus: 0 } })
  reddedildi(r)
  assert.equal(kod(r), 'masa_kapali')
  reddedildi(await servo(`personel/kalem/${t.kalem}/paylas`, { ...personel(), body: { birim: 0, misafir: t.m[1].id, secili: true } }), 'kapalı oturumun kalemi')
  reddedildi(await yontem(t, 'esit'), 'kapalı masada yöntem')
  assert.ok(!(await hesaplar())[t.oturum])
  await o.api('PATCH', `isletmeler/records/${A.isletme.id}`, { token: o.admin, body: { aktif: false } })
  reddedildi(await servo('personel/hesaplar', { method: 'GET', ...personel() }), 'kapalı işletme')
  await o.api('PATCH', `isletmeler/records/${A.isletme.id}`, { token: o.admin, body: { aktif: true } })
})
