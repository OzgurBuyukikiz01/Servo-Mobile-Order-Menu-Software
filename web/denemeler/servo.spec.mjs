import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import PocketBase from 'pocketbase'

let adres
test.beforeAll(async () => {
  process.loadEnvFile('.env')
  const pb = new PocketBase(process.env.PB_URL)
  await pb.collection('_superusers').authWithPassword(process.env.PB_SUPERUSER_EMAIL, process.env.PB_SUPERUSER_PASSWORD)
  const masa = await pb.collection('masalar').getFirstListItem('isletme.kisa_ad = "ornek-kafe" && ad = "1"')
  adres = `/m/ornek-kafe/${masa.qr_anahtari}`
})

test.beforeEach(({ page }) =>
  page.addInitScript(() => {
    localStorage.setItem('servo_karsilama:ornek-kafe', JSON.stringify({ an: Date.now() }))
    window.kareSayisi = 0
    const asil = window.requestAnimationFrame.bind(window)
    window.requestAnimationFrame = (f) => {
      window.kareSayisi++
      return asil(f)
    }
  }),
)
const kareler = (page) => page.evaluate(() => window.kareSayisi)
const ac = async (page) => {
  await page.goto(adres)
  await expect.poll(() => page.locator('.servo img').evaluateAll((r) => r.length === 8 && r.every((i) => i.complete && i.naturalWidth === 373))).toBe(true)
}

// Servo'nun görünen kısmı: kutu çizgisinin üstündeki tuval, ellerin dolu pikselleri (373×249 içinde 92–284 × 211–242) ve balon
async function kapatilanlar(page) {
  return page.evaluate(() => {
    const k = document.querySelector('.kap').getBoundingClientRect()
    const parca = (x1, y1, x2, y2) => ({ left: k.left + (x1 / 373) * k.width, right: k.left + (x2 / 373) * k.width, top: k.top + (y1 / 249) * k.height, bottom: k.top + (y2 / 249) * k.height })
    const balon = document.querySelector('.balon.ac')
    const isaret = document.querySelector('.isaret').getBoundingClientRect()
    const servo = { isaret, govde: parca(0, 0, 373, 229), eller: parca(92, 211, 284, 242), ...(balon && { balon: balon.getBoundingClientRect() }) }
    const hedefler = [...document.querySelectorAll('.tabela h1, .tabela .masa, .tabela .logo, .sekmeler button, .dil-kutusu button, main h2, .urun, .uyari')]
    const carpisan = []
    for (const [ad, a] of Object.entries(servo))
      for (const el of hedefler) {
        const b = el.getBoundingClientRect()
        if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) carpisan.push(`${ad} → ${el.className || el.tagName} ${el.textContent.slice(0, 20)}`)
      }
    return carpisan
  })
}

test('Servo kutunun köşesinde görünür, hiçbir menü öğesini kapatmaz', async ({ page }, { project }) => {
  await ac(page)
  const dugme = page.getByRole('button', { name: project.name === 'iphone' ? 'Servo, menü yardımcısı' : 'Servo, menu helper' })
  await expect(dugme).toBeInViewport({ ratio: 1 })
  expect((await dugme.boundingBox()).width).toBe(168)
  expect(await kapatilanlar(page)).toEqual([])
  await page.screenshot({ scale: 'css', path: `docs/denemeler/asama1-${project.name}-servo.png` })

  await page.locator('.dil-kutusu button').click()
  expect(await kapatilanlar(page)).toEqual([])
  await page.keyboard.press('Escape')

  await dugme.click()
  await expect(page.locator('[data-y="kikir"]')).toHaveClass(/on/)
  await expect(page.locator('.balon')).toBeEmpty()

  // kaydırınca şeridin altında yapışık kalır
  await page.addStyleTag({ content: '.kutu { min-block-size: 200vh }' })
  const once = await page.locator('.kap').boundingBox()
  await page.evaluate(() => scrollTo(0, 500))
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(500)
  expect((await page.locator('.kap').boundingBox()).y).toBeCloseTo(once.y, 0)
  expect((await page.locator('.tabela').boundingBox()).y).toBe(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)
})

test('balon havuzdaki hiçbir cümlede menü öğesini kapatmaz', async ({ page }) => {
  const cumleler = ['tr', 'en'].flatMap((dil) => {
    const { etiket, ...havuz } = JSON.parse(readFileSync(`web/src/locales/${dil}.json`, 'utf8')).servo
    return Object.values(havuz).flatMap((v) => (Array.isArray(v) ? v : Object.values(v).flat()))
  })
  expect(cumleler.length).toBeGreaterThan(10)
  await ac(page)
  for (const cumle of cumleler) {
    await page.locator('.balon').evaluate((b, c) => {
      b.style.transition = 'none'
      b.textContent = c
      b.classList.add('ac')
    }, cumle)
    expect(await kapatilanlar(page), cumle).toEqual([])
  }
})

test('tükenen ürüne dokununca üzülür ya da somurtur ve söyler', async ({ page }, { project }) => {
  await ac(page)
  await page.getByRole('button', { name: project.name === 'iphone' ? 'Tatlı' : 'Dessert', exact: true }).click()
  await page.getByRole('listitem').filter({ hasText: 'Matcha tiramisu' }).click()
  await expect(page.getByRole('status').filter({ hasText: project.name === 'iphone' ? 'Maalesef tükendi' : 'Sorry, sold out' })).toBeVisible()
  await expect(page.locator('[data-y="uzgun"].on, [data-y="somurt"].on')).toHaveCount(1)
  await page.waitForTimeout(400)
  expect(await kapatilanlar(page)).toEqual([])
  await page.screenshot({ scale: 'css', path: `docs/denemeler/asama1-${project.name}-servo-tukendi.png` })
  // balon kalkar, yüz nötre döner
  await expect(page.locator('.balon')).toBeEmpty()
  await expect(page.locator('[data-y].on')).toHaveCount(0)
})

// işaretin durduğu yerde, zemin renginden farklı piksel sayısı (saç binseydi sıfır olmazdı)
async function sacPikseli(page) {
  const gizle = await page.addStyleTag({ content: '.isaret, .balon { visibility: hidden }' })
  const r = await page.locator('.isaret').evaluate((e) => {
    // ölçek animasyonundan bağımsız yerleşim kutusu
    const k = e.offsetParent.getBoundingClientRect()
    return { x: k.left + e.offsetLeft, y: k.top + e.offsetTop, width: e.offsetWidth, height: e.offsetHeight }
  })
  const resim = (await page.screenshot({ clip: r })).toString('base64')
  await gizle.evaluate((s) => s.remove())
  return page.evaluate(async (b64) => {
    const i = new Image()
    i.src = 'data:image/png;base64,' + b64
    await i.decode()
    const t = document.createElement('canvas')
    t.width = i.width
    t.height = i.height
    const x = t.getContext('2d')
    x.drawImage(i, 0, 0)
    const p = x.getImageData(0, 0, t.width, t.height).data
    let farkli = 0
    for (let n = 0; n < p.length; n += 4) if (Math.abs(p[n] - 238) + Math.abs(p[n + 1] - 243) + Math.abs(p[n + 2] - 245) > 12) farkli++
    return farkli
  }, resim)
}

test('zıplama anı: kuyruklar açıkken sevinç ve şaşkın', async ({ page }, { project }) => {
  const kareler_ = []
  for (const [olay, zar, yuz] of [['masaAcildi', 0, 'sevinc'], ['sepeteEklendi', 0.9, 'saskin']]) {
    await ac(page)
    await page.evaluate(([olay, zar]) => {
      const asil = Math.random
      Math.random = () => zar
      window.dispatchEvent(new CustomEvent('servo', { detail: olay }))
      Math.random = asil
    }, [olay, zar])
    await page.waitForTimeout(260) // kuyrukların en açık olduğu an
    await expect(page.locator(`[data-y="${yuz}"]`)).toHaveClass(/on/)
    const k = await page.locator('.kap').boundingBox()
    kareler_.push((await page.screenshot({ scale: 'css', clip: { x: k.x - 16, y: k.y - 8, width: k.width + 32, height: k.height + 4 } })).toString('base64'))
    await page.reload()
  }
  await page.setContent(`<body style="margin:0;padding:8px;display:flex;gap:8px;background:#14303b;width:max-content">${kareler_.map((k) => `<img style="width:300px" src="data:image/png;base64,${k}">`).join('')}</body>`)
  await page.setViewportSize({ width: 624, height: 200 })
  await page.screenshot({ scale: 'css', path: `docs/denemeler/asama1-${project.name}-zipla.png`, fullPage: true })
})

test('beş işaret SVG; işletme renginde, saça binmeden', async ({ page }, { project }) => {
  await ac(page)
  const kareler_ = []
  // olay ve sahte rastgele sayı her ifadeyi tek tek seçtirir
  for (const [ifade, olay, zar] of [['sevinc', 'masaAcildi', 0], ['uzgun', 'tukendi', 0], ['somurt', 'tukendi', 0.9], ['saskin', 'sepeteEklendi', 0.9], ['kikir', 'dokunuldu', 0]]) {
    await page.reload()
    await ac(page)
    await page.evaluate(([olay, zar]) => {
      const asil = Math.random
      Math.random = () => zar
      window.dispatchEvent(new CustomEvent('servo', { detail: olay }))
      Math.random = asil
    }, [olay, zar])
    await expect(page.locator(`.isaret [data-i="${ifade}"]`)).toBeVisible()
    await expect(page.locator('.isaret svg:visible')).toHaveCount(1)
    await expect(page.locator('.isaret')).toHaveCSS('color', 'rgb(138, 59, 42)')
    // en belirgin anında durdurulur
    const sabit = await page.addStyleTag({ content: '.isaret.cik { animation: none; opacity: 1 }' })
    await page.waitForTimeout(400)
    const ust = await page.locator('.yapisik').boundingBox()
    kareler_.push((await page.screenshot({ scale: 'css', clip: { x: 0, y: ust.y, width: ust.width, height: 175 } })).toString('base64'))
    await sabit.evaluate((s) => s.remove())
  }
  await page.setContent(`<body style="margin:0;display:grid;gap:8px;background:#14303b;width:${page.viewportSize().width}px">${kareler_.map((k) => `<img style="width:100%" src="data:image/png;base64,${k}">`).join('')}</body>`)
  await page.screenshot({ scale: 'css', path: `docs/denemeler/asama1-${project.name}-isaretler.png`, fullPage: true })
})

test('kafa en uca dönse de işaretin yeri boş', async ({ page }) => {
  await ac(page)
  expect(await sacPikseli(page)).toBe(0)
  const { width, height } = page.viewportSize()
  for (const [x, y] of [[0, 0], [width - 1, 0], [0, height - 1], [width - 1, height - 1]]) {
    await page.mouse.move(x, y)
    await page.waitForTimeout(350) // kuyruğun en çok savrulduğu an
    expect(await sacPikseli(page), `bakış ${x},${y} savrulurken`).toBe(0)
    await page.waitForTimeout(1200)
    expect(await sacPikseli(page), `bakış ${x},${y}`).toBe(0)
  }
})

test('sallanırken ve zıplarken de işaretin yeri boş', async ({ page }) => {
  await ac(page)
  const { width, height } = page.viewportSize()
  // [olay, animasyon süresi, ölçülen anlar]: kıkırdama sallanması ve zıplama
  for (const [olay, sure, anlar] of [['dokunuldu', 950, [0.18, 0.4, 0.62]], ['masaAcildi', 700, [0.22, 0.5]], ['kondu', 550, [0.38, 0.68]]]) {
    for (const [x, y] of [[0, 0], [width - 1, 0], [0, height - 1], [width - 1, height - 1]]) {
      await page.mouse.move(x, y)
      await page.waitForTimeout(700)
      for (const an of anlar) {
        const bulunan = await page.evaluate(([olay, ms]) => {
          window.dispatchEvent(new CustomEvent('servo', { detail: olay }))
          let salla = 0
          for (const a of document.querySelector('.servo').getAnimations({ subtree: true })) {
            a.pause()
            if (['kikir', 'zipla', 'kon'].includes(a.animationName)) {
              a.currentTime = ms
              salla++
            } else if (a.animationName === 'nefes') a.currentTime = 3400 // en geniş hâli
          }
          return salla
        }, [olay, sure * an])
        expect(bulunan).toBe(1)
        expect(await sacPikseli(page), `${olay} %${an * 100}, bakış ${x},${y}`).toBe(0)
      }
    }
  }
})

test('hareket edecek bir şey kalmayınca kare döngüsü durur', async ({ page }) => {
  await ac(page)
  const once = await kareler(page)
  await page.mouse.move(20, 400)
  await expect.poll(() => kareler(page)).toBeGreaterThan(once + 10)
  await page.waitForTimeout(6000)
  const durunca = await kareler(page)
  await page.waitForTimeout(600)
  expect(await kareler(page)).toBe(durunca)
})

test('hareket azaltma açıkken durur; ifade anlık değişir', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await ac(page)
  const poz = () => page.locator('.egim').evaluate((e) => getComputedStyle(e).transform)
  const [onceki, once] = [await poz(), await kareler(page)]
  await page.mouse.move(20, 400)
  await page.locator('.servo-dugme').click()
  await expect(page.locator('[data-y="kikir"]')).toHaveCSS('opacity', '1', { timeout: 100 })
  await page.waitForTimeout(500)
  expect(await poz()).toBe(onceki)
  expect(await kareler(page)).toBe(once)
  expect(await page.locator('.servo').evaluate((s) => s.getAnimations({ subtree: true }).length)).toBe(0)
})
