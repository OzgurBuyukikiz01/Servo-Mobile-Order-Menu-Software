// Yönetici komutları (SPEC 2). Superuser bilgisi yalnızca .env'den okunur; uygulamada yönetici ekranı yoktur.
// Kullanım ve örnekler: docs/YONETICI.md
import { randomBytes } from 'node:crypto'
import { baglan } from './baglan.mjs'

const KULLANIM = `Kullanım:
  npm run isletme -- ekle <kısa ad> "<ad>" <masa sayısı>
  npm run isletme -- ac|kapat <kısa ad>
  npm run sahip -- <kısa ad> <e-posta>
  npm run personel -- <kısa ad> <e-posta> aktif|pasif
  npm run parola -- <kısa ad> <e-posta>
  npm run ar -- <kısa ad> ac|kapat
  npm run yazici -- <kısa ad> ac|kapat
  npm run asistan -- <kısa ad> ac|kapat`
const dur = (ileti = KULLANIM) => { console.error(ileti); process.exit(1) }

const [komut, ...a] = process.argv.slice(2)

const isletmeBul = (kisaAd) => pb.collection('isletmeler')
  .getFirstListItem(pb.filter('kisa_ad = {:k}', { k: kisaAd ?? '' }))
  .catch(() => dur(`İşletme yok: ${kisaAd}`))
const acik = (deger) => (deger === 'ac' ? true : deger === 'kapat' ? false : dur())
// yalnız bu işletmenin personeli bulunur; başkasınınki "yok"tur
const personelBul = async (i, eposta) => {
  const u = await pb.collection('users').getFirstListItem(pb.filter('email = {:e}', { e: eposta })).catch(() => null)
  const p = u && await pb.collection('personel')
    .getFirstListItem(pb.filter('kullanici = {:k} && isletme = {:i}', { k: u.id, i: i.id })).catch(() => null)
  return p || dur(`Bu işletmede böyle bir personel yok: ${eposta}`)
}
// verilen parola bir kez yazılır; ilk girişte değiştirilmesi zorunludur
const geciciParola = () => randomBytes(15).toString('base64url')
const parolaYaz = (parola) => `Parola: ${parola}\nBu parola bir daha gösterilmez; ilk girişte değiştirilmesi istenir.`

const komutlar = {
  async isletme() {
    if (a[0] !== 'ekle') {
      const aktif = acik(a[0])
      const i = await isletmeBul(a[1])
      await pb.collection('isletmeler').update(i.id, { aktif })
      return console.log(`${i.ad}: ${aktif ? 'hizmette' : 'kapalı'}`)
    }
    const [, kisa_ad, ad, sayi] = a
    const masa = Number(sayi)
    if (!ad || !/^[a-z0-9-]+$/.test(kisa_ad ?? '') || !Number.isInteger(masa) || masa < 1 || masa > 100) dur()
    // kapalı açılır: menü ve QR hazır olmadan hizmet vermez
    const i = await pb.collection('isletmeler').create({ kisa_ad, ad, diller: ['tr', 'en'], aktif: false, ar_acik: false })
    for (let n = 1; n <= masa; n++) await pb.collection('masalar').create({ isletme: i.id, ad: String(n) })
    console.log(`${ad}: ${masa} masayla açıldı (kapalı). Sırada: import, sahip, qr, isletme ac.`)
  },

  async sahip() {
    const [kisaAd, eposta] = a
    if (!eposta) dur()
    const i = await isletmeBul(kisaAd)
    const parola = geciciParola()
    // var olan e-posta burada reddedilir (kimlik benzersizdir)
    const u = await pb.collection('users').create({ email: eposta, password: parola, passwordConfirm: parola })
    try {
      await pb.collection('personel').create({ isletme: i.id, kullanici: u.id, rol: 'sahip', durum: 'aktif', parola_zorunlu: true })
    } catch (e) {
      await pb.collection('users').delete(u.id)
      throw e
    }
    console.log(`Sahip: ${eposta} (${i.ad})\n${parolaYaz(parola)}`)
  },

  async personel() {
    const [kisaAd, eposta, durum] = a
    if (durum !== 'aktif' && durum !== 'pasif') dur()
    const i = await isletmeBul(kisaAd)
    const p = await personelBul(i, eposta)
    await pb.collection('personel').update(p.id, { durum })
    console.log(`${eposta}: ${durum}`)
  },

  async parola() {
    const [kisaAd, eposta] = a
    if (!eposta) dur()
    const i = await isletmeBul(kisaAd)
    const p = await personelBul(i, eposta)
    const parola = geciciParola()
    // önce zorunluluk: parola yazılamazsa hesap güvenli tarafta kalır
    await pb.collection('personel').update(p.id, { parola_zorunlu: true })
    // parola değişince PocketBase kullanıcının açık oturumlarını geçersiz kılar
    await pb.collection('users').update(p.kullanici, { password: parola, passwordConfirm: parola })
    console.log(`${eposta} (${i.ad})\n${parolaYaz(parola)}`)
  },

  async yazici() {
    const deger = acik(a[1])
    const i = await isletmeBul(a[0])
    await pb.collection('isletmeler').update(i.id, { yazici_acik: deger })
    console.log(`${i.ad}: fiş yazıcısı ${deger ? 'açık' : 'kapalı'}`)
  },

  async asistan() {
    const deger = acik(a[1])
    const i = await isletmeBul(a[0])
    await pb.collection('isletmeler').update(i.id, { asistan_acik: deger })
    console.log(`${i.ad}: asistan ${deger ? 'açık' : 'kapalı'}`)
  },

  async ar() {
    const deger = acik(a[1])
    const i = await isletmeBul(a[0])
    await pb.collection('isletmeler').update(i.id, { ar_acik: deger })
    console.log(`${i.ad}: AR ${deger ? 'açık' : 'kapalı'}`)
  },
}

if (!komutlar[komut]) dur()
const pb = await baglan()
try {
  await komutlar[komut]()
} catch (e) {
  dur(`Olmadı: ${e.message} ${JSON.stringify(e.response?.data ?? {})}`)
}
