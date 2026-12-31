// İşletme yönetimi (SPEC 2, 7): sahip/garson ayrımı her rota için "yapabilir / yapamaz" çiftiyle,
// davetin tek kullanımlık ve süreli oluşu, fiyat değişikliğinin açık hesaba dokunmaması.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ortamKur } from './ortam.mjs'

let o, A, B
before(async () => {
  o = await ortamKur()
  ;({ A, B } = o)
})
after(() => o?.kapat())

const cagrilan = new Set()
async function servo(yol, { method = 'POST', token, qr, misafir, body } = {}) {
  const headers = {}
  if (token) headers.authorization = token
  if (qr) headers['X-QR'] = qr
  if (misafir) headers['X-Misafir'] = misafir
  if (yol === 'katil') headers['X-Cihaz'] = `cihaz-${Math.random().toString(36).slice(2)}`.padEnd(32, 'x')
  cagrilan.add(`${method} ${yol}`)
  const res = await fetch(`${o.url}/api/servo/${yol}`, { method, headers, body: body && JSON.stringify(body) })
  return { status: res.status, body: await res.json() }
}
const oldu = (r, ne = '') => assert.equal(r.status, 200, `${ne} ${r.status} ${JSON.stringify(r.body)}`)
const durum = (r, s, ne = '') => assert.equal(r.status, s, `${ne} ${r.status} ${JSON.stringify(r.body)}`)
const reddedildi = (r, ne = '') => assert.ok([400, 401, 403, 404].includes(r.status), `${ne} ${r.status} ${JSON.stringify(r.body)}`)
const kod = (r) => r.body?.message?.replace(/\.$/, '').toLowerCase()
const kim = (X, rol) => ({ token: X[rol].token })
const liste = async (tablo, filtre, token = o.admin) =>
  (await o.api('GET', `${tablo}/records?perPage=200&filter=${encodeURIComponent(filtre)}`, { token })).body.items ?? []
const hesaplar = async (X = A) => (await servo('personel/hesaplar', { method: 'GET', ...kim(X, 'garson') })).body.hesaplar

// --- salon rotaları: garson da sahip de yapar; başka işletme yapamaz ---

for (const rol of ['garson', 'sahip']) {
  test(`salon rotaları: A'nın ${rol} hesabı yapar, B'nin sahibi ve garsonu yapamaz`, async () => {
    const ben = kim(A, rol)
    const masa = A.masalar[2]
    // her adım önce B hesaplarıyla denenir (kayıt "yok"), sonra A ile
    const adim = async (yol, body, method = 'POST') => {
      for (const b of ['sahip', 'garson']) durum(await servo(yol, { method, ...kim(B, b), body }), 404, `B ${b} → ${yol}`)
      const r = await servo(yol, { method, ...ben, body })
      oldu(r, `${rol} → ${yol}`)
      return r
    }
    await servo(`personel/masa/${masa.id}/kapat`, ben)
    await adim(`personel/masa/${masa.id}/ac`)
    await adim(`personel/masa/${masa.id}/kapat`)
    await adim(`personel/masa/${masa.id}/ac`)
    const g = await servo('katil', { qr: masa.qr, body: { takma_ad: 'Bir' } })
    const misafir = { qr: masa.qr, misafir: g.body.anahtar }
    const s = await servo('siparis', { ...misafir, body: { kalemler: [{ urun: A.urun.id, adet: 2 }] } })
    const [kalem] = await liste('siparis_kalemleri', `siparis="${s.body.id}"`)
    oldu(await servo('cagri', { ...misafir, body: { tur: 'garson' } }))
    const [cagri] = await liste('cagrilar', `oturum="${g.body.oturum}" && durum="bekliyor"`)
    await adim(`personel/cagri/${cagri.id}`)
    await adim(`personel/siparis/${s.body.id}/durum`, { durum: 'hazirlaniyor' })
    oldu(await servo(`siparis/${s.body.id}/degistir`, { ...misafir, body: { kalemler: [{ id: kalem.id, adet: 1 }] } }))
    await adim(`personel/siparis/${s.body.id}/istek`, { karar: 'reddet' })
    await adim(`personel/urun/${A.urun.id}/tukendi`, { tukendi: false })
    await adim(`personel/masa/${masa.id}/kisi`, { kisi: 0 })
    await adim(`personel/masa/${masa.id}/yontem`, { yontem: 'kendi' })
    await adim(`personel/masa/${masa.id}/adsiz`)
    const [adsiz] = await liste('misafirler', `oturum="${g.body.oturum}" && adsiz=true`)
    await adim(`personel/kalem/${kalem.id}/paylas`, { birim: 0, misafir: adsiz.id, secili: true })
    await adim(`personel/misafir/${adsiz.id}/sil`)
    await adim(`personel/masa/${masa.id}/odeme`, { yontem: 'kendi', misafir: g.body.id, tutar_kurus: 100, odenen_kurus: 0 })
    const [isaret] = await liste('odeme_isaretleri', `oturum="${g.body.oturum}"`)
    await adim(`personel/odeme/${isaret.id}/sil`)
    const b = await servo('personel/hesaplar', { method: 'GET', ...kim(B, 'sahip') })
    assert.ok(!b.body.hesaplar[g.body.oturum])
    oldu(await servo('personel/hesaplar', { method: 'GET', ...ben }))
    await servo(`personel/masa/${masa.id}/kapat`, ben)
  })
}

// --- sahibe özel rotalar ---

const yeniDavet = async (X = A) => {
  const r = await servo('personel/davet', kim(X, 'sahip'))
  oldu(r, 'davet')
  return r.body
}
let sayac = 0
const basvur = (anahtar, ek = {}) => servo('davet/katil', { body: { anahtar, eposta: `yeni-${++sayac}@ornek.test`, parola: 'yeni-parola-123', ...ek } })
const giris = async (eposta) => (await o.api('POST', 'users/auth-with-password', { body: { identity: eposta, password: 'yeni-parola-123' } })).body.token

test('davet, ekip, personel durumu ve satış özeti yalnızca sahibin', async () => {
  for (const [yol, method, body] of [['personel/davet', 'POST'], ['personel/ekip', 'GET'], ['personel/ozet', 'GET'], [`personel/uye/${A.garson.personel.id}/durum`, 'POST', { durum: 'aktif' }]]) {
    durum(await servo(yol, { method, ...kim(A, 'garson'), body }), 403, `garson → ${yol}`)
    durum(await servo(yol, { method, ...kim(A, 'pasif'), body }), 403, `pasif sahip → ${yol}`)
    durum(await servo(yol, { method, ...kim(A, 'bekleyen'), body }), 403, `bekleyen → ${yol}`)
    reddedildi(await servo(yol, { method, body }), `girişsiz → ${yol}`)
    oldu(await servo(yol, { method, ...kim(A, 'sahip'), body }), `sahip → ${yol}`)
  }
  // B sahibi A'nın personeline dokunamaz ve A'yı listede görmez
  durum(await servo(`personel/uye/${A.garson.personel.id}/durum`, { ...kim(B, 'sahip'), body: { durum: 'pasif' } }), 404)
  const ekip = (await servo('personel/ekip', { method: 'GET', ...kim(B, 'sahip') })).body.ekip
  assert.ok(ekip.every((p) => p.eposta.endsWith('-b@ornek.test')), JSON.stringify(ekip))
  assert.equal((await o.oku('personel', A.garson.personel.id)).durum, 'aktif')
})

test('personel durumu: yalnızca garson, yalnızca aktif ya da pasif', async () => {
  const ayarla = (id, d) => servo(`personel/uye/${id}/durum`, { ...kim(A, 'sahip'), body: { durum: d } })
  reddedildi(await ayarla(A.sahip.personel.id, 'pasif'), 'kendini pasife alamaz')
  reddedildi(await ayarla(A.pasif.personel.id, 'aktif'), 'başka sahibi açamaz')
  reddedildi(await ayarla(A.garson.personel.id, 'bekliyor'))
  reddedildi(await ayarla('yokboylebirkayit', 'aktif'))
})

test('davet: başvuru onay bekler, onaysız hiçbir kayıt görünmez; onayla açılır, pasifle kapanır', async () => {
  const d = await yeniDavet()
  assert.ok(d.anahtar.length >= 20)
  const sure = Date.parse(d.son_gecerlilik) - Date.now()
  assert.ok(sure > 71 * 3600e3 && sure <= 72 * 3600e3, String(sure))
  assert.deepEqual((await servo('davet', { body: { anahtar: d.anahtar } })).body, { isletme: 'Kafe a' })
  // istemcinin rol ve işletme seçimi yok sayılır
  const eposta = 'aday@ornek.test'
  oldu(await basvur(d.anahtar, { eposta, rol: 'sahip', isletme: B.isletme.id, durum: 'aktif' }))
  const ekip = (await servo('personel/ekip', { method: 'GET', ...kim(A, 'sahip') })).body.ekip
  const aday = ekip.find((p) => p.eposta === eposta)
  assert.deepEqual([aday.rol, aday.durum], ['garson', 'bekliyor'])
  const token = await giris(eposta)
  assert.ok(token, 'başvuran giriş yapabilir')
  for (const tablo of ['isletmeler', 'personel', 'masalar', 'kategoriler', 'urunler', 'secenek_gruplari', 'secenekler', 'ceviriler', 'masa_oturumlari', 'misafirler', 'siparisler', 'siparis_kalemleri', 'kalem_secenekleri', 'cagrilar', 'odeme_isaretleri', 'personel_davetleri', 'asistan_kayitlari']) {
    assert.deepEqual(await liste(tablo, '', token), [], `onaysız ${tablo} görüyor`)
  }
  durum(await servo('personel/hesaplar', { method: 'GET', token }), 403)
  oldu(await servo(`personel/uye/${aday.id}/durum`, { ...kim(A, 'sahip'), body: { durum: 'aktif' } }))
  assert.ok((await liste('masalar', '', token)).every((m) => m.isletme === A.isletme.id))
  assert.ok((await liste('masalar', '', token)).length > 0)
  oldu(await servo(`personel/uye/${aday.id}/durum`, { ...kim(A, 'sahip'), body: { durum: 'pasif' } }))
  assert.deepEqual(await liste('masalar', '', token), [])
})

test('davet tek kullanımlık: kullanılmış bağlantı çalışmaz; aynı anda iki başvurudan biri geçer', async () => {
  const d = await yeniDavet()
  oldu(await basvur(d.anahtar))
  durum(await basvur(d.anahtar), 404, 'kullanılmış')
  durum(await servo('davet', { body: { anahtar: d.anahtar } }), 404, 'kullanılmış')
  const e = await yeniDavet()
  const [x, y] = await Promise.all([basvur(e.anahtar), basvur(e.anahtar)])
  assert.deepEqual([x.status, y.status].sort(), [200, 404])
})

test('davet süreli: süresi dolmuş, uydurma ve kapalı işletme bağlantısı çalışmaz', async () => {
  const d = await yeniDavet()
  const [kayit] = await liste('personel_davetleri', `anahtar="${d.anahtar}"`)
  await o.api('PATCH', `personel_davetleri/records/${kayit.id}`, { token: o.admin, body: { son_gecerlilik: new Date(Date.now() - 1000).toISOString() } })
  durum(await servo('davet', { body: { anahtar: d.anahtar } }), 404, 'süresi dolmuş')
  durum(await basvur(d.anahtar), 404, 'süresi dolmuş')
  for (const anahtar of ['', 'uydurma-anahtar-uydurma-anahtar', A.davet.id, undefined, 5]) durum(await basvur(anahtar), 404, String(anahtar))
  const e = await yeniDavet()
  await o.api('PATCH', `isletmeler/records/${A.isletme.id}`, { token: o.admin, body: { aktif: false } })
  durum(await basvur(e.anahtar), 404, 'kapalı işletme')
  await o.api('PATCH', `isletmeler/records/${A.isletme.id}`, { token: o.admin, body: { aktif: true } })
})

test('davet: kullanılan e-posta ve kısa parola reddedilir, bağlantı harcanmaz', async () => {
  const d = await yeniDavet()
  const r = await basvur(d.anahtar, { eposta: 'garson-b@ornek.test' })
  assert.equal(kod(r), 'eposta_kullaniliyor')
  assert.equal(kod(await basvur(d.anahtar, { parola: 'kisa' })), 'parola')
  assert.equal(kod(await basvur(d.anahtar, { eposta: 'bozuk' })), 'eposta')
  oldu(await basvur(d.anahtar))
})

test('reddedilen başvuru hesabıyla birlikte silinir: aynı e-posta başka işletmeye başvurabilir', async () => {
  const ayarla = (X, id, d) => servo(`personel/uye/${id}/durum`, { ...kim(X, 'sahip'), body: { durum: d } })
  const uyeler = async (X) => (await servo('personel/ekip', { method: 'GET', ...kim(X, 'sahip') })).body.ekip
  const eposta = 'gezgin@ornek.test'
  oldu(await basvur((await yeniDavet(A)).anahtar, { eposta }))
  const aday = (await uyeler(A)).find((p) => p.eposta === eposta)
  reddedildi(await ayarla(B, aday.id, 'pasif'), 'başka işletme reddedemez')
  oldu(await ayarla(A, aday.id, 'pasif'))
  assert.ok(!(await uyeler(A)).some((p) => p.eposta === eposta))
  assert.ok(!(await giris(eposta)), 'hesap silindi')
  oldu(await basvur((await yeniDavet(B)).anahtar, { eposta }))
  // çalışmış personel pasife alınınca kaydı ve hesabı durur (geçmiş kayıtlar ona bağlı)
  const calisan = (await uyeler(B)).find((p) => p.eposta === eposta)
  oldu(await ayarla(B, calisan.id, 'aktif'))
  oldu(await ayarla(B, calisan.id, 'pasif'))
  assert.equal((await uyeler(B)).find((p) => p.eposta === eposta).durum, 'pasif')
})

test('süresi dolan davet yeni davet üretilince silinir; geçerli olan ve başka işletmeninki durur', async () => {
  const eskit = async (d) => {
    const [kayit] = await liste('personel_davetleri', `anahtar="${d.anahtar}"`)
    await o.api('PATCH', `personel_davetleri/records/${kayit.id}`, { token: o.admin, body: { son_gecerlilik: new Date(Date.now() - 1000).toISOString() } })
    return kayit.id
  }
  const gecerli = await yeniDavet(A)
  const dolmus = await eskit(await yeniDavet(A))
  const baskasinin = await eskit(await yeniDavet(B))
  await yeniDavet(A)
  const kalan = (await liste('personel_davetleri', '')).map((x) => x.id)
  assert.ok(!kalan.includes(dolmus))
  assert.ok(kalan.includes(baskasinin), 'B kendi davet üretirken temizlenir ya da gece görevi siler')
  assert.equal((await liste('personel_davetleri', `anahtar="${gecerli.anahtar}"`)).length, 1)
})

// --- koleksiyon yazımları: menü ve ayarlar ---

test('menü ve çeviri: sahip ekler, değiştirir, siler; garson ve B sahibi yapamaz', async () => {
  const yaz = (method, yol, body, token) => o.api(method, yol, { token, body })
  const yabanci = [['A garson', A.garson.token], ['B sahibi', B.sahip.token], ['A bekleyen', A.bekleyen.token]]
  const bos = await o.ekle('kategoriler', { isletme: A.isletme.id, ad: 'Boş', sira: 9 })
  const tablolar = {
    kategoriler: { ekle: { isletme: A.isletme.id, ad: 'Tatlı', sira: 2 }, degistir: { ad: 'Tatlılar' } },
    urunler: { ekle: { isletme: A.isletme.id, kategori: bos.id, ad: 'Mocha', fiyat_kurus: 17000, aktif: true }, degistir: { fiyat_kurus: 18000 } },
    secenek_gruplari: { ekle: { isletme: A.isletme.id, urun: A.urun.id, ad: 'Boy' }, degistir: { zorunlu: true } },
    secenekler: { ekle: { isletme: A.isletme.id, grup: A.grup.id, ad: 'Yulaf', fiyat_farki_kurus: 4000 }, degistir: { fiyat_farki_kurus: 4500 } },
    ceviriler: { ekle: { isletme: A.isletme.id, kayit_turu: 'urunler', kayit: A.urun.id, dil: 'ru', alan: 'ad', metin: 'Латте' }, degistir: { metin: 'латте' } },
  }
  for (const [tablo, t] of Object.entries(tablolar)) {
    for (const [ne, token] of yabanci) reddedildi(await yaz('POST', `${tablo}/records`, t.ekle, token), `${ne} ${tablo} ekler`)
    const r = await yaz('POST', `${tablo}/records`, t.ekle, A.sahip.token)
    assert.equal(r.status, 200, `sahip ${tablo} ekler ${JSON.stringify(r.body)}`)
    const yol = `${tablo}/records/${r.body.id}`
    for (const [ne, token] of yabanci) {
      reddedildi(await yaz('PATCH', yol, t.degistir, token), `${ne} ${tablo} değiştirir`)
      reddedildi(await yaz('DELETE', yol, undefined, token), `${ne} ${tablo} siler`)
    }
    assert.equal((await yaz('PATCH', yol, t.degistir, A.sahip.token)).status, 200, `sahip ${tablo} değiştirir`)
    assert.equal((await yaz('DELETE', yol, undefined, A.sahip.token)).status, 204, `sahip ${tablo} siler`)
  }
  // B'nin kaydı: A sahibi de dokunamaz; A kaydı B üstüne bağlanamaz
  reddedildi(await yaz('PATCH', `urunler/records/${B.urun.id}`, { fiyat_kurus: 1 }, A.sahip.token))
  reddedildi(await yaz('PATCH', `urunler/records/${A.urun.id}`, { kategori: B.kategori.id }, A.sahip.token), 'B kategorisine taşır')
  reddedildi(await yaz('POST', 'urunler/records', { isletme: A.isletme.id, kategori: B.kategori.id, ad: 'X', fiyat_kurus: 1 }, A.sahip.token))
  reddedildi(await yaz('POST', 'ceviriler/records', { isletme: A.isletme.id, kayit_turu: 'urunler', kayit: B.urun.id, dil: 'en', alan: 'ad', metin: 'X' }, A.sahip.token))
})

test('fiyat kuruş tam sayıdır; alerjen listedendir', async () => {
  const yaz = (body) => o.api('PATCH', `urunler/records/${A.urun.id}`, { token: A.sahip.token, body })
  for (const fiyat_kurus of [149.9, -1]) reddedildi(await yaz({ fiyat_kurus }), String(fiyat_kurus))
  for (const alerjenler of [['gluten', 'uydurma'], 'uydurma', [1]]) reddedildi(await yaz({ alerjenler }), JSON.stringify(alerjenler))
  assert.equal((await yaz({ alerjenler: ['gluten', 'sut'] })).status, 200)
})

test('ayarlar: sahip ad, renk, dil değiştirir; garson ve B yapamaz; AR, hizmet ve adres yöneticidedir', async () => {
  const yaz = (body, token) => o.api('PATCH', `isletmeler/records/${A.isletme.id}`, { token, body })
  for (const token of [A.garson.token, B.sahip.token, A.bekleyen.token]) reddedildi(await yaz({ renk: '#123456' }, token))
  assert.equal((await yaz({ ad: 'Kafe a', renk: '#123456', diller: ['tr'] }, A.sahip.token)).status, 200)
  for (const body of [{ ar_acik: true }, { yazici_acik: true }, { aktif: false }, { kisa_ad: 'baska' }]) reddedildi(await yaz(body, A.sahip.token), JSON.stringify(body))
  for (const diller of [[], 'tr', ['turkce'], ['en']]) reddedildi(await yaz({ diller }, A.sahip.token), JSON.stringify(diller))
})

test('kaldırılan seçenek ve grup yeni siparişe girmez; eski siparişte durur', async () => {
  const masa = A.masalar[2]
  await servo(`personel/masa/${masa.id}/kapat`, kim(A, 'garson'))
  oldu(await servo(`personel/masa/${masa.id}/ac`, kim(A, 'garson')))
  const g = await servo('katil', { qr: masa.qr, body: { takma_ad: 'Bir' } })
  const misafir = { qr: masa.qr, misafir: g.body.anahtar }
  const ver = (secenekler) => servo('siparis', { ...misafir, body: { kalemler: [{ urun: A.urun.id, adet: 1, secenekler }] } })
  oldu(await ver([A.secenek.id]))
  const yaz = (yol, body) => o.api('PATCH', yol, { token: A.sahip.token, body })
  assert.equal((await yaz(`secenekler/records/${A.secenek.id}`, { kaldirildi: true })).status, 200)
  assert.equal(kod(await ver([A.secenek.id])), 'secenek')
  await yaz(`secenekler/records/${A.secenek.id}`, { kaldirildi: false })
  await yaz(`secenek_gruplari/records/${A.grup.id}`, { kaldirildi: true, zorunlu: true })
  assert.equal(kod(await ver([A.secenek.id])), 'secenek')
  oldu(await ver([]), 'kaldırılan zorunlu grup sorulmaz')
  await yaz(`secenek_gruplari/records/${A.grup.id}`, { kaldirildi: false, zorunlu: false })
  assert.equal((await hesaplar())[g.body.oturum].toplam, 21000 + 15000)
})

test('fiyat değişince açık masadaki gönderilmiş siparişler aynı kalır; yeni sipariş yeni fiyattan', async () => {
  const masa = A.masalar[2]
  await servo(`personel/masa/${masa.id}/kapat`, kim(A, 'garson'))
  oldu(await servo(`personel/masa/${masa.id}/ac`, kim(A, 'garson')))
  const g = await servo('katil', { qr: masa.qr, body: { takma_ad: 'Bir' } })
  const misafir = { qr: masa.qr, misafir: g.body.anahtar }
  const ver = () => servo('siparis', { ...misafir, body: { kalemler: [{ urun: A.urun.id, adet: 1, secenekler: [A.secenek.id] }] } })
  const s = await ver()
  const [kalem] = await liste('siparis_kalemleri', `siparis="${s.body.id}"`)
  const yaz = (yol, body) => o.api('PATCH', yol, { token: A.sahip.token, body })
  assert.equal((await yaz(`urunler/records/${A.urun.id}`, { fiyat_kurus: 20000 })).status, 200)
  assert.equal((await yaz(`secenekler/records/${A.secenek.id}`, { fiyat_farki_kurus: 9000 })).status, 200)
  const toplam = async () => (await hesaplar())[g.body.oturum].toplam
  assert.equal(await toplam(), 21000)
  // onaylanan adet artışı da ilk fiyattan
  oldu(await servo(`personel/siparis/${s.body.id}/durum`, { ...kim(A, 'garson'), body: { durum: 'hazirlaniyor' } }))
  oldu(await servo(`siparis/${s.body.id}/degistir`, { ...misafir, body: { kalemler: [{ id: kalem.id, adet: 2 }] } }))
  oldu(await servo(`personel/siparis/${s.body.id}/istek`, { ...kim(A, 'garson'), body: { karar: 'onayla' } }))
  assert.equal(await toplam(), 42000)
  oldu(await ver())
  assert.equal(await toplam(), 42000 + 29000)
  await yaz(`urunler/records/${A.urun.id}`, { fiyat_kurus: 15000 })
  await yaz(`secenekler/records/${A.secenek.id}`, { fiyat_farki_kurus: 6000 })
})

test('satış özeti yalnızca kendi işletmesinin iptal edilmemiş siparişlerini sayar', async () => {
  const al = async (X) => (await servo('personel/ozet', { method: 'GET', ...kim(X, 'sahip') })).body
  const once = await al(B)
  const a = await al(A)
  const masa = A.masalar[2]
  await servo(`personel/masa/${masa.id}/kapat`, kim(A, 'garson'))
  oldu(await servo(`personel/masa/${masa.id}/ac`, kim(A, 'garson')))
  const g = await servo('katil', { qr: masa.qr, body: { takma_ad: 'Bir' } })
  const ver = () => servo('siparis', { qr: masa.qr, misafir: g.body.anahtar, body: { kalemler: [{ urun: A.urun.id, adet: 2, secenekler: [A.secenek.id] }] } })
  await ver()
  const iptal = await ver()
  oldu(await servo(`personel/siparis/${iptal.body.id}/durum`, { ...kim(A, 'garson'), body: { durum: 'iptal' } }))
  const sonra = await al(A)
  assert.deepEqual([sonra.bugun.toplam - a.bugun.toplam, sonra.bugun.siparis - a.bugun.siparis], [42000, 1])
  assert.deepEqual([sonra.hafta.toplam - a.hafta.toplam, sonra.hafta.siparis - a.hafta.siparis], [42000, 1])
  assert.deepEqual(await al(B), once)
})

test('yazıcı rotaları: anahtar sahibin, uyarı ve yeniden bas personelin; B, A\'nın siparişini basamaz', async () => {
  for (const X of [A, B]) await o.api('PATCH', `isletmeler/records/${X.isletme.id}`, { token: o.admin, body: { yazici_acik: true } })
  durum(await servo('personel/yazici/anahtar', { ...kim(A, 'garson') }), 403)
  durum(await servo('personel/yazici/anahtar/sil', { ...kim(A, 'garson') }), 403)
  oldu(await servo('personel/yazici/anahtar', kim(A, 'sahip')))
  oldu(await servo('personel/yazici/anahtar/sil', kim(A, 'sahip')))
  oldu(await servo('personel/yazici', { method: 'GET', ...kim(A, 'garson') }))
  const s = A.acik.siparis.id
  await o.api('PATCH', `siparisler/records/${s}`, { token: o.admin, body: { durum: 'hazirlaniyor' } })
  for (const b of ['sahip', 'garson']) durum(await servo(`personel/siparis/${s}/yeniden-bas`, kim(B, b)), 404, b)
  oldu(await servo(`personel/siparis/${s}/yeniden-bas`, kim(A, 'garson')))
  const [fis] = (await o.api('GET', `fis_isleri/records?filter=${encodeURIComponent(`siparis="${s}"`)}`, { token: o.admin })).body.items
  await o.api('PATCH', `fis_isleri/records/${fis.id}`, { token: o.admin, body: { durum: 'suresi_doldu' } })
  for (const b of ['sahip', 'garson']) durum(await servo(`personel/fis/${fis.id}/yeniden-bas`, kim(B, b)), 404, b)
  oldu(await servo(`personel/fis/${fis.id}/yeniden-bas`, kim(A, 'garson')))
})

test('asistan soru sayısı yalnız sahibindir', async () => {
  oldu(await servo('personel/asistan', { method: 'GET', ...kim(A, 'sahip') }))
  durum(await servo('personel/asistan', { method: 'GET', ...kim(A, 'garson') }), 403)
})

test('her personel rotası bu dosyada denendi', () => {
  const kayitli = [...readFileSync(new URL('../pb_hooks/rotalar.pb.js', import.meta.url), 'utf8').matchAll(/routerAdd\('(\w+)', '\/api\/servo\/((?:personel|davet)[^']*)'/g)]
  assert.ok(kayitli.length >= 20, `rota sayısı ${kayitli.length}`)
  for (const [, method, yol] of kayitli) {
    const kalip = new RegExp(`^${method} ${yol.replaceAll('{id}', '[^/]+')}$`)
    assert.ok([...cagrilan].some((c) => kalip.test(c)), `denenmemiş rota: ${method} ${yol}`)
  }
})
