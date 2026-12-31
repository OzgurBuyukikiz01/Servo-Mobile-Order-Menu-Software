// npm run import -- <dosya.csv> <işletme kısa adı> [--yaz] [--fotograflar <klasör>]
// --yaz verilmezse yalnızca rapor. PocketBase çalışıyor olmalı.
import { readFileSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { parseArgs } from 'node:util'
import { aktar, coz, menuDolu } from './aktar.mjs'
import { baglan } from './baglan.mjs'

const { values, positionals } = parseArgs({
  options: { yaz: { type: 'boolean' }, fotograflar: { type: 'string' } },
  allowPositionals: true,
})
const [dosya, kisaAd] = positionals
if (!kisaAd) throw new Error('Kullanım: npm run import -- <dosya.csv> <işletme kısa adı> [--yaz]')
const klasor = values.fotograflar ?? dirname(dosya)

const pb = await baglan()
const isletme = await pb.collection('isletmeler').getFirstListItem(pb.filter('kisa_ad = {:kisaAd}', { kisaAd }))

const plan = coz(readFileSync(dosya), {
  fotografVar: (ad) => {
    const bilgi = statSync(join(klasor, ad), { throwIfNoEntry: false })
    return !!bilgi?.isFile() && bilgi.size <= 5 * 1024 * 1024
  },
})
const dolu = await menuDolu(pb, isletme.id)
const s = plan.sayilar
console.log(`${isletme.ad}: ${s.kategori} kategori, ${s.urun} ürün, ${s.secenekGrubu} seçenek grubu, ${s.secenek} seçenek.`)
console.log(plan.hatalar.length ? `${plan.hatalar.length} hata:` : 'Hatalı satır yok.')
for (const { satir, mesaj } of plan.hatalar) console.log(`  satır ${satir}: ${mesaj}`)
if (dolu) console.log('Bu işletmenin menüsü boş değil; yükleme yapılamaz.')

if (!values.yaz) console.log('Yalnızca rapor. Yazmak için --yaz ekleyin.')
else {
  await aktar(pb, isletme.id, plan, { fotografOku: (ad) => readFileSync(join(klasor, ad)) })
  console.log('Yüklendi.')
}
