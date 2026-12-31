import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import PocketBase from 'pocketbase'

// Masa anahtarı rastgele üretildiği için .env'deki superuser ile okunur.
let adres, pb, kapanacak, kapanacakAdres
test.beforeAll(async () => {
  process.loadEnvFile('.env')
  pb = new PocketBase(process.env.PB_URL)
  await pb.collection('_superusers').authWithPassword(process.env.PB_SUPERUSER_EMAIL, process.env.PB_SUPERUSER_PASSWORD)
  const masa = await pb.collection('masalar').getFirstListItem('isletme.kisa_ad = "ornek-kafe" && ad = "1"')
  adres = `/m/ornek-kafe/${masa.qr_anahtari}`
  const oteki = await pb.collection('masalar').getFirstListItem('isletme.kisa_ad = "deneme-lokantasi" && ad = "1"')
  kapanacak = oteki.isletme
  kapanacakAdres = `/m/deneme-lokantasi/${oteki.qr_anahtari}`
})

// karşılama ekranı karsilama.spec.mjs'de denenir; buradaki görüntüleri örtmesin
test.beforeEach(({ page }) =>
  page.addInitScript(() => {
    try { localStorage.setItem('servo_karsilama:ornek-kafe', JSON.stringify({ an: Date.now() })) } catch { /* about:blank */ }
  }),
)

test('QR adresi örnek işletmenin adını gösterir', async ({ page }, { project }) => {
  await page.goto(adres)
  await expect(page.getByRole('heading', { name: 'Örnek Kafe' })).toBeVisible()
  await servoHazir(page)
  await page.screenshot({ scale: 'css', path: `docs/denemeler/asama1-${project.name}.png` })
})

test('geçersiz anahtar telefonun dilinde hata gösterir', async ({ page }, { project }) => {
  await page.goto('/m/ornek-kafe/yanlis-anahtar')
  const beklenen = project.name === 'iphone' ? 'Bu adres geçerli değil' : 'This address is not valid'
  await expect(page.getByRole('alert')).toContainText(beklenen)
  await page.screenshot({ scale: 'css', path: `docs/denemeler/asama1-${project.name}-gecersiz.png` })
})

test('kapalı işletmenin QR adresi "hizmet vermiyor" sayfası gösterir', async ({ page }, { project }) => {
  await pb.collection('isletmeler').update(kapanacak, { aktif: false })
  try {
    await page.goto(kapanacakAdres)
    const beklenen = project.name === 'iphone' ? 'Bu işletme şu an hizmet vermiyor.' : 'This business is not currently serving.'
    await expect(page.getByRole('alert')).toHaveText(beklenen)
    await page.screenshot({ scale: 'css', path: `docs/denemeler/asama1-${project.name}-kapali.png` })
  } finally {
    await pb.collection('isletmeler').update(kapanacak, { aktif: true })
  }
})

// örnek veride görsel yok: deneme süresince üretilmiş bir görsel yüklenir
async function gorselUret(page) {
  await page.setContent('<div style="width:240px;height:240px;background:radial-gradient(circle,#f3d9a4 30%,#a4552f 31% 55%,#6d8b57 56%)"></div>')
  return page.locator('div').screenshot()
}
const servoHazir = (page) =>
  expect.poll(() => page.locator('.servo img').evaluateAll((r) => r.length === 8 && r.every((i) => i.complete))).toBe(true)
const tasma = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

test('menü: telefonun dili, fiyat, seçenek, alerjen, fotoğraf ve sona inen tükenen ürün', async ({ page }, { project }) => {
  const t = project.name === 'iphone'
    ? { kahve: 'Kahve', tatli: 'Tatlı', alerjen: 'Alerjen: süt', secenek: 'Süt: Bitkisel süt +60 ₺', tukendi: 'Tükendi', uyari: 'personele danışın' }
    : { kahve: 'Coffee', tatli: 'Dessert', alerjen: 'Allergens: milk', secenek: 'Milk: Plant-based milk +60 ₺', tukendi: 'Sold out', uyari: 'ask our staff' }
  const gorsel = await gorselUret(page)
  const tatlilar = await pb.collection('urunler').getFullList({ filter: 'isletme.kisa_ad = "ornek-kafe" && kategori.ad = "Tatlı"' })
  const yukle = (dosya) => Promise.all(tatlilar.map((u) => pb.collection('urunler').update(u.id, { fotograf: dosya() })))
  await yukle(() => new File([gorsel], 'tatli.png', { type: 'image/png' }))
  try {
    await page.goto(adres)
    await expect(page.getByRole('heading', { level: 2, name: t.kahve })).toBeVisible()
    const latte = page.getByRole('listitem').filter({ hasText: 'Latte' })
    await expect(latte).toContainText('150 ₺')
    await expect(latte).toContainText(t.secenek)
    await expect(latte).toContainText(t.alerjen)
    await expect(page.getByText(t.uyari)).toBeVisible()
    await servoHazir(page)
    await page.screenshot({ scale: 'css', path: `docs/denemeler/asama1-${project.name}-menu.png` })

    await page.getByRole('button', { name: t.tatli }).click()
    // ön koşul: tiramisu sırada ortada; sona inmesi yalnızca tükendiği için
    const sira = Object.fromEntries(tatlilar.map((u) => [u.ad, u.sira]))
    expect(sira['Matcha tiramisu']).toBeLessThan(sira['Brownie'])
    await expect(page.getByRole('listitem')).toContainText(['San Sebastian', 'Brownie', 'Matcha tiramisu'])
    const tiramisu = page.getByRole('listitem').last()
    await expect(tiramisu).toContainText(t.tukendi)
    await expect(tiramisu).toHaveClass(/tukendi/)
    await expect(tiramisu.locator('img')).toHaveCSS('opacity', '0.4')
    await expect.poll(() => page.locator('.urun img').evaluateAll((r) => r.every((i) => i.complete && i.naturalWidth === 240))).toBe(true)
    expect(await page.evaluate(() => document.fonts.check('16px Onest', 'ğ'))).toBe(true)
    expect(await tasma(page)).toBe(0)
    await servoHazir(page)
    await page.screenshot({ scale: 'css', path: `docs/denemeler/asama1-${project.name}-tukendi.png` })
  } finally {
    await yukle(() => null)
  }
})

test('dil kutusu: yazısız bayraklar; seçince dil değişir, kutu kapanır, yenilemede korunur', async ({ page }, { project }) => {
  const [simdi, diger, baslik] = project.name === 'iphone' ? ['Türkçe', 'English', 'Coffee'] : ['English', 'Türkçe', 'Kahve']
  await page.goto(adres)
  const kutu = page.getByRole('button', { name: simdi, exact: true })
  const secenek = page.getByRole('button', { name: diger, exact: true })
  await expect(kutu).toHaveAttribute('aria-expanded', 'false')
  await expect(secenek).toHaveCount(0)
  const olcu = await kutu.boundingBox()
  expect(Math.min(olcu.width, olcu.height)).toBeGreaterThanOrEqual(44)
  // tabelanın altında: masa numarasını örtmez
  const tabela = await page.locator('.tabela').boundingBox()
  expect(olcu.y).toBeGreaterThanOrEqual(tabela.y + tabela.height)

  // kutunun dışına dokunmak ve Escape kapatır
  await kutu.click()
  await page.locator('.tabela h1').click()
  await expect(secenek).toHaveCount(0)
  await kutu.click()
  await page.keyboard.press('Escape')
  await expect(secenek).toHaveCount(0)

  await kutu.click()
  await expect(secenek).toBeVisible()
  expect((await page.locator('.dil-kutusu').textContent()).trim()).toBe('')
  await expect.poll(() => page.locator('.dil-kutusu img').evaluateAll((r) => r.every((i) => i.complete && i.naturalWidth > 0))).toBe(true)
  expect(await tasma(page)).toBe(0)
  await servoHazir(page)
  await page.screenshot({ scale: 'css', path: `docs/denemeler/asama1-${project.name}-bayrak.png` })

  await secenek.click()
  await expect(page.locator('.dil-listesi')).toHaveCount(0)
  await expect(page.getByRole('heading', { level: 2, name: baslik })).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('lang', project.name === 'iphone' ? 'en' : 'tr')
  await page.reload()
  await expect(page.getByRole('heading', { level: 2, name: baslik })).toBeVisible()
  await expect(page.getByRole('button', { name: diger, exact: true })).toHaveAttribute('aria-expanded', 'false')
  await servoHazir(page)
  await page.screenshot({ scale: 'css', path: `docs/denemeler/asama1-${project.name}-dil.png` })
})

test('logo ve uzun masa adı tabelaya sığar', async ({ page }, { project }) => {
  const gorsel = await gorselUret(page)
  const masa = await pb.collection('masalar').getFirstListItem('isletme.kisa_ad = "ornek-kafe" && ad = "1"')
  await pb.collection('isletmeler').update(masa.isletme, { logo: new File([gorsel], 'logo.png', { type: 'image/png' }) })
  try {
    for (const ad of ['Bahçe 2', 'Teras Arka Köşe 12']) {
      await pb.collection('masalar').update(masa.id, { ad })
      await page.goto(adres)
      await expect(page.locator('.masa b')).toHaveText(ad)
      await expect.poll(() => page.locator('.logo').evaluate((i) => i.complete && i.naturalWidth > 0)).toBe(true)
      expect(await tasma(page)).toBe(0)
      // kısa ad tek satırda kalır
      if (ad === 'Bahçe 2') {
        expect(await page.locator('.masa b').evaluate((b) => Math.round(b.offsetHeight / parseFloat(getComputedStyle(b).lineHeight)))).toBe(1)
      }
      await servoHazir(page)
      await page.screenshot({ scale: 'css', path: `docs/denemeler/asama1-${project.name}-masa-${ad === 'Bahçe 2' ? 'bahce' : 'uzun'}.png` })
    }
  } finally {
    await pb.collection('masalar').update(masa.id, { ad: '1' })
    await pb.collection('isletmeler').update(masa.isletme, { logo: null })
  }
})

test('ikinci işletme aynı sayfayla kendi adını, rengini ve menüsünü gösterir', async ({ page }, { project }) => {
  await page.goto(kapanacakAdres)
  await page.locator('.karsilama').click()
  await expect(page.getByRole('heading', { level: 1, name: 'Deneme Lokantası' })).toBeVisible()
  await expect(page.locator('.tabela')).toHaveCSS('background-color', 'rgb(63, 107, 74)')
  await expect(page.getByRole('listitem')).toContainText([project.name === 'iphone' ? 'Mercimek çorbası' : 'Lentil soup'])
  await expect(page.getByRole('listitem')).toHaveCount(1)
})

test('yazdırılabilir QR sayfası her masayı adıyla gösterir', async ({ page }, { project }) => {
  execFileSync(process.execPath, ['--env-file=.env', 'pb/qr.mjs', 'ornek-kafe', 'http://192.168.1.20:5273'])
  await page.setContent(readFileSync(`${process.env.SERVO_CIKTI}/qr-ornek-kafe.html`, 'utf8'))
  await expect(page.locator('section svg')).toHaveCount(6)
  await expect(page.getByRole('heading', { name: 'Masa / Table 6' })).toBeVisible()
  // kodlar gerçek masa anahtarı taşır; depoya giren görüntüde kapatılır
  await page.screenshot({ scale: 'css', path: `docs/denemeler/asama1-${project.name}-qr.png`, mask: [page.locator('svg')] })
})

test('müşteri sayfası telefonda kalmış personel oturumunu göndermez', async ({ page }) => {
  const garson = new PocketBase(process.env.PB_URL)
  const { token, record } = await garson.collection('users').authWithPassword('garson@ornek-kafe.test', process.env.SEED_PASSWORD)
  await page.addInitScript((v) => localStorage.setItem('pocketbase_auth', v), JSON.stringify({ token, record }))
  const yetkiler = []
  page.on('request', (r) => r.url().includes('/api/') && yetkiler.push(r.headers().authorization))
  await page.goto(adres)
  await expect(page.getByRole('heading', { name: 'Örnek Kafe' })).toBeVisible()
  expect(yetkiler.length).toBeGreaterThan(0)
  expect(yetkiler.filter(Boolean)).toEqual([])
})
