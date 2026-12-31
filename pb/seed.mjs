// Örnek veri: "Örnek Kafe" ve ayrımı denemek için ikinci bir işletme. PocketBase çalışıyor olmalı.
// Var olan işletme atlanır. Yarım kalan bir yüklemeden sonra pb/pb_data silinip yeniden denenir.
import { baglan, gerekli } from './baglan.mjs'

gerekli('SEED_PASSWORD')
const { SEED_PASSWORD } = process.env
const pb = await baglan()
const kok = (process.env.SERVO_ADRES || process.env.PB_URL || 'http://127.0.0.1:8090').replace(/\/+$/, '')
const ekle = (tablo, body) => pb.collection(tablo).create(body)

// [tr, en, kuruş, alerjenler, bitkisel süt seçeneği var mı, tükendi]
const ISLETMELER = [
  {
    ad: 'Örnek Kafe', kisa_ad: 'ornek-kafe', renk: '#8a3b2a', masa: 6,
    menu: [
      ['Kahve', 'Coffee', [
        ['Espresso', 'Espresso', 9000, [], false],
        ['Latte', 'Latte', 15000, ['sut'], true],
        ['Filtre kahve', 'Filter coffee', 11000, [], false],
      ]],
      ['Matcha', 'Matcha', [
        ['Matcha latte', 'Matcha latte', 18000, ['sut'], true],
        ['Buzlu matcha', 'Iced matcha', 17000, [], false],
      ]],
      ['Tatlı', 'Dessert', [
        ['San Sebastian cheesecake', 'San Sebastian cheesecake', 22000, ['sut', 'yumurta', 'gluten'], false],
        ['Matcha tiramisu', 'Matcha tiramisu', 21000, ['sut', 'yumurta', 'gluten'], false, true],
        ['Brownie', 'Brownie', 16000, ['sut', 'yumurta', 'gluten', 'soya'], false],
      ]],
    ],
  },
  {
    ad: 'Deneme Lokantası', kisa_ad: 'deneme-lokantasi', renk: '#3f6b4a', masa: 2,
    menu: [['Çorba', 'Soup', [['Mercimek çorbası', 'Lentil soup', 12000, [], false]]]],
  },
]

const eposta = (rol, kisaAd) => `${rol}@${kisaAd}.test`

for (const { menu, masa, ...isletme } of ISLETMELER) {
  const var_ = await pb.collection('isletmeler').getList(1, 1, { filter: pb.filter('kisa_ad = {:k}', { k: isletme.kisa_ad }) })
  if (var_.totalItems) {
    console.log(`${isletme.ad} zaten var, atlandı.`)
  } else {
    await kur(isletme, masa, menu)
    console.log(`${isletme.ad} yüklendi.`)
  }
  const masalar = await pb.collection('masalar').getFullList({
    filter: pb.filter('isletme.kisa_ad = {:k}', { k: isletme.kisa_ad }), sort: 'ad',
  })
  for (const m of masalar) console.log(`  Masa ${m.ad}: ${kok}/m/${isletme.kisa_ad}/${m.qr_anahtari}`)
  console.log(`  Giriş: ${eposta('sahip', isletme.kisa_ad)} (sahip), ${eposta('garson', isletme.kisa_ad)} (garson)`)
}
console.log(`
Personel paneli: ${kok}/panel
Parola: .env'deki SEED_PASSWORD (hesaplar ilk yüklenirken yazılı olan).`)
if (/\/\/(127\.|localhost)/.test(kok)) console.log(`Telefondan ya da başka bir cihazdan açarken ${new URL(kok).hostname} yerine bu bilgisayarın ağ adresini yazın.`)

async function kur(bilgi, masaSayisi, menu) {
  const { id: i } = await ekle('isletmeler', { ...bilgi, diller: ['tr', 'en'], aktif: true })

  for (const rol of ['sahip', 'garson']) {
    const email = eposta(rol, bilgi.kisa_ad)
    const user = await ekle('users', { email, password: SEED_PASSWORD, passwordConfirm: SEED_PASSWORD })
    await ekle('personel', { isletme: i, kullanici: user.id, rol, durum: 'aktif' })
  }
  // qr_anahtari boş bırakılır; sunucu rastgele üretir
  for (let n = 1; n <= masaSayisi; n++) await ekle('masalar', { isletme: i, ad: String(n) })

  const ingilizce = (kayit_turu, kayit, metin) =>
    ekle('ceviriler', { isletme: i, kayit_turu, kayit, dil: 'en', alan: 'ad', metin })

  for (const [sira, [tr, en, urunler]] of menu.entries()) {
    const kategori = await ekle('kategoriler', { isletme: i, ad: tr, sira })
    await ingilizce('kategoriler', kategori.id, en)
    for (const [urunSira, [ad, adEn, fiyat_kurus, alerjenler, bitkisel, tukendi = false]] of urunler.entries()) {
      const urun = await ekle('urunler', { kategori: kategori.id, ad, fiyat_kurus, alerjenler, tukendi, aktif: true, sira: urunSira })
      await ingilizce('urunler', urun.id, adEn)
      if (!bitkisel) continue
      const grup = await ekle('secenek_gruplari', { urun: urun.id, ad: 'Süt' })
      await ingilizce('secenek_gruplari', grup.id, 'Milk')
      const secenek = await ekle('secenekler', { grup: grup.id, ad: 'Bitkisel süt', fiyat_farki_kurus: 6000 })
      await ingilizce('secenekler', secenek.id, 'Plant-based milk')
    }
  }
}
