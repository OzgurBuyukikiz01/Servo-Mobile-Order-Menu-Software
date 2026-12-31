// SPEC bölüm 7'deki altı kural. Her "yapamaz" testinin yanında bir "yapabilir" testi vardır:
// her şeyi kilitleyen bir şema bu dosyadan geçmemeli.
import { after, before, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { ortamKur } from './ortam.mjs'

let o, api, A, B
before(async () => {
  o = await ortamKur()
  ;({ api, A, B } = o)
})
after(() => o?.kapat())

const liste = (tablo, kim, sorgu = '') => api('GET', `${tablo}/records?perPage=200${sorgu}`, kim)
const gor = (tablo, id, kim) => api('GET', `${tablo}/records/${id}`, kim)
const yaz = (tablo, body, kim) => api('POST', `${tablo}/records`, { ...kim, body })
const degistir = (tablo, id, body, kim) => api('PATCH', `${tablo}/records/${id}`, { ...kim, body })
const sil = (tablo, id, kim) => api('DELETE', `${tablo}/records/${id}`, kim)
// sipariş yalnızca rotadan yazılır (aşama 2); doğrudan koleksiyon yazımı kapalıdır
const rota = async (yol, kim, body) => {
  const headers = {}
  if (kim.qr) headers['X-QR'] = kim.qr
  if (kim.misafir) headers['X-Misafir'] = kim.misafir
  const res = await fetch(`${o.url}/api/servo/${yol}`, { method: 'POST', headers, body: JSON.stringify(body) })
  return { status: res.status, body: await res.json() }
}
const siparisVer = (kim, kalem, ek = {}) => rota('siparis', kim, { ...ek, kalemler: [kalem] })
const yazilan = async (siparis) => {
  const [kalem] = (await liste('siparis_kalemleri', { token: o.admin }, `&filter=${encodeURIComponent(`siparis="${siparis}"`)}`)).body.items
  const secimler = (await liste('kalem_secenekleri', { token: o.admin }, `&filter=${encodeURIComponent(`siparis_kalemi="${kalem.id}"`)}`)).body.items
  return { kalem, secimler }
}

const reddedildi = (res, ne) => assert.ok([400, 403, 404].includes(res.status), `${ne}: ${res.status} ${JSON.stringify(res.body)}`)
const oldu = (res, ne) => assert.ok([200, 204].includes(res.status), `${ne}: ${res.status} ${JSON.stringify(res.body)}`)
// yasak bir liste hata da verebilir, boş da dönebilir
const gorunen = (res) => (res.status === 200 ? res.body.items.map((r) => r.id) : [])

const TABLOLAR = [
  'isletmeler', 'personel', 'personel_davetleri', 'masalar', 'kategoriler', 'urunler', 'secenek_gruplari',
  'secenekler', 'ceviriler', 'masa_oturumlari', 'misafirler', 'siparisler', 'siparis_kalemleri',
  'kalem_secenekleri', 'cagrilar', 'odeme_isaretleri', 'asistan_kayitlari', 'masa_beklemeleri', 'yazicilar', 'fis_isleri',
]
const PERSONEL_OKUR = TABLOLAR.filter((t) => !['personel_davetleri', 'asistan_kayitlari', 'masa_beklemeleri', 'yazicilar', 'fis_isleri'].includes(t))
const MENU = ['kategoriler', 'urunler', 'secenek_gruplari', 'secenekler', 'ceviriler']

// Sahibin kendi menüsüne ekleyebileceği örnek kayıtlar (hedef işletmenin üst kayıtlarıyla)
const menuKaydi = (X) => ({
  kategoriler: { isletme: X.isletme.id, ad: 'Tatlı' },
  urunler: { kategori: X.kategori.id, ad: 'Mocha', fiyat_kurus: 18000, aktif: true },
  secenek_gruplari: { urun: X.urun.id, ad: 'Boy' },
  secenekler: { grup: X.grup.id, ad: 'Yulaf', fiyat_farki_kurus: 6000 },
  ceviriler: { isletme: X.isletme.id, kayit_turu: 'urunler', kayit: X.urun.id, dil: 'en', alan: 'aciklama', metin: 'milky' },
})

describe('1: A işletmesinin personeli B işletmesini okuyamaz ve yazamaz', () => {
  for (const rol of ['sahip', 'garson']) {
    test(`${rol}: kendi kayıtlarını okur, B'ninkileri hiçbir tabloda göremez`, async () => {
      const kim = { token: A[rol].token }
      for (const tablo of TABLOLAR) {
        const ids = gorunen(await liste(tablo, kim))
        assert.ok(!ids.includes(B.kayitlar[tablo].id), `${tablo} listesinde B kaydı`)
        if (PERSONEL_OKUR.includes(tablo)) assert.ok(ids.includes(A.kayitlar[tablo].id), `${tablo}: kendi kaydı yok`)
        reddedildi(await gor(tablo, B.kayitlar[tablo].id, kim), `${tablo} görüntüleme`)
      }
      reddedildi(await gor('users', B.sahip.user.id, kim), 'B kullanıcısı')
      assert.deepEqual(gorunen(await liste('users', kim)), [A[rol].user.id])
    })

    test(`${rol}: B kaydını değiştiremez, silemez, B'ye kayıt ekleyemez`, async () => {
      const kim = { token: A[rol].token }
      for (const tablo of TABLOLAR) {
        const hedef = B.kayitlar[tablo]
        const once = await o.oku(tablo, hedef.id)
        reddedildi(await degistir(tablo, hedef.id, {}, kim), `${tablo} boş güncelleme`)
        reddedildi(await degistir(tablo, hedef.id, { isletme: A.isletme.id }, kim), `${tablo} kendine alma`)
        reddedildi(await sil(tablo, hedef.id, kim), `${tablo} silme`)
        assert.deepEqual(await o.oku(tablo, hedef.id), once, `${tablo} değişmiş`)
        const { id, ...kopya } = once
        reddedildi(await yaz(tablo, { ...kopya, isletme: B.isletme.id }, kim), `${tablo} ekleme`)
      }
      for (const [tablo, body] of Object.entries(menuKaydi(B))) {
        reddedildi(await yaz(tablo, body, kim), `${tablo}: B üst kaydına ekleme`)
        // kategorinin isletme dışında üst kaydı yok; A etiketiyle yazılan kayıt zaten A'nındır
        if (tablo !== 'kategoriler') reddedildi(await yaz(tablo, { ...body, isletme: A.isletme.id }, kim), `${tablo}: B üst kaydı, A etiketi`)
      }
    })
  }

  test('sahip kendi menüsüne ekler; isletme değerini sunucu üst kayıttan yazar', async () => {
    for (const [tablo, body] of Object.entries(menuKaydi(A))) {
      const res = await yaz(tablo, body, { token: A.sahip.token })
      oldu(res, tablo)
      assert.equal(res.body.isletme, A.isletme.id, tablo)
    }
  })

  test('sahip kendi kaydını B üst kaydına bağlayamaz, isletme alanını değiştiremez', async () => {
    const kim = { token: A.sahip.token }
    reddedildi(await degistir('urunler', A.urun.id, { kategori: B.kategori.id }, kim), 'ürün -> B kategorisi')
    reddedildi(await degistir('secenekler', A.secenek.id, { grup: B.grup.id }, kim), 'seçenek -> B grubu')
    reddedildi(await degistir('ceviriler', A.ceviri.id, { kayit: B.urun.id }, kim), 'çeviri -> B ürünü')
    reddedildi(await degistir('urunler', A.urun.id, { isletme: B.isletme.id }, kim), 'ürün -> B işletmesi')
  })

  test('giriş yapmayan hiçbir şey okuyamaz ve hesap açamaz', async () => {
    for (const tablo of [...TABLOLAR, 'users']) assert.deepEqual(gorunen(await liste(tablo)), [], tablo)
    const res = await yaz('users', { email: 'x@ornek.test', password: 'parola-12345', passwordConfirm: 'parola-12345' })
    reddedildi(res, 'açık kayıt')
  })

  test('QR anahtarı yalnızca kendi işletmesinin menüsünü açar', async () => {
    const kim = { qr: A.masalar[0].qr }
    for (const tablo of ['isletmeler', 'masalar', ...MENU]) {
      const ids = gorunen(await liste(tablo, kim))
      assert.ok(ids.includes(A.kayitlar[tablo].id), `${tablo}: kendi kaydı yok`)
      assert.ok(!ids.includes(B.kayitlar[tablo].id), `${tablo}: B kaydı`)
    }
    assert.deepEqual(gorunen(await liste('masalar', kim)), [A.masalar[0].id])
  })

  test('gizli anahtarlar yanıtlarda dönmez ve filtreyle aranamaz', async () => {
    const kim = { token: A.sahip.token }
    for (const [tablo, alan] of [['masalar', 'qr_anahtari'], ['misafirler', 'misafir_anahtari']]) {
      const res = await liste(tablo, kim)
      assert.ok(res.body.items.every((r) => !(alan in r)), alan)
      reddedildi(await liste(tablo, kim, `&filter=${encodeURIComponent(`${alan} != ""`)}`), `${alan} filtresi`)
    }
  })
})

describe('2: müşteri başka masanın siparişini ve hesabını göremez', () => {
  const musteri = () => ({ qr: A.masalar[0].qr, misafir: A.acik.misafir.anahtar })
  const hesap = (m) => ({
    masa_oturumlari: m.oturum, misafirler: m.misafir, siparisler: m.siparis,
    siparis_kalemleri: m.kalem, kalem_secenekleri: m.kalemSecenegi, odeme_isaretleri: m.odeme,
  })

  test('kendi masasının siparişini ve hesabını görür', async () => {
    for (const [tablo, kayit] of Object.entries(hesap(A.acik))) {
      assert.deepEqual(gorunen(await liste(tablo, musteri())), [kayit.id], tablo)
    }
  })

  test('başka masanınkini listeleyemez, göremez, değiştiremez, silemez', async () => {
    for (const m of [A.diger, B.acik]) {
      for (const [tablo, kayit] of Object.entries(hesap(m))) {
        assert.ok(!gorunen(await liste(tablo, musteri())).includes(kayit.id), tablo)
        reddedildi(await gor(tablo, kayit.id, musteri()), tablo)
        reddedildi(await degistir(tablo, kayit.id, {}, musteri()), `${tablo} güncelleme`)
        reddedildi(await sil(tablo, kayit.id, musteri()), `${tablo} silme`)
      }
    }
  })

  test('yalnızca QR anahtarıyla hiçbir sipariş görünmez', async () => {
    for (const tablo of Object.keys(hesap(A.acik))) {
      assert.deepEqual(gorunen(await liste(tablo, { qr: A.masalar[0].qr })), [], tablo)
    }
  })

  test('menü üzerinden ilişki filtresiyle başka masanın verisi sızmaz', async () => {
    for (const filtre of [
      `siparis_kalemleri_via_urun.siparis.misafir.takma_ad ?= "${A.diger.misafir.takma}"`,
      `siparis_kalemleri_via_urun.siparis.id ?= "${A.diger.siparis.id}"`,
    ]) {
      const res = await liste('urunler', musteri(), `&filter=${encodeURIComponent(filtre)}`)
      assert.deepEqual(gorunen(res), [], filtre)
    }
    const res = await liste('urunler', musteri(), '&expand=siparis_kalemleri_via_urun')
    const gelen = res.body.items.flatMap((u) => u.expand?.siparis_kalemleri_via_urun ?? []).map((k) => k.id)
    assert.ok(!gelen.includes(A.diger.kalem.id), 'expand sızdırdı')
  })

  // Gizli anahtar ilişki üzerinden filtrelenebilseydi harf harf tahmin edilebilirdi.
  test('ilişki üzerinden filtre ya da sıralama ile gizli anahtar sorgulanamaz', async () => {
    for (const [tablo, alan] of [
      ['isletmeler', 'masalar_via_isletme.qr_anahtari'],
      ['masalar', 'isletme.masalar_via_isletme.qr_anahtari'],
      ['urunler', 'isletme.masalar_via_isletme.qr_anahtari'],
      ['masa_oturumlari', 'misafirler_via_oturum.misafir_anahtari'],
      ['masa_oturumlari', 'masa.qr_anahtari'],
      ['siparisler', 'misafir.misafir_anahtari'],
    ]) {
      for (const sorgu of [`&filter=${encodeURIComponent(`${alan} ?~ "a"`)}`, `&filter=${encodeURIComponent(`${alan} ?~ "q"`)}`, `&sort=${alan}`]) {
        for (const kim of [musteri(), { token: A.garson.token }]) {
          const res = await liste(tablo, kim, sorgu)
          assert.equal(res.status, 400, `${tablo} ${sorgu}: ${res.status} ${JSON.stringify(res.body).slice(0, 200)}`)
        }
      }
    }
  })

  test('başka misafir ya da başka masa adına sipariş yazamaz', async () => {
    // kimlik anahtardan gelir; gövdede gönderilen oturum ve misafir yok sayılır
    const res = await siparisVer(musteri(), { urun: A.urun.id, adet: 1 }, { oturum: A.diger.oturum.id, misafir: A.diger.misafir.id })
    oldu(res, 'sipariş')
    const yazildi = await o.oku('siparisler', res.body.id)
    assert.deepEqual([yazildi.oturum, yazildi.misafir], [A.acik.oturum.id, A.acik.misafir.id])
    reddedildi(await rota(`siparis/${A.diger.siparis.id}/degistir`, musteri(), { iptal: true }), 'komşunun siparişi')
  })
})

describe('3: kapalı oturuma sipariş yazılamaz', () => {
  test('açık oturum sipariş, kalem ve seçenek kabul eder', async () => {
    const kim = { qr: A.masalar[0].qr, misafir: A.acik.misafir.anahtar }
    const res = await siparisVer(kim, { urun: A.urun.id, adet: 2, not: 'soğansız', secenekler: [A.secenek.id] })
    oldu(res, 'sipariş')
    assert.equal((await o.oku('siparisler', res.body.id)).isletme, A.isletme.id)
  })

  test('kapalı oturuma sipariş yazılamaz, değiştirilemez, hesap okunamaz', async () => {
    const kim = { qr: A.masalar[2].qr, misafir: A.kapali.misafir.anahtar }
    reddedildi(await siparisVer(kim, { urun: A.urun.id, adet: 1 }), 'sipariş')
    reddedildi(await rota(`siparis/${A.kapali.siparis.id}/degistir`, kim, { iptal: true }), 'değişiklik')
    assert.deepEqual(gorunen(await liste('siparisler', kim)), [])
  })

  test('yalnızca QR anahtarı sipariş hakkı vermez', async () => {
    reddedildi(await siparisVer({ qr: A.masalar[0].qr }, { urun: A.urun.id, adet: 1 }), 'QR ile sipariş')
    reddedildi(await siparisVer({}, { urun: A.urun.id, adet: 1 }), 'anonim sipariş')
  })

  test('tükendi ürün eklenemez, sipariş "yeni" dışında bir durumla açılamaz', async () => {
    const kim = { qr: A.masalar[0].qr, misafir: A.acik.misafir.anahtar }
    reddedildi(await siparisVer(kim, { urun: A.tukendi.id, adet: 1 }), 'tükendi')
    const res = await siparisVer(kim, { urun: A.urun.id, adet: 1 }, { durum: 'hazir' })
    oldu(res, 'sipariş')
    assert.equal((await o.oku('siparisler', res.body.id)).durum, 'yeni')
  })
})

describe('4: garson fiyat ve menü değiştiremez, personel onaylayamaz', () => {
  test('garson menüye dokunamaz', async () => {
    const kim = { token: A.garson.token }
    for (const [tablo, body] of Object.entries(menuKaydi(A))) {
      reddedildi(await yaz(tablo, body, kim), `${tablo} ekleme`)
      reddedildi(await degistir(tablo, A.kayitlar[tablo].id, {}, kim), `${tablo} güncelleme`)
      reddedildi(await sil(tablo, A.kayitlar[tablo].id, kim), `${tablo} silme`)
    }
    reddedildi(await degistir('urunler', A.urun.id, { fiyat_kurus: 1 }, kim), 'fiyat')
    reddedildi(await degistir('isletmeler', A.isletme.id, { ad: 'x' }, kim), 'ayar')
  })

  test('garson personel onaylayamaz', async () => {
    reddedildi(await degistir('personel', A.bekleyen.personel.id, { durum: 'aktif' }, { token: A.garson.token }), 'onay')
    assert.equal((await o.oku('personel', A.bekleyen.personel.id)).durum, 'bekliyor')
  })

  test('sahip fiyat ve ayar değiştirir, ama yöneticiye ait alanları değiştiremez', async () => {
    const kim = { token: A.sahip.token }
    oldu(await degistir('urunler', A.urun.id, { fiyat_kurus: 15000 }, kim), 'fiyat')
    oldu(await degistir('isletmeler', A.isletme.id, { ad: 'Kafe a', renk: '#336644' }, kim), 'ayar')
    for (const body of [{ ar_acik: true }, { yazici_acik: true }, { aktif: false }, { kisa_ad: 'baska' }]) {
      reddedildi(await degistir('isletmeler', A.isletme.id, body, kim), Object.keys(body)[0])
    }
    await degistir('isletmeler', A.isletme.id, { 'kisa_ad:autogenerate': 'baska' }, kim)
    assert.equal((await o.oku('isletmeler', A.isletme.id)).kisa_ad, 'kafe-a', 'kisa_ad:autogenerate')
  })

  test('sahip garsonu onaylar ve pasife alır; rolü ve bağlı kullanıcıyı değiştiremez', async () => {
    const kim = { token: A.sahip.token }
    const id = A.bekleyen.personel.id
    reddedildi(await degistir('personel', id, { rol: 'sahip' }, kim), 'rol')
    reddedildi(await degistir('personel', id, { kullanici: B.garson.user.id }, kim), 'kullanıcı')
    reddedildi(await degistir('personel', A.sahip.personel.id, { durum: 'pasif' }, kim), 'sahip kaydı')
    oldu(await degistir('personel', id, { durum: 'aktif' }, kim), 'onay')
    oldu(await degistir('personel', id, { durum: 'pasif' }, kim), 'pasif')
    oldu(await degistir('personel', id, { durum: 'bekliyor' }, { token: o.admin }), 'geri al')
  })

  // PocketBase "alan+" / "+alan" eklerini de kabul eder; kurallar bunlarla aşılmamalı.
  test('sahip rolü ve bağlı kullanıcıyı alan ekleriyle de değiştiremez', async () => {
    const id = A.bekleyen.personel.id
    const once = await o.oku('personel', id)
    const yeni = await o.ekle('users', { email: 'bos@ornek.test', password: 'test-parolasi-123', passwordConfirm: 'test-parolasi-123' })
    for (const body of [{ 'rol+': 'sahip' }, { '+rol': 'sahip' }, { 'rol-': 'garson' }, { 'kullanici+': yeni.id }, { '+kullanici': yeni.id }, { 'kullanici-': once.kullanici }]) {
      await degistir('personel', id, body, { token: A.sahip.token })
      const simdi = await o.oku('personel', id)
      assert.deepEqual([simdi.rol, simdi.kullanici], [once.rol, once.kullanici], JSON.stringify(body))
    }
  })

  test('para alanları tam sayıdır', async () => {
    reddedildi(await degistir('urunler', A.urun.id, { fiyat_kurus: 150.5 }, { token: A.sahip.token }), 'ondalık')
    reddedildi(await degistir('urunler', A.urun.id, { fiyat_kurus: -1 }, { token: A.sahip.token }), 'eksi')
  })
})

describe('5: bekleyen ve pasif personel hiçbir veriye erişemez', () => {
  for (const kisi of ['bekleyen', 'pasif']) {
    test(`${kisi}: hiçbir tabloyu okuyamaz ve yazamaz`, async () => {
      const kim = { token: A[kisi].token }
      for (const tablo of TABLOLAR) {
        assert.deepEqual(gorunen(await liste(tablo, kim)), [], tablo)
        reddedildi(await gor(tablo, A.kayitlar[tablo].id, kim), `${tablo} görüntüleme`)
        reddedildi(await degistir(tablo, A.kayitlar[tablo].id, {}, kim), `${tablo} güncelleme`)
      }
      for (const [tablo, body] of Object.entries(menuKaydi(A))) reddedildi(await yaz(tablo, body, kim), `${tablo} ekleme`)
    })
  }
})

describe('6: müşteri kendi fiyatını yazamaz', () => {
  const kim = () => ({ qr: A.masalar[0].qr, misafir: A.acik.misafir.anahtar })

  test('gönderilen fiyat yok sayılır; ürün ve seçenek fiyatı sunucudan gelir', async () => {
    const res = await siparisVer(kim(), { urun: A.urun.id, adet: 1, secenekler: [A.secenek.id], birim_fiyat_kurus: 1, fiyat_farki_kurus: -15000 })
    oldu(res, 'sipariş')
    const { kalem, secimler } = await yazilan(res.body.id)
    assert.equal(kalem.birim_fiyat_kurus, 15000)
    assert.deepEqual(secimler.map((s) => s.fiyat_farki_kurus), [6000])
  })

  test('fiyatı sonradan değiştiremez, başka ürünün ya da işletmenin seçeneğini ekleyemez', async () => {
    const res = await siparisVer(kim(), { urun: A.urun.id, adet: 1 })
    oldu(res, 'sipariş')
    const { kalem } = await yazilan(res.body.id)
    reddedildi(await degistir('siparis_kalemleri', kalem.id, { birim_fiyat_kurus: 1 }, kim()), 'doğrudan güncelleme')
    oldu(await rota(`siparis/${res.body.id}/degistir`, kim(), { kalemler: [{ id: kalem.id, adet: 2, birim_fiyat_kurus: 1 }] }), 'adet')
    const sonra = (await yazilan(res.body.id)).kalem
    assert.deepEqual([sonra.adet, sonra.birim_fiyat_kurus], [2, 15000])
    for (const secenek of [A.baskaSecenek.id, B.secenek.id]) {
      reddedildi(await siparisVer(kim(), { urun: A.urun.id, adet: 1, secenekler: [secenek] }), 'yabancı seçenek')
    }
    reddedildi(await siparisVer(kim(), { urun: B.urun.id, adet: 1 }), 'B ürünü')
  })

  test('paylaşım listesi müşteriden alınmaz, adet pozitif tam sayıdır', async () => {
    const res = await siparisVer(kim(), { urun: A.urun.id, adet: 1, birim_paylari: [[A.acik.misafir.id]] })
    oldu(res, 'sipariş')
    assert.ok(!(await yazilan(res.body.id)).kalem.birim_paylari?.length)
    for (const adet of [0, -1, 1.5]) reddedildi(await siparisVer(kim(), { urun: A.urun.id, adet }), `adet ${adet}`)
  })
})

describe('kapalı işletme (aktif = false): personel ve müşteri erişimi kesilir, veri durur', () => {
  const kapat = (aktif) => degistir('isletmeler', A.isletme.id, { aktif }, { token: o.admin })
  const sayilar = async () => Object.fromEntries(await Promise.all(TABLOLAR.map(
    async (t) => [t, (await liste(t, { token: o.admin })).body.totalItems])))
  // başlık yok, rota /api/collections dışında
  const durum = async (qr) => {
    const res = await fetch(`${o.url}/api/servo/masa`, { headers: qr ? { 'X-QR': qr } : {} })
    return { status: res.status, body: await res.json() }
  }
  const kimler = () => ({
    sahip: { token: A.sahip.token },
    garson: { token: A.garson.token },
    musteri: { qr: A.masalar[0].qr, misafir: A.acik.misafir.anahtar },
    qr: { qr: A.masalar[0].qr },
  })
  let once
  before(async () => {
    once = await sayilar()
    oldu(await kapat(false), 'kapatma')
  })
  after(() => kapat(true))

  test('personel ve müşteri hiçbir tabloyu okuyamaz', async () => {
    for (const [ad, kim] of Object.entries(kimler())) {
      for (const tablo of TABLOLAR) {
        assert.deepEqual(gorunen(await liste(tablo, kim)), [], `${ad} ${tablo}`)
        reddedildi(await gor(tablo, A.kayitlar[tablo].id, kim), `${ad} ${tablo} görüntüleme`)
      }
    }
  })

  test('personel ve müşteri yazamaz', async () => {
    const sahip = kimler().sahip
    for (const [tablo, body] of Object.entries(menuKaydi(A))) {
      reddedildi(await yaz(tablo, { ...body, ad: 'Kapalıyken', alan: 'ad', dil: 'de' }, sahip), `${tablo} ekleme`)
      reddedildi(await degistir(tablo, A.kayitlar[tablo].id, {}, sahip), `${tablo} güncelleme`)
      reddedildi(await sil(tablo, A.kayitlar[tablo].id, sahip), `${tablo} silme`)
    }
    reddedildi(await degistir('isletmeler', A.isletme.id, { ad: 'x' }, sahip), 'ayar')
    reddedildi(await degistir('personel', A.garson.personel.id, { durum: 'pasif' }, sahip), 'personel')
    const { musteri } = kimler()
    reddedildi(await yaz('siparisler', { oturum: A.acik.oturum.id, misafir: A.acik.misafir.id, durum: 'yeni' }, musteri), 'sipariş')
    reddedildi(await yaz('siparis_kalemleri', { siparis: A.acik.siparis.id, urun: A.urun.id, adet: 1 }, musteri), 'kalem')
    reddedildi(await yaz('kalem_secenekleri', { siparis_kalemi: A.acik.kalem.id, secenek: A.secenek.id }, musteri), 'seçenek')
  })

  // sonradan açılan yazma kuralları da koşulu taşısın diye bütün tablolar dolaşılır
  test('personel ve müşteri hiçbir tabloda güncelleyemez ve silemez', async () => {
    for (const [ad, kim] of Object.entries(kimler())) {
      for (const tablo of TABLOLAR) {
        reddedildi(await degistir(tablo, A.kayitlar[tablo].id, {}, kim), `${ad} ${tablo} güncelleme`)
        reddedildi(await sil(tablo, A.kayitlar[tablo].id, kim), `${ad} ${tablo} silme`)
      }
    }
  })

  test('yönetici erişir, veri silinmez, öteki işletme etkilenmez', async () => {
    oldu(await gor('isletmeler', A.isletme.id, { token: o.admin }), 'yönetici')
    assert.deepEqual(await sayilar(), once)
    oldu(await gor('siparisler', B.acik.siparis.id, { token: B.sahip.token }), 'B sahibi')
  })

  test('QR durum rotası yalnızca hizmette olup olmadığını söyler', async () => {
    assert.deepEqual(await durum(A.masalar[0].qr), { status: 200, body: { hizmette: false } })
    assert.deepEqual(await durum(B.masalar[0].qr), { status: 200, body: { hizmette: true } })
    assert.equal((await durum('yanlis-anahtar')).status, 404)
    assert.equal((await durum()).status, 404)
  })

  test('yeniden açılınca erişim geri gelir', async () => {
    oldu(await kapat(true), 'açma')
    for (const kim of [kimler().sahip, kimler().musteri]) oldu(await gor('urunler', A.urun.id, kim), 'ürün')
    await kapat(false)
  })
})

// Dosya adresleri girişsiz açılır (SPEC 7): yalnızca herkese açık menü görselleri ve 3B modeller yüklenebilir.
test('dosya alanları yalnızca logo, ürün fotoğrafı ve 3B modeldir', async () => {
  const res = await api('GET', '?perPage=500', { token: o.admin })
  assert.equal(res.body.items.length, res.body.totalItems)
  const alanlar = res.body.items
    .filter((c) => !c.system)
    .flatMap((c) => c.fields.filter((f) => f.type === 'file').map((f) => `${c.name}.${f.name}`))
  assert.deepEqual(alanlar.sort(), ['isletmeler.logo', 'urunler.fotograf', 'urunler.model_glb', 'urunler.model_usdz'])
})
