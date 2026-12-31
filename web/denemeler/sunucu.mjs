// Denemenin kendi sunucuları: boş veri klasöründe PocketBase, örnek veri, Vite. Adres ve kimlikler
// playwright.config.mjs'den çevreyle gelir.
import { execFileSync, spawn } from 'node:child_process'
import { rmSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { bin, flags } from '../../pb/serve.mjs'

const { PB_URL, PB_SUPERUSER_EMAIL, PB_SUPERUSER_PASSWORD, SERVO_WEB_PORT } = process.env
const veri = join(tmpdir(), 'servo-deneme')
const acik = () => fetch(`${PB_URL}/api/health`).then((r) => r.ok, () => false)

if (await acik()) throw new Error(`${PB_URL} zaten kullanımda; deneme başkasının sunucusuna bağlanmaz`)
rmSync(veri, { recursive: true, force: true })
execFileSync(bin, ['superuser', 'upsert', PB_SUPERUSER_EMAIL, PB_SUPERUSER_PASSWORD, ...flags(veri)])
spawn(bin, ['serve', ...flags(veri), `--http=${new URL(PB_URL).host}`], { stdio: 'inherit' })
for (let i = 0; !(await acik()); i++) {
  if (i > 100) throw new Error('PocketBase açılmadı')
  await new Promise((r) => setTimeout(r, 100))
}
execFileSync(process.execPath, ['pb/seed.mjs'], { stdio: 'inherit' })
// sahte model: menüdeki satıştaki ilk ürünü sorunun dilinde önerir; soruda "bozuk" geçerse hata verir, "fiyat" ya da
// "price" geçerse metne fiyat yazar (sunucu metni göstermez)
createServer(async (giren, cevap) => {
  const ileti = JSON.parse(Buffer.concat(await giren.toArray())).messages.at(-1).content
  if (ileti.includes('<soru>"bozuk')) return cevap.writeHead(500).end()
  const urun = JSON.parse(ileti.match(/<menu>(.*)<\/menu>/s)[1]).find((u) => !u.tukendi)
  const ingilizce = ileti.includes('Answer language: English')
  const metin = /fiyat|price/.test(ileti.split('<soru>')[1])
    ? (ingilizce ? 'It is fifty euros.' : 'Bu yüz elli lira.')
    : (ingilizce ? 'You can try this one.' : 'Bunu deneyebilirsiniz.')
  const content = JSON.stringify({ metin, yuz: 'acikmis', urunler: [urun.no] })
  cevap.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ choices: [{ message: { content } }] }))
}).listen(new URL(process.env.ASISTAN_ADRES).port, '127.0.0.1')
spawn(`assistant/.venv/${process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python'}`, ['assistant/servis.py'], { stdio: 'inherit' })
// açık geliştirme sunucusunun yanında ayrı kapıda ve ayrı önbellekte çalışır
spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'web', '--port', SERVO_WEB_PORT, '--strictPort', '--bypass-lock'], { stdio: 'inherit' })
