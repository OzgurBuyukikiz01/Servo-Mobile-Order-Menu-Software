import { expect, test } from '@playwright/test'
import PocketBase from 'pocketbase'

let adres, otekiAdres, pb, isletmeId
test.beforeAll(async () => {
  process.loadEnvFile('.env')
  pb = new PocketBase(process.env.PB_URL)
  await pb.collection('_superusers').authWithPassword(process.env.PB_SUPERUSER_EMAIL, process.env.PB_SUPERUSER_PASSWORD)
  const masa = await pb.collection('masalar').getFirstListItem('isletme.kisa_ad = "ornek-kafe" && ad = "1"')
  adres = `/m/ornek-kafe/${masa.qr_anahtari}`
  isletmeId = masa.isletme
  const oteki = await pb.collection('masalar').getFirstListItem('isletme.kisa_ad = "deneme-lokantasi" && ad = "1"')
  otekiAdres = `/m/deneme-lokantasi/${oteki.qr_anahtari}`
})
// son gösterimi geçmişe taşır
const eskit = (page, dakika) =>
  page.evaluate((dk) => {
    const a = 'servo_karsilama:ornek-kafe'
    localStorage.setItem(a, JSON.stringify({ ...JSON.parse(localStorage.getItem(a)), an: Date.now() - dk * 60_000 }))
  }, dakika)

// ekranın belirdiği ve kalktığı an sayfanın içinde ölçülür
test.beforeEach(({ page }) =>
  page.addInitScript(() => {
    window.anlar = {}
    new MutationObserver(() => {
      const var_ = !!document.querySelector('.karsilama')
      if (var_) window.anlar.geldi ??= performance.now()
      else if (window.anlar.geldi) window.anlar.gitti ??= performance.now()
    }).observe(document, { subtree: true, childList: true })
  }),
)
const karsilama = (page) => page.locator('.karsilama')

test('işletme renginde, telefonun dilinde, el sallayan Servo ile; el sallayıp zıplayarak kalkar', async ({ page }, { project }) => {
  await page.goto(adres)
  await expect(karsilama(page)).toContainText(project.name === 'iphone' ? 'Hoş geldiniz' : 'Welcome')
  await expect(karsilama(page)).toContainText('Örnek Kafe')
  await expect(karsilama(page)).toHaveCSS('background-color', 'rgb(138, 59, 42)')
  const genislikler = () => page.locator('.el-sallayan img').evaluateAll((l) => l.map((i) => i.complete && i.naturalWidth))
  await expect.poll(genislikler).toEqual([373, 373])
  await page.screenshot({ scale: 'css', path: `docs/denemeler/asama1-${project.name}-karsilama.png` })
  // menü arkada yüklenir
  await expect(page.locator('.sekmeler button').first()).toBeAttached()
  await expect(karsilama(page)).toHaveCount(0)
  const sure = await page.evaluate(() => window.anlar.gitti - window.anlar.geldi)
  // el sallama 1,65 sn + çömelme ve zıplama 0,78 sn
  expect(sure).toBeGreaterThan(2400)
  expect(sure).toBeLessThan(3400)
})

test('işletme başına 3 saatte bir', async ({ page }) => {
  await page.goto(adres)
  await karsilama(page).click()
  for (const [dakika, cikar] of [[0, false], [120, false], [181, true]]) {
    await eskit(page, dakika)
    await page.reload()
    await expect(page.locator('.sekmeler button').first()).toBeAttached()
    await expect(karsilama(page)).toHaveCount(cikar ? 1 : 0)
  }
  // bir işletmenin kaydı ötekinin karşılamasını engellemez
  await page.goto(otekiAdres)
  await expect(karsilama(page)).toContainText('Deneme Lokantası')
})

test('yeni sekmede de 3 saat geçerli', async ({ context, page }) => {
  await page.goto(adres)
  await karsilama(page).click()
  const yeni = await context.newPage()
  await yeni.goto(adres)
  await expect(yeni.locator('.sekmeler button').first()).toBeAttached()
  await expect(yeni.locator('.karsilama')).toHaveCount(0)
})

test('menü gecikirse karşılama onu bekler', async ({ page }) => {
  await page.route('**/api/collections/urunler/**', async (r) => {
    await new Promise((bitti) => setTimeout(bitti, 3000))
    await r.continue()
  })
  await page.goto(adres)
  await expect(karsilama(page)).toBeVisible()
  await page.waitForTimeout(2300)
  await expect(karsilama(page)).toBeVisible()
  await expect(karsilama(page)).toHaveCount(0)
  await expect(page.locator('.sekmeler button').first()).toBeVisible()
})

test('uygulama yüklenmeden önce sayfa beyaz değil: ilk seferde zemin, sonra işletme rengi', async ({ page }) => {
  const zemin = () => page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor)
  await page.route(/main\.tsx/, (r) => r.abort())
  await page.goto(adres)
  expect(await zemin()).toBe('rgb(238, 243, 245)')
  await page.evaluate(() => localStorage.setItem('servo_karsilama:ornek-kafe', JSON.stringify({ an: 0, renk: '#8a3b2a' })))
  await page.reload()
  expect(await zemin()).toBe('rgb(138, 59, 42)')
})

test('"Yükleniyor" yazısı hızlı bağlantıda görünmez', async ({ page }) => {
  await page.route('**/api/collections/isletmeler/**', async (r) => {
    await new Promise((bitti) => setTimeout(bitti, 600))
    await r.continue()
  })
  await page.goto(adres)
  await expect(page.locator('.yukleniyor')).toHaveCSS('opacity', '0')
})

test('küçük logo büyütülmez', async ({ page }, { project }) => {
  await page.setContent('<div style="width:40px;height:40px;background:#a4552f"></div>')
  const gorsel = await page.locator('div').screenshot({ scale: 'css' })
  await pb.collection('isletmeler').update(isletmeId, { logo: new File([gorsel], 'logo.png', { type: 'image/png' }) })
  try {
    await page.goto(adres)
    const logo = page.locator('.karsilama .logo')
    await expect.poll(() => logo.evaluate((i) => i.complete && i.naturalWidth)).toBe(40)
    expect(await logo.evaluate((i) => [i.clientWidth - 16, i.clientHeight - 16])).toEqual([40, 40])
    await page.screenshot({ scale: 'css', path: `docs/denemeler/asama1-${project.name}-karsilama-logo.png` })
  } finally {
    await pb.collection('isletmeler').update(isletmeId, { logo: null })
  }
})

test('dokununca hemen geçilir', async ({ page }) => {
  await page.goto(adres)
  await karsilama(page).click()
  await expect(karsilama(page)).toHaveCount(0)
  expect(await page.evaluate(() => window.anlar.gitti - window.anlar.geldi)).toBeLessThan(1400)
})

test('hareketi azalt açıkken sallanma ve zıplama yok', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.addInitScript(() => {
    new MutationObserver(() => {
      if (document.querySelector('.ucuyor, .karsilama.soluyor')) window.ucti = true
      window.oynadi ??= document.querySelector('.el-sallayan')?.getAnimations({ subtree: true }).length || undefined
    }).observe(document, { subtree: true, childList: true, attributes: true })
  })
  await page.goto(adres)
  await expect(karsilama(page)).toHaveCSS('transition-duration', '0s')
  expect(await page.locator('.el-sallayan').evaluate((i) => i.getAnimations({ subtree: true }).length)).toBe(0)
  // tek parça görsel
  await expect(page.locator('.el-sallayan img')).toHaveAttribute('src', /el-sallama(-[\w-]{8})?\.webp/)
  await expect(page.locator('.el-sallayan img')).toHaveCount(1)
  await expect(karsilama(page)).toHaveCount(0)
  expect(await page.evaluate(() => window.anlar.gitti - window.anlar.geldi)).toBeGreaterThanOrEqual(1500)
  expect(await page.evaluate(() => [window.ucti, window.oynadi])).toEqual([undefined, undefined])
  await expect(page.locator('.kap')).toBeVisible()
})

// zıplamayı kare kare incelemek için: uçuş başladığı ve karşılama kalktığı anda her animasyon durdurulur
const ucusuTut = (page) =>
  page.addInitScript(() => {
    const durdur = () => document.getAnimations().forEach((g) => g.pause())
    let asama = 0
    new MutationObserver(() => {
      if (asama === 0 && document.querySelector('.karsilama.ucuyor')) {
        asama = 1
        durdur()
      } else if (asama === 1 && !document.querySelector('.karsilama')) {
        asama = 2
        durdur()
      }
    }).observe(document, { subtree: true, childList: true, attributes: true })
  })
// her animasyonu başlangıcından ms sonrasına götürür
const anda = (page, secici, ms) =>
  page.evaluate(([secici, ms]) => {
    for (const g of document.getAnimations()) {
      if (g.effect.target.closest(secici)) {
        g.pause()
        g.currentTime = ms
      }
    }
  }, [secici, ms])
const orta = async (yer) => {
  const k = await yer.boundingBox()
  return { x: k.x + k.width / 2, y: k.y + k.height / 2, k }
}

// sallama yaratıldığı anda durur: ölçüm makinenin hızına bağlı kalmasın
const dalgayiTut = (page) =>
  page.addInitScript(() => {
    const asil = Element.prototype.animate
    Element.prototype.animate = function (...a) {
      const g = asil.apply(this, a)
      if (this.matches('.el-sallayan, .el-sallayan .el')) g.pause()
      return g
    }
  })
// el sallamayı 10 ms adımlarla gezer; elin yön değiştirdiği anları ve açılarını döndürür
const dalgaAnlari = async (page) => {
  await page.waitForFunction(() => document.querySelector('.el-sallayan .el')?.getAnimations().length) // sallama başlamış olsun
  return page.evaluate(() => {
    const govde = document.querySelector('.el-sallayan'), el = govde.querySelector('.el')
    const aci = (n) => { const m = new DOMMatrix(getComputedStyle(n).transform); return (Math.atan2(m.b, m.a) * 180) / Math.PI }
    const hepsi = [...govde.getAnimations(), ...el.getAnimations()]
    const iz = []
    for (let ms = 350; ms < 1450; ms += 10) {
      for (const g of hepsi) { g.pause(); g.currentTime = ms }
      iz.push({ ms, el: aci(el), govde: aci(govde) })
    }
    window.iz = iz
    return iz.filter((a, i) => i > 0 && i < iz.length - 1 && Math.abs(a.el) > 2 && (a.el - iz[i - 1].el) * (iz[i + 1].el - a.el) <= 0)
  })
}

test('yalnızca el bilekten sallanır; gövde yerinde kalır', async ({ page }, { project }) => {
  await dalgayiTut(page)
  // menü gelmesin: karşılama ekranda kalsın
  await page.route('**/api/collections/urunler/**', () => {})
  await page.goto(adres)
  await page.locator('.el-sallayan .el').waitFor()
  await page.evaluate(() => Promise.all([...document.querySelectorAll('.el-sallayan img')].map((i) => i.decode())))
  const anlar = await dalgaAnlari(page)
  expect(anlar.map((a) => Math.round(a.el))).toEqual([14, -3, 13, -3, 11])
  const iz = await page.evaluate(() => window.iz)
  for (const a of iz) {
    expect(a.el).toBeGreaterThanOrEqual(-3.01)
    expect(a.el).toBeLessThanOrEqual(14.01)
    expect(Math.abs(a.govde)).toBeLessThanOrEqual(1.21)
  }
  const karo = page.locator('.karo')
  const kareler = []
  for (const a of anlar.slice(0, 4)) {
    await page.evaluate((ms) => document.querySelector('.el-sallayan').getAnimations({ subtree: true }).forEach((g) => (g.currentTime = ms)), a.ms)
    kareler.push({ ad: `el ${Math.round(a.el)}°`, png: (await karo.screenshot({ scale: 'css' })).toString('base64') })
  }
  await page.setViewportSize({ width: 840, height: 180 })
  await page.setContent(`<meta charset="utf-8"><body style="margin:0;padding:8px;display:flex;gap:8px;background:#14303b;color:#fff;font:600 14px system-ui;width:max-content">${kareler.map((k) => `<figure style="margin:0"><img style="width:200px;display:block" src="data:image/png;base64,${k.png}"><figcaption style="padding-top:4px">${k.ad}</figcaption></figure>`).join('')}</body>`)
  await page.screenshot({ scale: 'css', path: `docs/denemeler/asama1-${project.name}-el-sallama.png`, fullPage: true })
})

test('el sallar, çömelir, yay çizerek köşeye zıplar ve konunca yerine oturur', async ({ page }, { project }) => {
  await ucusuTut(page)
  await dalgayiTut(page)
  await page.goto(adres)
  const kareler = []
  const cek = async () => kareler.push((await page.screenshot({ scale: 'css' })).toString('base64'))
  const resim = page.locator('.el-sallayan')

  // 1. el sallama: elin en açık olduğu an
  await page.locator('.el-sallayan .el').waitFor()
  await page.evaluate(() => Promise.all([...document.querySelectorAll('.el-sallayan img')].map((i) => i.decode())))
  await anda(page, '.karsilama', (await dalgaAnlari(page))[0].ms)
  await cek()
  await page.evaluate(() => document.getAnimations().forEach((g) => g.play()))

  await page.locator('.karsilama.ucuyor').waitFor()
  await expect(page.locator('.kap')).toBeHidden()
  for (const img of await resim.locator('img').all()) await expect(img).toHaveCSS('mask-image', /linear-gradient/)
  // 2. çömelme (140), 3. yayın başı, 4. tepe, 5. iniş (zıplama 140–780)
  const yerler = []
  for (const t of [0, 0.2, 0.5, 0.8]) {
    await anda(page, '.karsilama', 140 + 640 * t)
    yerler.push(await orta(page.locator('.ucan')))
    await cek()
  }
  await anda(page, '.karsilama', 780)
  const son = await orta(page.locator('.ucan'))
  // düz çizgi değil yay: ara noktalar başlangıç–bitiş doğrusunun üstünde
  const bas = yerler[0]
  for (const [n, t] of [[1, 0.2], [2, 0.5], [3, 0.8]]) {
    const e = t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) ** 2
    const dogruda = bas.y + (son.y - bas.y) * e
    expect(dogruda - yerler[n].y, `yay yüksekliği, t=${t}`).toBeGreaterThan(t === 0.5 ? 60 : 30)
  }
  // konma anında uçan görselin kutusu katmanlı Servo'nun tuvaliyle üst üste
  const kap = (await page.locator('.kap').boundingBox())
  for (const f of ['x', 'y', 'width', 'height']) expect(Math.abs(son.k[f] - kap[f]), f).toBeLessThan(1)

  // 6. konma: karşılama kalkar, katmanlı Servo sevinçle esner
  await page.evaluate(() => document.getAnimations().forEach((g) => g.play()))
  await expect(karsilama(page)).toHaveCount(0)
  await anda(page, '.servo', 210)
  await expect(page.locator('.kap')).toBeVisible()
  await expect(page.locator('[data-y="sevinc"]')).toHaveClass(/on/)
  await expect(page.locator('.salla')).toHaveClass(/kon/)
  await expect(page.locator('.isaret')).toHaveAttribute('data-ifade', 'sevinc')
  await page.waitForTimeout(350) // ifade solarak gelir
  await cek()

  await page.setViewportSize({ width: 1240, height: 560 })
  const adlar = ['el sallama', 'çömelme', 'yayın başı', 'tepe', 'iniş', 'konma']
  await page.setContent(`<meta charset="utf-8"><body style="margin:0;padding:8px;display:flex;gap:8px;background:#14303b;color:#fff;font:600 14px system-ui;width:max-content">${kareler.map((k, i) => `<figure style="margin:0"><img style="width:196px;display:block" src="data:image/png;base64,${k}"><figcaption style="padding-top:4px">${adlar[i]}</figcaption></figure>`).join('')}</body>`)
  await page.screenshot({ scale: 'css', path: `docs/denemeler/asama1-${project.name}-gecis.png`, fullPage: true })
})

test('zıplarken dokununca doğrudan son hâle geçer', async ({ page }) => {
  await ucusuTut(page)
  await page.goto(adres)
  await page.locator('.karsilama.ucuyor').click()
  await expect(karsilama(page)).toHaveCount(0)
  await expect(page.locator('.kap')).toBeVisible()
})

test('geçersiz adreste karşılama çıkmaz', async ({ page }) => {
  await page.goto('/m/ornek-kafe/yanlis-anahtar')
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(karsilama(page)).toHaveCount(0)
})
