// README'nin görüntüleri: uydurma örnek kafeyle, iki dilde (npx playwright test tanitim --project=iphone).
// Asistanın cevabı burada sahte modelden gelir (sunucu.mjs). Panelde başarısız giriş ipucu da burada denetlenir.
import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import PocketBase from 'pocketbase'
import { darUygun } from './dar.mjs'

const oku = (dil) => JSON.parse(readFileSync(`web/src/locales/${dil}.json`, 'utf8'))
const goruntu = (ad) => ({ path: `docs/denemeler/tanitim-${ad}.png`, scale: 'css' })
const DILLER = [['tr', 'tr-TR'], ['en', 'en-US']]

let pb, isletme, masalar
const servo = (yol, body, basliklar) => pb.send(`/api/servo/${yol}`, { method: 'POST', body, headers: basliklar })
const bosalt = async () => {
  for (const o of await pb.collection('masa_oturumlari').getFullList({ filter: `isletme = "${isletme.id}" && durum = "acik"` })) {
    await pb.collection('masa_oturumlari').update(o.id, { durum: 'kapali' })
  }
}
test.beforeAll(async ({}, { project }) => {
  test.skip(project.name !== 'iphone', 'görüntüler tek profilde çekilir')
  pb = new PocketBase(process.env.PB_URL)
  await pb.collection('_superusers').authWithPassword(process.env.PB_SUPERUSER_EMAIL, process.env.PB_SUPERUSER_PASSWORD)
  isletme = await pb.collection('isletmeler').getFirstListItem('kisa_ad = "ornek-kafe"')
  masalar = await pb.collection('masalar').getFullList({ filter: `isletme = "${isletme.id}"`, sort: 'ad' })
  await bosalt()
  await pb.collection('isletmeler').update(isletme.id, { asistan_acik: true })
})
test.afterAll(async () => {
  if (!isletme) return
  await pb.collection('isletmeler').update(isletme.id, { asistan_acik: false })
  await bosalt()
})

const ac = async (browser, contextOptions, locale, adres, boyut) => {
  const page = await (await browser.newContext({ ...contextOptions, locale, ...boyut })).newPage()
  await page.goto(adres)
  return page
}
const gir = async (page, m, eposta, parola) => {
  await page.getByLabel(m.panel.eposta).fill(eposta)
  await page.getByLabel(m.panel.parola, { exact: true }).fill(parola)
  await page.getByRole('button', { name: m.panel.giris }).click()
}

test('başarısız giriş: var olan, olmayan ve yönetici hesabında aynı ipucu', async ({ browser, contextOptions }) => {
  for (const [dil, locale] of DILLER) {
    const m = oku(dil)
    const page = await ac(browser, contextOptions, locale, '/panel')
    for (const eposta of ['sahip@ornek-kafe.test', 'yok@ornek-kafe.test', process.env.PB_SUPERUSER_EMAIL]) {
      await gir(page, m, eposta, 'yanlis-parola-1')
      await expect(page.getByRole('alert')).toHaveText(m.panel.girisHatasi)
    }
    await darUygun(page, 'giriş ipucu')
    await page.screenshot({ path: `test-results/giris-${dil}.png`, scale: 'css' })
    await page.context().close()
  }
})

test('README görüntüleri', async ({ browser, contextOptions }) => {
  test.setTimeout(90_000)
  const urunler = await pb.collection('urunler').getFullList({ filter: `isletme = "${isletme.id}"` })
  const urun = (ad) => urunler.find((u) => u.ad === ad).id
  const siparis = async (masa, ad, kalemler) => {
    const qr = { 'X-QR': masa.qr_anahtari }
    const { anahtar } = await servo('katil', { takma_ad: ad }, { ...qr, 'X-Cihaz': ad.toLowerCase().padEnd(48, 'x') })
    await servo('siparis', { kalemler: kalemler.map(([u, adet, not = '']) => ({ urun: urun(u), adet, not, secenekler: [] })) }, { ...qr, 'X-Misafir': anahtar })
  }
  await siparis(masalar[0], 'Deniz', [['Latte', 2], ['Brownie', 1]])
  await siparis(masalar[0], 'Ege', [['Matcha latte', 1]])
  await siparis(masalar[1], 'Ada', [['Filtre kahve', 1], ['San Sebastian cheesecake', 2]])

  for (const [dil, locale] of DILLER) {
    const m = oku(dil)
    const menu = await ac(browser, contextOptions, locale, `/m/ornek-kafe/${masalar[2].qr_anahtari}`)
    await menu.locator('.karsilama').click()
    await expect(menu.locator('.urun').first()).toBeVisible()
    await menu.locator('.alt-cubuk').getByLabel(m.siparis.takmaAd).fill(dil === 'tr' ? 'Can' : 'Mia')
    await menu.locator('.alt-cubuk').getByRole('button', { name: m.siparis.katil }).click()
    await expect(menu.locator('.urun .ekle').first()).toBeVisible()
    await menu.waitForTimeout(3500) // karşılama balonu kapansın
    await menu.screenshot(goruntu(`menu-${dil}`))
    const net = dil === 'en' ? (await menu.screenshot()).toString('base64') : ''

    await menu.locator('.servo-dugme').click()
    const sohbet = menu.getByRole('dialog', { name: m.asistan.baslik })
    await sohbet.getByRole('button', { name: m.asistan.hazir1, exact: true }).click()
    await expect(sohbet.locator('.kartlar li')).toHaveCount(1)
    await menu.screenshot(goruntu(`asistan-${dil}`))
    await menu.context().close()

    const panel = await ac(browser, contextOptions, locale, '/panel')
    await gir(panel, m, 'garson@ornek-kafe.test', process.env.SEED_PASSWORD)
    const kart = panel.locator('.siparisler > .kart').first()
    await expect(kart).toBeVisible()
    await kart.scrollIntoViewIfNeeded()
    await kart.evaluate((e) => e.scrollIntoView({ block: 'start' }))
    await panel.screenshot(goruntu(`panel-${dil}`))
    await panel.goto('/mutfak')
    await expect(panel.locator('.kart').first()).toBeVisible()
    await panel.screenshot(goruntu(`mutfak-${dil}`))
    await panel.context().close()

    if (!net) continue
    // ana görsel: karşılama ekranındaki gibi beyaz karoda Servo ve gerçek menü ekranı
    const ana = await ac(browser, {}, locale, '/panel', { viewport: { width: 1200, height: 560 } })
    const servoResmi = readFileSync('web/src/servo/el-sallama.webp').toString('base64')
    await ana.evaluate(({ net, servoResmi }) => {
      document.body.innerHTML = `<div style="position:fixed;inset:0;background:#8a3b2a;color:#fff;overflow:hidden">
        <div style="position:absolute;left:90px;top:70px;background:#fff;border-radius:40px;padding:28px 34px 0;height:262px;box-sizing:border-box;overflow:hidden">
          <img src="data:image/webp;base64,${servoResmi}" style="display:block;width:373px;mask-image:linear-gradient(#000 78%,transparent 93%)"></div>
        <p style="position:absolute;left:90px;top:352px;margin:0;font:700 112px/1.1 Onest,sans-serif">Servo</p>
        <img src="data:image/png;base64,${net}" style="position:absolute;right:110px;top:56px;width:400px;border-radius:36px;border:10px solid #14303b"></div>`
    }, { net, servoResmi })
    await ana.evaluate(() => document.fonts.ready)
    await expect.poll(() => ana.locator('img').evaluateAll((r) => r.every((i) => i.complete && i.naturalWidth > 0))).toBe(true)
    await ana.screenshot(goruntu('ana'))
    await ana.context().close()
  }
})
