// Aşama 2 ana akışı: iki telefon aynı masada, personel paneli ayrı pencerede.
import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import PocketBase from 'pocketbase'
import { DAR, darUygun } from './dar.mjs'

const MASA = '6'
let pb, masa, adres

test.beforeAll(async () => {
  process.loadEnvFile('.env')
  pb = new PocketBase(process.env.PB_URL)
  await pb.collection('_superusers').authWithPassword(process.env.PB_SUPERUSER_EMAIL, process.env.PB_SUPERUSER_PASSWORD)
  masa = await pb.collection('masalar').getFirstListItem(`isletme.kisa_ad = "ornek-kafe" && ad = "${MASA}"`)
  adres = `/m/ornek-kafe/${masa.qr_anahtari}`
})
const masayiBosalt = async () => {
  for (const o of await pb.collection('masa_oturumlari').getFullList({ filter: `masa = "${masa.id}" && durum = "acik"` })) {
    await pb.collection('masa_oturumlari').update(o.id, { durum: 'kapali' })
  }
}
// masa açık bırakılmaz: telefonla denemede kapalı başlasın
// açık kalan pencerelerin canlı bağlantıları sonraki testte bağlantı sınırını doldurur
test.afterEach(async ({ browser }) => {
  for (const c of browser.contexts()) await c.close()
  await masayiBosalt()
  for (const u of await pb.collection('urunler').getFullList({ filter: `isletme = "${masa.isletme}" && ad = "Latte" && tukendi = true` })) {
    await pb.collection('urunler').update(u.id, { tukendi: false })
  }
})
// masa kapalı ve çağrılardan temiz başlar
test.beforeEach(async () => {
  await masayiBosalt()
  for (const c of await pb.collection('cagrilar').getFullList({ filter: `masa = "${masa.id}"` })) await pb.collection('cagrilar').delete(c.id)
})

const metinler = (project) => JSON.parse(readFileSync(`web/src/locales/${project.name === 'iphone' ? 'tr' : 'en'}.json`, 'utf8'))

test('ilk misafir masayı açar; iki misafir, sipariş, değişiklik, personel akışı ve kapanış', async ({ browser, contextOptions }, { project }) => {
  test.setTimeout(90_000)
  const m = metinler(project)
  const resim = (page, ad) => page.screenshot({ path: `docs/denemeler/asama2-${project.name}-${ad}.png`, scale: 'css' })
  const telefon = async () => {
    const page = await (await browser.newContext(contextOptions)).newPage()
    await page.goto(adres)
    await page.locator('.karsilama').click()
    return page
  }
  // bu aşamanın (masa onaysız açılır) görüntüleri
  const yeniResim = (page, ad, ek) => page.screenshot({ path: `docs/denemeler/masa-${project.name}-${ad}.png`, scale: 'css', ...ek })
  const bir = await telefon()
  const cubuk = (page) => page.locator('.alt-cubuk')
  const oturumlar = () => pb.collection('masa_oturumlari').getFullList({ filter: `masa = "${masa.id}" && durum = "acik"` })

  // kapalı masa: menü salt okunur, takma ad sorulur; sayfayı açmak masayı açmaz
  await expect(bir.locator('.urun').first()).toBeVisible()
  await expect(bir.locator('.urun .ekle')).toHaveCount(0)
  await expect(cubuk(bir).getByLabel(m.siparis.takmaAd)).toBeVisible()
  expect(await oturumlar()).toHaveLength(0)
  await yeniResim(bir, 'kapali')

  const panel = await personelEkrani(browser, contextOptions, project, '/panel')
  const masaKarti = panel.getByRole('listitem', { name: `${m.masa} ${MASA}` })
  await expect(masaKarti.getByRole('button', { name: m.panel.ac })).toBeVisible()

  const katil = async (page, ad) => {
    await cubuk(page).getByLabel(m.siparis.takmaAd).fill(ad)
    await cubuk(page).getByRole('button', { name: m.siparis.katil }).click()
    await expect(cubuk(page).getByRole('button', { name: m.siparis.siparisler })).toBeVisible()
  }
  // ilk katılım masayı açar: Servo karşılar, panel "yeni açıldı" der
  await katil(bir, 'Deniz')
  await expect(bir.locator('.balon')).toHaveText(m.servo.masaAcildi[0], { timeout: 8000 })
  await yeniResim(bir, 'acildi')
  await expect(masaKarti).toContainText(m.panel.yeniAcildi, { timeout: 2000 })
  await darUygun(panel, 'yeni açılan masa')
  await yeniResim(panel, 'panel-yeni', { fullPage: true })

  // seçenekli ürün sepete: ilk eklemede Servo mutlaka tepki verir
  const latte = bir.locator('.urun').filter({ has: bir.getByRole('heading', { name: 'Latte', exact: true }) })
  await latte.locator('.ekle').click()
  const pencere = bir.locator('.pencere')
  await resim(bir, 'urun')
  await pencere.getByRole('checkbox').check()
  await pencere.getByLabel(m.siparis.not).fill('az köpük')
  await pencere.getByRole('button', { name: m.siparis.artir }).click()
  await pencere.getByRole('button', { name: m.siparis.sepeteEkle }).click()
  await expect(bir.locator('.balon')).not.toBeEmpty()
  await cubuk(bir).getByRole('button', { name: `${m.siparis.sepet} (2)` }).click()
  await expect(pencere).toContainText('420') // (150 + 60) × 2
  await resim(bir, 'sepet')
  await pencere.getByRole('button', { name: m.siparis.gonder }).click()
  const gonderildi = Date.now()
  const kartlar = panel.locator('.siparisler > .kart')
  await expect(kartlar.filter({ hasText: 'Deniz' })).toContainText('2 × Latte', { timeout: 2000 })
  console.log(`${project.name}: sipariş panelde ${Date.now() - gonderildi} ms`)
  await expect(pencere).toContainText(m.durum.yeni)

  // siparişli masa uzun süre hareketsiz kalırsa panelde işaretlenir, kapanmaz
  const [oturum] = await oturumlar()
  await pb.collection('masa_oturumlari').update(oturum.id, { son_hareket: new Date(Date.now() - 31 * 60000).toISOString() })
  await expect(masaKarti).toContainText(m.panel.hareketsiz, { timeout: 2000 })

  // ikinci telefon: komşunun siparişini görür, değiştiremez
  const iki = await telefon()
  await expect(iki.locator('.balon')).toBeEmpty() // zaten açık masada karşılama tepkisi yok
  await katil(iki, 'Ege')
  await cubuk(iki).getByRole('button', { name: m.siparis.siparisler }).click()
  await expect(iki.locator('.pencere .siparis')).toContainText('Deniz')
  await expect(iki.locator('.pencere .siparis button')).toHaveCount(0)

  // "yeni": adet doğrudan değişir
  await pencere.getByRole('button', { name: m.siparis.degistir }).click()
  await pencere.getByRole('button', { name: m.siparis.artir }).click()
  await pencere.getByRole('button', { name: m.siparis.kaydet }).click()
  const deniz = kartlar.filter({ hasText: 'Deniz' })
  await expect(deniz).toContainText('3 × Latte')
  await expect(masaKarti).not.toContainText(m.panel.hareketsiz)

  // "hazırlanıyor": istek olarak gider; cevaplanmadan "hazır" yapılamaz
  await deniz.getByRole('button', { name: m.panel.hazirlaniyorYap }).click()
  await expect(masaKarti).not.toContainText(m.panel.yeniAcildi) // ilk sipariş kabul edildi
  await expect(pencere).toContainText(m.durum.hazirlaniyor, { timeout: 8000 })
  await pencere.getByRole('button', { name: m.siparis.degistir }).click()
  await pencere.getByRole('button', { name: m.siparis.azalt }).click()
  await pencere.getByRole('button', { name: m.siparis.degisiklikIste }).click()
  await expect(pencere).toContainText(m.siparis.istekBekliyor)
  await expect(deniz).toContainText(m.panel.degisiklik)
  await expect(deniz.getByRole('button', { name: m.panel.hazirYap, exact: true })).toBeDisabled()
  await panel.screenshot({ path: `docs/denemeler/asama2-${project.name}-panel.png`, scale: 'css', fullPage: true })
  await deniz.locator('.istek').getByRole('button', { name: m.panel.onayla }).click()
  await expect(deniz).toContainText('2 × Latte')
  await deniz.getByRole('button', { name: m.panel.hazirYap, exact: true }).click()
  await expect(pencere.locator('.durum')).toHaveText(m.durum.hazir, { timeout: 8000 })
  await resim(bir, 'siparisler')
  await deniz.getByRole('button', { name: m.panel.teslimYap, exact: true }).click()

  // kapanış: telefonlar salt okunur menüye döner; aynı cihaz 5 dakika yeniden açamaz
  await masaKarti.getByRole('button', { name: m.panel.kapat }).click()
  const bekleme = m.siparis.bekleme.replace('{dk}', '5')
  for (const page of [bir, iki]) {
    await expect(cubuk(page)).toContainText(bekleme, { timeout: 8000 })
    await expect(page.locator('.pencere')).toHaveCount(0)
    await expect(page.locator('.urun .ekle')).toHaveCount(0)
    await expect(cubuk(page).getByLabel(m.siparis.takmaAd)).toHaveCount(0)
  }
  await yeniResim(bir, 'bekleme')
  // başka cihaz hemen açar; masa açılınca bekleyen cihaz da katılabilir
  const uc = await telefon()
  await katil(uc, 'Can')
  await expect(cubuk(bir).getByLabel(m.siparis.takmaAd)).toBeVisible({ timeout: 8000 })
  await katil(bir, 'Deniz')
})

test('alt çubuk menünün son satırını ve Servo ekle düğmelerini örtmez', async ({ page }, { project }) => {
  await masaOturumu()
  await page.goto(adres)
  await page.locator('.karsilama').click()
  const m = metinler(project)
  await page.locator('.alt-cubuk').getByLabel(m.siparis.takmaAd).fill('Can')
  await page.locator('.alt-cubuk').getByRole('button', { name: m.siparis.katil }).click()
  await expect(page.locator('.urun .ekle').first()).toBeVisible()
  // Servo hiçbir ekle düğmesinin üstünde değil
  const servo = await page.locator('.kap').boundingBox()
  for (const d of await page.locator('.urun .ekle').all()) {
    const k = await d.boundingBox()
    expect(k.y >= servo.y + servo.height || k.x + k.width <= servo.x).toBe(true)
  }
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight))
  const son = await page.locator('.kutu .uyari').boundingBox()
  const cubuk = await page.locator('.alt-cubuk').boundingBox()
  expect(son.y + son.height).toBeLessThanOrEqual(cubuk.y)
})

test('kapanış canlı gelir; görünmeyen sekme sormaz, görünür olunca hemen bir kez sorar', async ({ page }, { project }) => {
  const m = metinler(project)
  await page.clock.install()
  await page.goto(adres)
  await page.locator('.karsilama').click()
  let soru = 0
  page.on('request', (r) => { if (r.url().includes('/api/servo/oturum')) soru++ })
  const cubuk = page.locator('.alt-cubuk')
  const katil = async () => {
    await cubuk.getByLabel(m.siparis.takmaAd).fill('Can')
    await cubuk.getByRole('button', { name: m.siparis.katil }).click()
    await expect(cubuk.getByRole('button', { name: m.siparis.siparisler })).toBeVisible()
    const [o] = await pb.collection('masa_oturumlari').getFullList({ filter: `masa = "${masa.id}" && durum = "acik"` })
    return o
  }
  const kapat = (o) => pb.collection('masa_oturumlari').update(o.id, { durum: 'kapali' })
  const ilk = await katil()
  await page.waitForTimeout(500) // abonelik kurulsun
  // yedek sorgu 30 sn'de bir; 2 sn içinde değişmesi haberin geldiğini gösterir
  await kapat(ilk)
  await expect(cubuk.getByLabel(m.siparis.takmaAd)).toBeVisible({ timeout: 2000 })

  const ikinci = await katil()
  const gorunurluk = (gizli) =>
    page.evaluate((gizli) => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => gizli })
      document.dispatchEvent(new Event('visibilitychange'))
    }, gizli)
  await gorunurluk(true)
  await page.waitForTimeout(500)
  soru = 0
  await kapat(ikinci)
  await page.clock.runFor(95_000)
  await page.waitForTimeout(500)
  expect(soru).toBe(0)
  await gorunurluk(false)
  await expect(cubuk.getByLabel(m.siparis.takmaAd)).toBeVisible({ timeout: 2000 })
  await page.waitForTimeout(300)
  expect(soru).toBeGreaterThanOrEqual(1)
})

// --- 2.6–2.10 ---

async function masayiAcVeKatil(page, m, ad) {
  await page.goto(adres)
  await page.locator('.karsilama').click()
  await page.locator('.alt-cubuk').getByLabel(m.siparis.takmaAd).fill(ad)
  await page.locator('.alt-cubuk').getByRole('button', { name: m.siparis.katil }).click()
  await expect(page.locator('.urun .ekle').first()).toBeVisible()
}
const latteKarti = (page) => page.locator('.urun').filter({ has: page.getByRole('heading', { name: 'Latte', exact: true }) })
const sepeteLatte = async (page, m) => {
  await latteKarti(page).locator('.ekle').click()
  await page.locator('.pencere').getByRole('button', { name: m.siparis.sepeteEkle }).click()
}
const sepettenGonder = async (page, m) => {
  await page.locator('.alt-cubuk').getByRole('button', { name: `${m.siparis.sepet} (1)` }).click()
  await page.locator('.pencere').getByRole('button', { name: m.siparis.gonder }).click()
}
async function personelEkrani(browser, contextOptions, project, yol) {
  const m = metinler(project)
  const context = await browser.newContext({ baseURL: project.use.baseURL, locale: project.use.locale, viewport: DAR })
  const page = await context.newPage()
  page.on('dialog', (d) => d.accept())
  await page.goto(yol)
  await page.getByLabel(m.panel.eposta).fill('garson@ornek-kafe.test')
  await page.getByLabel(m.panel.parola).fill(process.env.SEED_PASSWORD)
  await page.getByRole('button', { name: m.panel.giris }).click()
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  return page
}
// acilis boş kalırsa boş masa sayılıp hemen kapanır
const masaOturumu = () => pb.collection('masa_oturumlari').create({ isletme: masa.isletme, masa: masa.id, durum: 'acik', acilis: new Date().toISOString() })
const latte = () => pb.collection('urunler').getFirstListItem(`isletme = "${masa.isletme}" && ad = "Latte"`)

test('iki telefonun siparişi panelde ve mutfakta; çağrı ve tükendi', async ({ browser, contextOptions }, { project }) => {
  test.setTimeout(90_000)
  const m = metinler(project)
  const resim = (page, ad) => page.screenshot({ path: `docs/denemeler/asama2-${project.name}-${ad}.png`, scale: 'css' })
  await masaOturumu()
  const panel = await personelEkrani(browser, contextOptions, project, '/panel')
  const mutfak = await panel.context().newPage()
  await mutfak.goto('/mutfak')
  await expect(mutfak.getByRole('heading', { level: 1 })).toContainText(m.panel.mutfak)

  const telefonlar = []
  for (const ad of ['Deniz', 'Ege']) {
    const page = await (await browser.newContext(contextOptions)).newPage()
    await masayiAcVeKatil(page, m, ad)
    telefonlar.push([page, ad])
  }
  for (const [page, ad] of telefonlar) {
    await sepeteLatte(page, m)
    await sepettenGonder(page, m)
    const basla = Date.now()
    await Promise.all([panel, mutfak].map((ekran) => expect(ekran.locator('.siparisler > .kart').filter({ hasText: ad })).toContainText('1 × Latte', { timeout: 2000 })))
    console.log(`${project.name}: ${ad} siparişi panelde ve mutfakta ${Date.now() - basla} ms`)
    await page.locator('.pencere').getByRole('button', { name: m.siparis.kapat }).click()
  }

  // mutfak tek dokunuşla ilerletir; "hazır" olan ekrandan düşer
  const kart = mutfak.locator('.siparisler > .kart').filter({ hasText: 'Deniz' })
  await expect(kart.getByRole('button', { name: m.panel.iptal })).toHaveCount(0)
  await kart.getByRole('button', { name: m.panel.hazirlaniyorYap }).click()
  await expect(kart.locator('.durum')).toHaveText(m.durum.hazirlaniyor)
  // uzaktan okunur: kartlar başlıktan ayrık, etiket büyük
  const baslik = await mutfak.locator('header').boundingBox()
  expect((await kart.boundingBox()).y - (baslik.y + baslik.height)).toBeGreaterThanOrEqual(16)
  expect(parseFloat(await kart.locator('.durum').evaluate((e) => getComputedStyle(e).fontSize))).toBeGreaterThanOrEqual(22)
  await resim(mutfak, 'mutfak')
  await kart.getByRole('button', { name: m.panel.hazirYap, exact: true }).click()
  await expect(kart).toHaveCount(0)

  // çağrı ve hesap: alt çubuk tek satır; zil küçük pencere açar, bekleyen çağrı zilde görünür
  const [bir] = telefonlar[0]
  const cubuk = bir.locator('.alt-cubuk')
  const zil = cubuk.locator('.zil')
  const pencere = bir.locator('.pencere')
  expect((await cubuk.boundingBox()).height).toBeLessThan(90)
  await expect(zil).toHaveAccessibleName(m.siparis.zil)
  await zil.click()
  await resim(bir, 'zil')
  await pencere.getByRole('button', { name: m.siparis.garsonCagir }).click()
  await expect(pencere).toHaveCount(0)
  await expect(zil).toHaveAccessibleName(`${m.siparis.zil}: ${m.siparis.zilBekliyor}`)
  await zil.click()
  await expect(pencere.getByRole('button', { name: m.siparis.garsonCagrildi })).toBeDisabled()
  await pencere.getByRole('button', { name: m.siparis.hesapIste }).click()
  await expect(pencere).toHaveCount(0)
  // veda penceresiz görünür
  await expect.poll(async () => Object.values(m.servo.hesapIstendi).flat().includes(await bir.locator('.balon').textContent())).toBe(true)
  await resim(bir, 'cagri')
  const cagrilar = panel.getByRole('region', { name: m.panel.cagrilar })
  await expect(cagrilar.getByRole('listitem')).toHaveCount(2, { timeout: 2000 })
  await resim(panel, 'panel-cagri')
  for (const tur of [m.panel.cagriGarson, m.panel.cagriHesap]) {
    await cagrilar.getByRole('listitem').filter({ hasText: tur }).getByRole('button', { name: m.panel.tamam }).click()
  }
  await expect(zil).toHaveAccessibleName(m.siparis.zil, { timeout: 2000 })

  // tükendi: açık menüde ve dolu sepette görünür, sipariş gönderilemez
  await sepeteLatte(bir, m)
  await panel.locator('.urunler summary').click()
  const satir = panel.locator('.urunler li').filter({ has: panel.getByText('Latte', { exact: true }) })
  await satir.getByRole('button', { name: m.panel.tukendiYap }).click()
  await expect(latteKarti(bir).locator('.ekle')).toHaveCount(0, { timeout: 2000 })
  await cubuk.getByRole('button', { name: `${m.siparis.sepet} (1)` }).click()
  await expect(bir.locator('.pencere')).toContainText(m.tukendi)
  await expect(bir.locator('.pencere').getByRole('button', { name: m.siparis.gonder })).toBeDisabled()
  await resim(bir, 'sepet-tukendi')
  await satir.getByRole('button', { name: m.panel.satisaAc }).click()
  await expect(bir.locator('.pencere').getByRole('button', { name: m.siparis.gonder })).toBeEnabled({ timeout: 2000 })
})

// PocketBase boşta kalan bağlantıyı keser. Burada akış hata verdirilir ve bir süre yeniden kurulamaz;
// arada olan sipariş bağlantı geri gelince yüklenmeli.
test('canlı bağlantı kopunca panel, mutfak ve telefon yeniden bağlanıp kaçanı yükler', async ({ browser, contextOptions }, { project }) => {
  test.setTimeout(90_000)
  const m = metinler(project)
  await masaOturumu()
  const akislariSakla = () => {
    const Asil = window.EventSource
    window.akislar = []
    window.EventSource = class extends Asil {
      constructor(...a) {
        super(...a)
        window.akislar.push(this)
      }
    }
  }
  const panel = await personelEkrani(browser, contextOptions, project, '/panel')
  const context = panel.context()
  const mutfak = await context.newPage()
  const telefon = await (await browser.newContext(contextOptions)).newPage()
  const ekranlar = [panel, mutfak, telefon]
  for (const e of ekranlar) await e.addInitScript(akislariSakla)
  await panel.reload()
  await mutfak.goto('/mutfak')
  await masayiAcVeKatil(telefon, m, 'Deniz')
  await telefon.locator('.alt-cubuk').getByRole('button', { name: m.siparis.siparisler }).click()

  const u = await latte()
  const misafir = await pb.collection('misafirler').getFirstListItem(`oturum.masa = "${masa.id}" && oturum.durum = "acik"`)
  const siparis = await pb.collection('siparisler').create({ isletme: masa.isletme, oturum: misafir.oturum, misafir: misafir.id, durum: 'yeni' })
  await pb.collection('siparis_kalemleri').create({ isletme: masa.isletme, siparis: siparis.id, urun: u.id, adet: 1 })
  const kart = (ekran) => ekran.locator(`[data-siparis="${siparis.id}"]`)
  for (const e of [panel, mutfak]) await expect(kart(e)).toBeVisible()
  const telefonDurumu = telefon.locator('.pencere .durum')
  await expect(telefonDurumu).toHaveText(m.durum.yeni)

  let baglanti = 0
  for (const e of ekranlar) {
    await e.route('**/api/realtime', (r) => r.abort())
    e.on('request', (r) => { if (r.url().endsWith('/api/realtime') && r.method() === 'GET') baglanti++ })
    await e.evaluate(() => { const es = window.akislar.at(-1); es.close(); es.dispatchEvent(new Event('error')) })
  }
  await pb.collection('siparisler').update(siparis.id, { durum: 'hazirlaniyor' })
  await panel.waitForTimeout(1500)
  // kopukken hiçbir ekran değişikliği görmez
  await expect(telefonDurumu).toHaveText(m.durum.yeni)
  for (const e of [panel, mutfak]) await expect(kart(e).locator('.durum')).toHaveText(m.durum.yeni)

  for (const e of ekranlar) await e.unroute('**/api/realtime')
  await expect(telefonDurumu).toHaveText(m.durum.hazirlaniyor, { timeout: 8000 })
  for (const e of [panel, mutfak]) await expect(kart(e).locator('.durum')).toHaveText(m.durum.hazirlaniyor, { timeout: 8000 })
  expect(baglanti).toBeGreaterThanOrEqual(3)
})

// --- Aşama 3: hesap ---

test('hesap: yöntem telefona yansır, parça ödeme, adsız kişiye atama, dar ekran ve kapanış', async ({ browser, contextOptions }, { project }) => {
  test.setTimeout(120_000)
  const m = metinler(project)
  const resim = (page, ad, ek) => page.screenshot({ path: `docs/denemeler/asama3-${project.name}-${ad}.png`, scale: 'css', ...ek })
  await pb.collection('masa_oturumlari').create({ isletme: masa.isletme, masa: masa.id, durum: 'acik', acilis: new Date(Date.now() - 25 * 60000).toISOString(), son_hareket: new Date().toISOString() })
  const telefon = async (ad) => {
    const page = await (await browser.newContext(contextOptions)).newPage()
    await masayiAcVeKatil(page, m, ad)
    return page
  }
  const deniz = await telefon('Deniz')
  const ege = await telefon('Ege')
  await sepeteLatte(deniz, m)
  await latteKarti(deniz).locator('.ekle').click()
  await deniz.locator('.pencere').getByRole('button', { name: m.siparis.sepeteEkle }).click()
  await deniz.locator('.alt-cubuk').getByRole('button', { name: `${m.siparis.sepet} (2)` }).click()
  await deniz.locator('.pencere').getByRole('button', { name: m.siparis.gonder }).click()
  await ege.locator('.urun').filter({ has: ege.getByRole('heading', { name: 'Espresso', exact: true }) }).locator('.ekle').click()
  await ege.locator('.pencere').getByRole('button', { name: m.siparis.sepeteEkle }).click()
  await sepettenGonder(ege, m)
  await deniz.locator('.pencere').getByRole('button', { name: m.siparis.kapat }).click()
  await deniz.locator('.alt-cubuk').getByRole('button', { name: m.siparis.siparisler }).click()
  const payim = deniz.locator('.pencere [data-payim]')
  await expect(payim).toContainText('300')

  const panel = await personelEkrani(browser, contextOptions, project, '/panel')
  const kart = panel.getByRole('listitem', { name: `${m.masa} ${MASA}` })
  await expect(kart).toContainText('390')
  await expect(kart).toContainText(`2 ${m.panel.kisiEk}`)
  await expect(kart).toContainText(`25 ${m.panel.dk}`)
  await darUygun(panel, 'panel')
  await resim(panel, 'dar-panel', { fullPage: true })
  const mutfak = await panel.context().newPage()
  await mutfak.goto('/mutfak')
  await expect(mutfak.locator('.siparisler > .kart')).toHaveCount(2)
  await darUygun(mutfak, 'mutfak')
  await resim(mutfak, 'dar-mutfak')
  await mutfak.close()

  await kart.getByRole('button', { name: m.panel.hesap }).click()
  const hesap = panel.locator('.pencere .hesap')
  const pay = (kisi) => hesap.locator(`.pay[data-kisi="${kisi}"]`)
  const kalan = hesap.locator('[data-kalan]')
  const odedi = (kisi) => pay(kisi).getByRole('button', { name: m.panel.odedi })
  const geriAl = hesap.getByRole('button', { name: m.panel.geriAl })
  await expect(pay('Deniz')).toContainText('300')
  await expect(pay('Ege')).toContainText('90')
  await darUygun(panel, 'hesap')
  await resim(panel, 'dar-hesap')

  // eşit böl müşteriye yansır; 39000 kuruş 7 kişiye: artan 3 kuruş ilk üç paya, adsızlar tek satırda
  await hesap.getByRole('button', { name: m.panel.esitBol }).click()
  await expect(payim).toContainText('195', { timeout: 2000 })
  const artir = hesap.getByRole('button', { name: m.siparis.artir })
  for (let n = 3; n <= 7; n++) {
    await artir.click()
    await expect(hesap.locator('.kisi-sayisi output')).toHaveText(String(n))
  }
  const adsiz = pay(m.panel.adsizPaylar)
  await expect(hesap.locator('.pay')).toHaveCount(3)
  await expect(adsiz).toContainText(`5 / 5 ${m.panel.odenmedi}`)
  await expect(adsiz.locator('input')).toHaveValue(/^55[.,]72$/)
  await darUygun(panel, 'eşit böl')
  await resim(panel, 'esit-bol')
  await odedi(m.panel.adsizPaylar).click()
  await expect(kalan).toContainText(/334[.,]28/)
  await expect(adsiz.locator('input')).toHaveValue(/^55[.,]71$/)
  await expect(hesap.getByRole('button', { name: m.panel.kendiYedigi })).toBeDisabled()
  await expect(hesap).toContainText(m.panel.yontemKilitli)
  await geriAl.click()
  await expect(hesap.getByRole('button', { name: m.panel.kendiYedigi })).toBeEnabled()
  await hesap.getByRole('button', { name: m.panel.otomatik }).click()
  await expect(hesap.locator('.kisi-sayisi output')).toHaveText('2')
  await hesap.getByRole('button', { name: m.panel.kendiYedigi }).click()
  await expect(payim).toContainText('300', { timeout: 2000 })

  // parça ödeme: 100, sonra kalan tek dokunuşla
  await expect(pay('Deniz').locator('input')).toHaveValue(/^300[.,]00$/)
  await pay('Deniz').locator('input').fill('100')
  await odedi('Deniz').click()
  await expect(kalan).toContainText('290')
  await expect(pay('Deniz')).toContainText('200')
  await expect(pay('Deniz').locator('input')).toHaveValue(/^200[.,]00$/)
  await darUygun(panel, 'parça ödeme')
  await resim(panel, 'kismi-odeme')
  await expect(deniz.locator('.pencere .toplam').nth(3)).toContainText('200', { timeout: 2000 })
  await resim(deniz, 'musteri-payi')
  await pay('Deniz').locator('input').fill('250')
  await odedi('Deniz').click()
  await expect(hesap.locator('..').getByRole('alert').first()).toContainText(m.hata.tutar_fazla)
  await pay('Deniz').locator('input').fill('200')
  await odedi('Deniz').click()
  await expect(pay('Deniz')).toContainText(m.panel.odendi)
  await expect(geriAl).toHaveCount(2)
  await expect(deniz.locator('.pencere')).toContainText(m.siparis.odendi, { timeout: 2000 })
  await geriAl.first().click()
  await expect(geriAl).toHaveCount(1)
  await geriAl.first().click()
  await expect(geriAl).toHaveCount(0)

  // adsız kişi: bir Latte ona yazılır
  await hesap.getByRole('button', { name: m.panel.kisiEkle }).click()
  const ucuncu = `${m.panel.kisi} 3`
  await expect(pay(ucuncu)).toBeVisible()
  const latteler = hesap.locator('details.kim').filter({ hasText: 'Latte' })
  await expect(latteler.locator('summary')).toContainText('2 × Latte')
  await latteler.locator('summary').click()
  const ikinci = latteler.getByRole('group', { name: '2. Latte' })
  await ikinci.getByRole('button', { name: ucuncu }).click()
  await expect(ikinci.getByRole('button', { name: ucuncu })).toHaveAttribute('aria-pressed', 'true')
  await ikinci.getByRole('button', { name: 'Deniz' }).click()
  await expect(pay(ucuncu)).toContainText('150')
  await expect(pay('Deniz')).toContainText('150')
  await darUygun(panel, 'adsız kişiye atama')
  await latteler.scrollIntoViewIfNeeded()
  await resim(panel, 'adsiz-atama')
  await expect(payim).toContainText('150', { timeout: 2000 })

  // ortak: espresso ikisine bölünür
  const espresso = hesap.locator('details.kim').filter({ hasText: 'Espresso' })
  await espresso.locator('summary').click()
  await espresso.getByRole('button', { name: 'Deniz' }).click()
  await expect(pay('Deniz')).toContainText('195')
  await expect(pay('Ege')).toContainText('45')
  await odedi('Deniz').click()
  await expect(kalan).toContainText('195')

  // kapanış: ödenmemiş kalan onayda yazar
  let onay = ''
  panel.once('dialog', (d) => { onay = d.message() })
  await hesap.getByRole('button', { name: m.panel.kapat }).click()
  await expect(panel.locator('.pencere')).toHaveCount(0)
  expect(onay).toContain(m.panel.kalan)
  expect(onay).toContain('195')
  await expect(kart.getByRole('button', { name: m.panel.ac })).toBeVisible()
})
