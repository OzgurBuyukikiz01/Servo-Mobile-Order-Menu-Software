// Asistan paneli (SPEC 8): soru sorup kart görme, asistan kapalı, model yanıt vermiyor. Model sahte (sunucu.mjs).
import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import PocketBase from 'pocketbase'
import { darUygun } from './dar.mjs'

let pb, isletme, masa
test.beforeAll(async () => {
  process.loadEnvFile('.env')
  pb = new PocketBase(process.env.PB_URL)
  await pb.collection('_superusers').authWithPassword(process.env.PB_SUPERUSER_EMAIL, process.env.PB_SUPERUSER_PASSWORD)
  isletme = await pb.collection('isletmeler').getFirstListItem('kisa_ad = "ornek-kafe"')
  masa = await pb.collection('masalar').getFirstListItem(`isletme = "${isletme.id}" && ad = "2"`)
})
const bosalt = async () => {
  for (const o of await pb.collection('masa_oturumlari').getFullList({ filter: `masa = "${masa.id}" && durum = "acik"` })) {
    await pb.collection('masa_oturumlari').update(o.id, { durum: 'kapali' })
  }
}
test.beforeEach(async () => { await bosalt(); await pb.collection('isletmeler').update(isletme.id, { asistan_acik: true }) })
test.afterEach(async ({ browser }) => {
  for (const c of browser.contexts()) await c.close()
  for (const k of await pb.collection('asistan_kayitlari').getFullList({ filter: `isletme = "${isletme.id}"` })) await pb.collection('asistan_kayitlari').delete(k.id)
  await pb.collection('isletmeler').update(isletme.id, { asistan_acik: false })
  await bosalt()
})

const metinler = (project) => JSON.parse(readFileSync(`web/src/locales/${project.name === 'iphone' ? 'tr' : 'en'}.json`, 'utf8'))

async function ac(browser, contextOptions, m) {
  const page = await (await browser.newContext(contextOptions)).newPage()
  await page.goto(`/m/ornek-kafe/${masa.qr_anahtari}`)
  await page.locator('.karsilama').click()
  await page.locator('.alt-cubuk').getByLabel(m.siparis.takmaAd).fill('Deniz')
  await page.locator('.alt-cubuk').getByRole('button', { name: m.siparis.katil }).click()
  await expect(page.locator('.alt-cubuk').getByRole('button', { name: `${m.siparis.sepet} (0)` })).toBeVisible()
  return page
}

test('asistan: Servo açar, soru sorulur, ürün kartı sepete eklenir', async ({ browser, contextOptions }, { project }) => {
  const m = metinler(project)
  const page = await ac(browser, contextOptions, m)
  await page.locator('.servo-dugme').click()
  const panel = page.getByRole('dialog', { name: m.asistan.baslik })
  await expect(panel).toContainText(m.asistan.uyari)
  await expect(panel.locator('.hazir button')).toHaveCount(3)
  await panel.getByRole('button', { name: m.asistan.hazir1, exact: true }).click()
  await expect(panel.getByRole('status')).toContainText(project.name === 'iphone' ? 'Bunu deneyebilirsiniz.' : 'You can try this one.')
  const kart = panel.locator('.kartlar li')
  await expect(kart).toHaveCount(1)
  await expect(kart).toContainText('₺')
  await expect(panel.getByLabel(m.asistan.soru)).toBeInViewport()
  await darUygun(page, 'asistan')
  await page.screenshot({ path: `docs/denemeler/asistan-${project.name}.png`, scale: 'css' })
  await kart.getByRole('button', { name: m.siparis.sepeteEkle }).click()
  await page.locator('.pencere').getByRole('button', { name: m.siparis.sepeteEkle }).click()
  await expect(page.locator('.alt-cubuk').getByRole('button', { name: `${m.siparis.sepet} (1)` })).toBeVisible()

  // sahip Ayarlar'da bugünkü soru sayısını görür
  const panelim = await (await browser.newContext(contextOptions)).newPage()
  await panelim.goto('/panel')
  await panelim.getByLabel(m.panel.eposta).fill('sahip@ornek-kafe.test')
  await panelim.getByLabel(m.panel.parola, { exact: true }).fill(process.env.SEED_PASSWORD)
  await panelim.getByRole('button', { name: m.panel.giris }).click()
  await panelim.getByRole('navigation', { name: m.panel.bolumler }).getByRole('button', { name: m.yonetim.ayarlar, exact: true }).click()
  await expect(panelim.getByRole('region', { name: m.yonetim.asistan })).toContainText(m.yonetim.asistanSayi.replace('{n}', '1').replace('{sinir}', '200'))
  await darUygun(panelim, 'asistan göstergesi')
})

test('asistan kapalı: Servo yalnız kıkırdar, panel açılmaz', async ({ browser, contextOptions }, { project }) => {
  const m = metinler(project)
  await pb.collection('isletmeler').update(isletme.id, { asistan_acik: false })
  const page = await ac(browser, contextOptions, m)
  await page.locator('.servo-dugme').click()
  await expect(page.locator('.servo-dugme img[data-y="kikir"]')).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByText(m.asistan.baslik)).toHaveCount(0)
})

test('asistan: model yanıt vermezse kısa mesaj; menü ve sipariş çalışır', async ({ browser, contextOptions }, { project }) => {
  const m = metinler(project)
  const page = await ac(browser, contextOptions, m)
  await page.locator('.servo-dugme').click()
  const panel = page.getByRole('dialog', { name: m.asistan.baslik })
  await panel.getByLabel(m.asistan.soru).fill('bozuk')
  await panel.getByRole('button', { name: m.asistan.sor, exact: true }).click()
  await expect(panel.getByRole('status')).toContainText(m.asistan.yok)
  await panel.getByRole('button', { name: m.siparis.kapat }).click()
  await page.locator('.urun .ekle').first().click()
  await page.locator('.pencere').getByRole('button', { name: m.siparis.sepeteEkle }).click()
  await expect(page.locator('.alt-cubuk').getByRole('button', { name: `${m.siparis.sepet} (1)` })).toBeVisible()
})
