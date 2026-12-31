// Testler için geçici bir PocketBase açar ve iki işletmelik veri kurar.
import { spawn, execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { bin, flags } from '../serve.mjs'

const PAROLA = 'test-parolasi-123'

const freePort = () => new Promise((resolve) => {
  const s = createServer().listen(0, '127.0.0.1', () => {
    const { port } = s.address()
    s.close(() => resolve(port))
  })
})

export async function ortamKur({ env = {} } = {}) {
  const dataDir = mkdtempSync(join(tmpdir(), 'servo-pb-'))
  execFileSync(bin, ['superuser', 'upsert', 'test@ornek.test', PAROLA, ...flags(dataDir)])
  const url = `http://127.0.0.1:${await freePort()}`
  // geliştiricinin asistan ayarı (gerçek model) teste sızmasın: ASISTAN_* yalnız verilen kadardır
  const temiz = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('ASISTAN_')))
  const server = spawn(bin, ['serve', ...flags(dataDir), `--http=${new URL(url).host}`], { stdio: 'ignore', env: { ...temiz, ...env } })

  // istek: { token, qr, misafir, body }
  async function api(method, path, { token, qr, misafir, body } = {}) {
    const headers = { 'content-type': 'application/json' }
    if (token) headers.authorization = token
    if (qr) headers['X-QR'] = qr
    if (misafir) headers['X-Misafir'] = misafir
    const res = await fetch(`${url}/api/collections${path && !path.startsWith('?') ? '/' : ''}${path}`, {
      method, headers, body: body && JSON.stringify(body),
    })
    const text = await res.text()
    return { status: res.status, body: text ? JSON.parse(text) : null }
  }

  for (let i = 0; ; i++) {
    try { if ((await fetch(`${url}/api/health`)).ok) break } catch { /* henüz açılmadı */ }
    if (i > 100) throw new Error('PocketBase açılmadı')
    await new Promise((r) => setTimeout(r, 100))
  }

  const login = async (collection, identity) => {
    const res = await api('POST', `${collection}/auth-with-password`, { body: { identity, password: PAROLA } })
    if (res.status !== 200) throw new Error(`giriş olmadı: ${identity}`)
    return res.body.token
  }
  const admin = await login('_superusers', 'test@ornek.test')

  // superuser ile kayıt ekler; hata olursa testi hemen durdurur
  async function ekle(collection, body) {
    const res = await api('POST', `${collection}/records`, { token: admin, body })
    if (res.status !== 200) throw new Error(`${collection}: ${JSON.stringify(res.body)}`)
    return res.body
  }
  const oku = async (collection, id) =>
    (await api('GET', `${collection}/records/${id}`, { token: admin })).body

  async function kisi(isletme, ad, rol, durum) {
    const email = `${ad}@ornek.test`
    const user = await ekle('users', { email, password: PAROLA, passwordConfirm: PAROLA })
    const personel = await ekle('personel', { isletme, kullanici: user.id, rol, durum })
    return { user, personel, token: await login('users', email) }
  }

  // Her tabloda en az bir kayıt: ayrım testleri hepsini dolaşır.
  async function isletmeKur(k) {
    const isletme = await ekle('isletmeler', { ad: `Kafe ${k}`, kisa_ad: `kafe-${k}`, aktif: true, diller: ['tr', 'en'] })
    const i = isletme.id
    const sahip = await kisi(i, `sahip-${k}`, 'sahip', 'aktif')
    const garson = await kisi(i, `garson-${k}`, 'garson', 'aktif')
    const bekleyen = await kisi(i, `bekleyen-${k}`, 'garson', 'bekliyor')
    const pasif = await kisi(i, `pasif-${k}`, 'sahip', 'pasif')

    const davet = await ekle('personel_davetleri', { isletme: i, olusturan: sahip.personel.id })
    const masa = async (n) => {
      const qr = `qr-${k}-${n}`.padEnd(32, 'x')
      return { ...(await ekle('masalar', { isletme: i, ad: `Masa ${n}`, qr_anahtari: qr })), qr }
    }
    const masalar = [await masa(1), await masa(2), await masa(3)]

    const kategori = await ekle('kategoriler', { isletme: i, ad: 'Kahve', sira: 1 })
    const urun = await ekle('urunler', { isletme: i, kategori: kategori.id, ad: 'Latte', fiyat_kurus: 15000, aktif: true })
    const tukendi = await ekle('urunler', { isletme: i, kategori: kategori.id, ad: 'Cheesecake', fiyat_kurus: 20000, aktif: true, tukendi: true })
    const grup = await ekle('secenek_gruplari', { isletme: i, urun: urun.id, ad: 'Süt' })
    const secenek = await ekle('secenekler', { isletme: i, grup: grup.id, ad: 'Bitkisel süt', fiyat_farki_kurus: 6000 })
    const baskaGrup = await ekle('secenek_gruplari', { isletme: i, urun: tukendi.id, ad: 'Sos' })
    const baskaSecenek = await ekle('secenekler', { isletme: i, grup: baskaGrup.id, ad: 'Çilek', fiyat_farki_kurus: 0 })
    const ceviri = await ekle('ceviriler', { isletme: i, kayit_turu: 'urunler', kayit: urun.id, dil: 'en', alan: 'ad', metin: 'Latte' })

    // masa 1 ve 2 açık, masa 3 kapalı
    const masaOturumu = async (masa, durum) => {
      const oturum = await ekle('masa_oturumlari', { isletme: i, masa: masa.id, durum, acan_personel: garson.personel.id })
      const anahtar = `m-${k}-${masa.ad.slice(-1)}`.padEnd(32, 'x')
      const takma = `takma-${k}-${masa.ad.slice(-1)}`
      const misafir = await ekle('misafirler', { isletme: i, oturum: oturum.id, takma_ad: takma, misafir_anahtari: anahtar })
      const siparis = await ekle('siparisler', { isletme: i, oturum: oturum.id, misafir: misafir.id, durum: 'yeni' })
      const kalem = await ekle('siparis_kalemleri', { isletme: i, siparis: siparis.id, urun: urun.id, adet: 1, birim_fiyat_kurus: 15000 })
      const kalemSecenegi = await ekle('kalem_secenekleri', { isletme: i, siparis_kalemi: kalem.id, secenek: secenek.id, fiyat_farki_kurus: 6000 })
      const odeme = await ekle('odeme_isaretleri', { isletme: i, oturum: oturum.id, misafir: misafir.id, tutar_kurus: 100, isaretleyen: garson.personel.id })
      return { oturum, misafir: { ...misafir, anahtar, takma }, siparis, kalem, kalemSecenegi, odeme }
    }
    const acik = await masaOturumu(masalar[0], 'acik')
    const diger = await masaOturumu(masalar[1], 'acik')
    const kapali = await masaOturumu(masalar[2], 'kapali')
    const cagri = await ekle('cagrilar', { isletme: i, masa: masalar[0].id, oturum: acik.oturum.id, tur: 'garson', durum: 'bekliyor' })
    const bekleme = await ekle('masa_beklemeleri', { isletme: i, masa: masalar[2].id, ozet: `ozet-${k}`, kapanis: new Date().toISOString() })
    const kayit = await ekle('asistan_kayitlari', { isletme: i, oturum: acik.oturum.id, soru: 'ne önerirsin', cevap: 'latte' })

    const yazici = await ekle('yazicilar', { isletme: i, ozet: `yazici-ozet-${k}` })
    const fis = await ekle('fis_isleri', { isletme: i, siparis: acik.siparis.id, tur: 'siparis', durum: 'basildi', icerik: { masa: '1' }, olusturma: new Date().toISOString() })

    return {
      isletme, sahip, garson, bekleyen, pasif, davet, masalar, kategori, urun, tukendi,
      grup, secenek, baskaSecenek, ceviri, acik, diger, kapali, cagri, kayit,
      // tablo adı -> bu işletmeye ait bir kayıt
      kayitlar: {
        isletmeler: isletme, personel: garson.personel, personel_davetleri: davet, masalar: masalar[0],
        kategoriler: kategori, urunler: urun, secenek_gruplari: grup, secenekler: secenek, ceviriler: ceviri,
        masa_oturumlari: acik.oturum, misafirler: acik.misafir, siparisler: acik.siparis,
        siparis_kalemleri: acik.kalem, kalem_secenekleri: acik.kalemSecenegi, cagrilar: cagri,
        odeme_isaretleri: acik.odeme, asistan_kayitlari: kayit, masa_beklemeleri: bekleme,
        yazicilar: yazici, fis_isleri: fis,
      },
    }
  }

  const A = await isletmeKur('a')
  const B = await isletmeKur('b')

  async function kapat() {
    const bitti = new Promise((r) => server.once('exit', r))
    server.kill()
    await bitti
    rmSync(dataDir, { recursive: true, force: true })
  }

  return { url, api, admin, ekle, oku, A, B, kapat }
}
