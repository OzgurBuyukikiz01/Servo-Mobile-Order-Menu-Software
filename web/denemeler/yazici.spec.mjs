// Fiş yazıcısı ekranları (SPEC 3.6): Ayarlar'da anahtar, panelde uyarı, "yeniden bas" ve yalnız fişle "Teslim et".
import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import PocketBase from 'pocketbase'
import { DAR, darUygun } from './dar.mjs'

let pb, isletme, masa

test.beforeAll(async () => {
  process.loadEnvFile('.env')
  pb = new PocketBase(process.env.PB_URL)
  await pb.collection('_superusers').authWithPassword(process.env.PB_SUPERUSER_EMAIL, process.env.PB_SUPERUSER_PASSWORD)
  isletme = await pb.collection('isletmeler').getFirstListItem('kisa_ad = "ornek-kafe"')
  masa = await pb.collection('masalar').getFirstListItem(`isletme = "${isletme.id}" && ad = "4"`)
  await pb.collection('isletmeler').update(isletme.id, { yazici_acik: true })
})
const bosalt = async () => {
  for (const o of await pb.collection('masa_oturumlari').getFullList({ filter: `masa = "${masa.id}" && durum = "acik"` })) {
    await pb.collection('masa_oturumlari').update(o.id, { durum: 'kapali' })
  }
  for (const f of await pb.collection('fis_isleri').getFullList({ filter: `isletme = "${isletme.id}"` })) await pb.collection('fis_isleri').delete(f.id)
}
test.afterEach(async ({ browser }) => {
  for (const c of browser.contexts()) await c.close()
  await bosalt()
  await pb.collection('isletmeler').update(isletme.id, { yalniz_fis: false })
})
test.afterAll(async () => {
  await pb.collection('isletmeler').update(isletme.id, { yazici_acik: false })
})

test('anahtar, basılamayan fiş uyarısı, yeniden bas ve yalnız fişle teslim; dar ekran', async ({ browser, contextOptions }, { project }) => {
  test.setTimeout(90_000)
  await bosalt()
  const m = JSON.parse(readFileSync(`web/src/locales/${project.name === 'iphone' ? 'tr' : 'en'}.json`, 'utf8'))
  const y = m.yonetim
  const resim = (page, ad) => page.screenshot({ path: `docs/denemeler/yazici-${project.name}-${ad}.png`, scale: 'css', fullPage: true })

  // müşteri sipariş verir
  const telefon = await (await browser.newContext(contextOptions)).newPage()
  await telefon.goto(`/m/ornek-kafe/${masa.qr_anahtari}`)
  await telefon.locator('.karsilama').click()
  await telefon.locator('.alt-cubuk').getByLabel(m.siparis.takmaAd).fill('Şükrü')
  await telefon.locator('.alt-cubuk').getByRole('button', { name: m.siparis.katil }).click()
  await telefon.locator('.urun').filter({ has: telefon.getByRole('heading', { name: 'Latte', exact: true }) }).locator('.ekle').click()
  await telefon.locator('.pencere').getByRole('button', { name: m.siparis.sepeteEkle }).click()
  await telefon.locator('.alt-cubuk').getByRole('button', { name: `${m.siparis.sepet} (1)` }).click()
  await telefon.locator('.pencere').getByRole('button', { name: m.siparis.gonder }).click()

  const panel = await (await browser.newContext({ baseURL: project.use.baseURL, locale: project.use.locale, viewport: DAR })).newPage()
  panel.on('dialog', (d) => d.accept())
  await panel.goto('/panel')
  await panel.getByLabel(m.panel.eposta).fill('sahip@ornek-kafe.test')
  await panel.getByLabel(m.panel.parola).fill(process.env.SEED_PASSWORD)
  await panel.getByRole('button', { name: m.panel.giris }).click()
  const bolum = (ad) => panel.getByRole('navigation', { name: m.panel.bolumler }).getByRole('button', { name: ad, exact: true })

  // Ayarlar: anahtar bir kez görünür; yalnız fişle çalışma açılır
  await bolum(y.ayarlar).click()
  const yazici = panel.getByRole('region', { name: y.yazici })
  await yazici.getByRole('button', { name: new RegExp(`^(${y.anahtarUret}|${y.anahtarYenile})$`) }).click() // ikinci profilde anahtar zaten var
  const anahtar = await yazici.locator('.baglanti').textContent()
  expect(anahtar.length).toBeGreaterThanOrEqual(40)
  await expect(yazici).toContainText(y.hicGorulmedi)
  // köprü gelmiş gibi: son görülme yazar
  expect((await panel.request.get('/api/servo/kopru/isler', { headers: { 'X-Yazici': anahtar, 'X-Kopru': 'deneme' } })).status()).toBe(200)
  await expect(yazici).toContainText(y.sonGorulme, { timeout: 20_000 })
  await yazici.getByLabel(y.yalnizFis).check()
  await expect(yazici.getByLabel(y.yalnizFis)).toBeChecked()
  await darUygun(panel, 'yazıcı ayarları')
  await panel.reload()
  await bolum(y.ayarlar).click()
  await expect(yazici).toContainText(y.sonGorulme)
  await expect(panel.locator('.baglanti')).toHaveCount(0) // anahtar bir daha gösterilmez
  await resim(panel, 'ayarlar') // anahtar ekrandayken alınmaz: görüntü depoya giriyor

  // kabul → fiş işi; 2 dakikadan eski basılmamış iş uyarı olur
  await bolum(m.panel.salon).click()
  const kart = panel.locator('.siparisler > .kart').filter({ hasText: 'Şükrü' })
  await expect(kart.getByRole('button', { name: m.panel.yenidenBas })).toHaveCount(0)
  await kart.getByRole('button', { name: m.panel.hazirlaniyorYap }).click()
  await expect(kart.getByRole('button', { name: m.panel.teslimEt })).toBeVisible()
  await expect(kart.getByRole('button', { name: m.panel.hazirYap, exact: true })).toHaveCount(0)
  const isler = () => pb.collection('fis_isleri').getFullList({ filter: `isletme = "${isletme.id}"` })
  const [is] = await isler()
  await pb.collection('fis_isleri').update(is.id, { olusturma: new Date(Date.now() - 3 * 60000).toISOString() })
  await panel.reload()
  const uyari = panel.getByRole('region', { name: m.panel.fisGecikti })
  await expect(uyari).toContainText(`${m.masa} 4`)
  await darUygun(panel, 'fiş uyarısı')
  await resim(panel, 'panel-uyari')

  // yeniden bas: eski işin yerine yenisi geçer, uyarı kalkar
  await kart.getByRole('button', { name: m.panel.yenidenBas }).click()
  await expect(uyari).toHaveCount(0)
  const sonra = await isler()
  expect(sonra).toHaveLength(1)
  expect(sonra[0].id).not.toBe(is.id)

  // 30 dakikayı geçen fiş "süresi doldu" bölümüne düşer; oradan yeniden basılır
  await pb.collection('fis_isleri').update(sonra[0].id, { olusturma: new Date(Date.now() - 31 * 60000).toISOString() })
  await panel.reload()
  const dolan = panel.getByRole('region', { name: m.panel.fisDoldu })
  await expect(dolan).toContainText(`${m.masa} 4`)
  await expect(uyari).toHaveCount(0)
  await darUygun(panel, 'süresi dolan fiş')
  await resim(panel, 'panel-suresi-doldu')
  await dolan.getByRole('button', { name: m.panel.yenidenBas }).click()
  await expect(dolan).toHaveCount(0)
  expect((await isler()).map((f) => [f.id, f.durum])).toEqual([[sonra[0].id, 'bekliyor']])

  // yazıcı basımdan sonra sustu: ayrı uyarı; düğmeye basılmadan yeniden basılmaz
  await pb.collection('fis_isleri').update(sonra[0].id, { durum: 'dogrulanamadi' })
  await panel.reload()
  const belirsiz = panel.getByRole('region', { name: m.panel.fisDogrulanamadi })
  await expect(belirsiz.locator('.kart.talepli')).toContainText(`${m.masa} 4`)
  await darUygun(panel, 'doğrulanamayan fiş')
  await resim(panel, 'panel-dogrulanamadi')
  await belirsiz.getByRole('button', { name: m.panel.yenidenBas }).click()
  await expect(belirsiz).toHaveCount(0)
  expect((await isler()).map((f) => [f.id, f.durum])).toEqual([[sonra[0].id, 'bekliyor']])

  await kart.getByRole('button', { name: m.panel.teslimEt }).click()
  await expect(panel.locator('.siparisler > .kart').filter({ hasText: 'Şükrü' })).toBeHidden()
})
