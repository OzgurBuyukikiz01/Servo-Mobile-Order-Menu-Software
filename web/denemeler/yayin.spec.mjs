// Yayın öncesi ekranlar: çok satan rozeti, güvenli cümle (sorunun dilinde), bayraklar, "Sorun bildir".
import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import PocketBase from 'pocketbase'
import { darUygun } from './dar.mjs'

const oku = (dil) => JSON.parse(readFileSync(`web/src/locales/${dil}.json`, 'utf8'))
const metinler = (project) => oku(project.name === 'iphone' ? 'tr' : 'en')
const goruntu = (ad, project) => ({ path: `docs/denemeler/yayin-${project.name}-${ad}.png`, scale: 'css' })

let pb, isletme, masa
const bosalt = async () => {
  for (const o of await pb.collection('masa_oturumlari').getFullList({ filter: `masa = "${masa.id}" && durum = "acik"` })) {
    await pb.collection('masa_oturumlari').update(o.id, { durum: 'kapali' })
  }
}
test.beforeAll(async () => {
  process.loadEnvFile('.env')
  pb = new PocketBase(process.env.PB_URL)
  await pb.collection('_superusers').authWithPassword(process.env.PB_SUPERUSER_EMAIL, process.env.PB_SUPERUSER_PASSWORD)
  isletme = await pb.collection('isletmeler').getFirstListItem('kisa_ad = "ornek-kafe"')
  masa = await pb.collection('masalar').getFirstListItem(`isletme = "${isletme.id}" && ad = "3"`)
  await bosalt()
  await pb.collection('isletmeler').update(isletme.id, { asistan_acik: true })
})
test.afterAll(async () => {
  await pb.collection('isletmeler').update(isletme.id, { asistan_acik: false })
  await bosalt()
})

test('rozet, güvenli cümle ve bayraklar', async ({ browser, contextOptions }, { project }) => {
  const m = metinler(project)
  // sahte modelin önereceği ürün eşiği (20 adet) gerçek bir siparişle geçer
  const urun = (await pb.collection('urunler').getFullList({ filter: `isletme = "${isletme.id}" && aktif = true && tukendi = false`, sort: 'id' }))[0]
  const servo = (yol, body, misafir = '') => pb.send(`/api/servo/${yol}`, { method: 'POST', body, headers: { 'X-QR': masa.qr_anahtari, 'X-Cihaz': 'c'.repeat(48), 'X-Misafir': misafir } })
  const { anahtar } = await servo('katil', { takma_ad: 'Ege' })
  await servo('siparis', { kalemler: [{ urun: urun.id, adet: 20, not: '', secenekler: [] }] }, anahtar)

  const page = await (await browser.newContext(contextOptions)).newPage()
  await page.goto(`/m/ornek-kafe/${masa.qr_anahtari}`)
  await page.locator('.karsilama').click()
  await page.locator('.dil-kutusu button').click()
  await expect(page.locator('.dil-kutusu img')).toHaveCount(2)
  await expect.poll(() => page.locator('.dil-kutusu img').evaluateAll((r) => r.every((i) => i.complete && i.naturalWidth > 0))).toBe(true)
  await page.screenshot(goruntu('bayraklar', project))
  await page.keyboard.press('Escape')

  await page.locator('.alt-cubuk').getByLabel(m.siparis.takmaAd).fill('Deniz')
  await page.locator('.alt-cubuk').getByRole('button', { name: m.siparis.katil }).click()
  await page.locator('.servo-dugme').click()
  const panel = page.getByRole('dialog', { name: m.asistan.baslik })
  const sor = async (soru) => {
    await panel.getByLabel(m.asistan.soru).fill(soru)
    await panel.getByRole('button', { name: m.asistan.sor, exact: true }).click()
  }
  await panel.getByRole('button', { name: m.asistan.hazir1, exact: true }).click()
  await expect(panel.locator('.kartlar li')).toContainText(m.asistan.cokSatan)
  await darUygun(page, 'rozet')
  await page.screenshot(goruntu('rozet', project))

  // sayfa dili ne olursa olsun hazır cümle sorunun dilinde
  for (const [soru, dil] of [['bunun fiyat bilgisi nedir', 'tr'], ['what is the price of this', 'en']]) {
    await sor(soru)
    await expect(panel.getByRole('status')).toContainText(oku(dil).asistan.guvenli)
    await expect(panel.getByRole('status')).not.toContainText(/elli|fifty/)
    await expect(panel.locator('.kartlar li')).toHaveCount(1)
    await page.screenshot(goruntu(`guvenli-${dil}`, project))
  }
  await page.context().close()
})

test('Sorun bildir: bağlantı yalnız sürüm ve tarayıcı taşır', async ({ browser, contextOptions, baseURL }, { project }) => {
  const m = metinler(project)
  const page = await (await browser.newContext(contextOptions)).newPage()
  await page.goto('/panel')
  await page.getByLabel(m.panel.eposta).fill('sahip@ornek-kafe.test')
  await page.getByLabel(m.panel.parola, { exact: true }).fill(process.env.SEED_PASSWORD)
  await page.getByRole('button', { name: m.panel.giris }).click()
  await page.getByRole('navigation', { name: m.panel.bolumler }).getByRole('button', { name: m.yonetim.ayarlar, exact: true }).click()
  const bolum = page.getByRole('region', { name: m.yonetim.sorun })
  const link = bolum.getByRole('link', { name: m.yonetim.sorunAc })
  const adres = new URL(await link.getAttribute('href'))
  console.log('Sorun bildir:', adres.href)
  expect([...adres.searchParams.keys()]).toEqual(['template', 'surum', 'tarayici'])
  expect(adres.searchParams.get('tarayici')).toBe(await page.evaluate(() => navigator.userAgent))
  const hepsi = decodeURIComponent(adres.href).toLowerCase()
  for (const gizli of [isletme.ad, isletme.kisa_ad, isletme.id, masa.id, masa.qr_anahtari, 'sahip@', new URL(baseURL).host, 'Deniz', 'Ege']) {
    expect(hepsi, gizli).not.toContain(gizli.toLowerCase())
  }
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer')
  await darUygun(page, 'sorun bildir')
  await bolum.scrollIntoViewIfNeeded()
  await page.screenshot(goruntu('sorun-bildir', project))
  await page.context().close()
})
