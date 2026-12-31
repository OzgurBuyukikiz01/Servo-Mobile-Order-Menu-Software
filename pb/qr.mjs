// npm run qr -- <işletme kısa adı> <sitenin adresi>   ör. npm run qr -- ornek-kafe http://192.168.1.20:5173
// Yazdırılabilir sayfayı cikti/ altına yazar. Masa anahtarları gizlidir: cikti/ depoya girmez.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import qrcode from 'qrcode-generator'
import { baglan } from './baglan.mjs'

const [kisaAd, adres] = process.argv.slice(2)
if (!kisaAd || !/^https?:\/\/[^/]+\/?$/.test(adres ?? '')) {
  throw new Error('Kullanım: npm run qr -- <işletme kısa adı> <adres, ör. http://192.168.1.20:5173>')
}

const pb = await baglan()
const isletme = await pb.collection('isletmeler').getFirstListItem(pb.filter('kisa_ad = {:kisaAd}', { kisaAd }))
const masalar = await pb.collection('masalar').getFullList({ filter: pb.filter('isletme = {:i}', { i: isletme.id }) })
masalar.sort((a, b) => a.ad.localeCompare(b.ad, 'tr', { numeric: true }))

const metinler = (isletme.diller?.length ? isletme.diller : ['tr']).flatMap((dil) => {
  try {
    return [JSON.parse(readFileSync(new URL(`../web/src/locales/${dil}.json`, import.meta.url), 'utf8'))]
  } catch {
    return []
  }
})
const kacir = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)
const birlikte = (anahtar) => kacir(metinler.map((m) => m[anahtar]).join(' / '))

const kartlar = masalar.map((m) => {
  const qr = qrcode(0, 'M')
  qr.addData(`${adres.replace(/\/$/, '')}/m/${kisaAd}/${m.qr_anahtari}`)
  qr.make()
  return `<section><h1>${kacir(isletme.ad)}</h1>${qr.createSvgTag({ cellSize: 4, margin: 16, scalable: true })}
<h2>${birlikte('masa')} ${kacir(m.ad)}</h2><p>${birlikte('qrOkut')}</p></section>`
})

const sayfa = `<!doctype html><meta charset="utf-8"><title>QR - ${kacir(isletme.ad)}</title>
<style>
  body { margin: 0; font-family: system-ui, sans-serif; text-align: center; }
  main { display: grid; grid-template-columns: repeat(2, 1fr); gap: 4mm; padding: 4mm; }
  section { border: 1px dashed #999; padding: 6mm; break-inside: avoid; }
  svg { inline-size: 100%; max-inline-size: 60mm; block-size: auto; }
  h1, h2, p { margin: 0; overflow-wrap: anywhere; } h1 { font-size: 16pt; } h2 { font-size: 22pt; } p { font-size: 10pt; }
  @page { size: A4; margin: 8mm; }
</style>
<main>${kartlar.join('\n')}</main>`

// SERVO_CIKTI: denemeler kullanıcının sayfasının üstüne yazmasın
const klasor = process.env.SERVO_CIKTI ? pathToFileURL(resolve(process.env.SERVO_CIKTI) + sep) : new URL('../cikti/', import.meta.url)
mkdirSync(klasor, { recursive: true })
writeFileSync(new URL(`qr-${kisaAd}.html`, klasor), sayfa)
console.log(`${masalar.length} masa: ${fileURLToPath(new URL(`qr-${kisaAd}.html`, klasor))}`)
