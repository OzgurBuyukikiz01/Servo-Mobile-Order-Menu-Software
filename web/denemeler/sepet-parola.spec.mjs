// SPEC 3.7: sepet kaybolmaz, parola değiştirme, resim olmayan dosya.
import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import PocketBase from 'pocketbase'
import { DAR, darUygun } from './dar.mjs'

let pb, isletme, masalar
const geri = [] // denemenin değiştirdiği ürünler

test.beforeAll(async () => {
  process.loadEnvFile('.env')
  pb = new PocketBase(process.env.PB_URL)
  await pb.collection('_superusers').authWithPassword(process.env.PB_SUPERUSER_EMAIL, process.env.PB_SUPERUSER_PASSWORD)
  isletme = await pb.collection('isletmeler').getFirstListItem('kisa_ad = "ornek-kafe"')
  masalar = await Promise.all(['5', '6'].map((ad) => pb.collection('masalar').getFirstListItem(`isletme = "${isletme.id}" && ad = "${ad}"`)))
})
const bosalt = async () => {
  for (const masa of masalar) {
    for (const o of await pb.collection('masa_oturumlari').getFullList({ filter: `masa = "${masa.id}" && durum = "acik"` })) {
      await pb.collection('masa_oturumlari').update(o.id, { durum: 'kapali' })
    }
  }
  for (const u of await pb.collection('users').getFullList({ filter: 'email ~ "deneme-parola"' })) await pb.collection('users').delete(u.id)
  for (const [id, eski] of geri.splice(0)) await pb.collection('urunler').update(id, eski)
}
test.afterEach(async ({ browser }) => {
  for (const c of browser.contexts()) await c.close()
  await bosalt()
})

const metinler = (project) => JSON.parse(readFileSync(`web/src/locales/${project.name === 'iphone' ? 'tr' : 'en'}.json`, 'utf8'))
const resimci = (project) => (page, ad) => page.screenshot({ path: `docs/denemeler/sepet-parola-${project.name}-${ad}.png`, scale: 'css', fullPage: true })

test('sepet: hareket sayılır, boş masa kapanınca yeniden katılana geri gelir, başka masada görünmez, personel kapatınca silinir', async ({ browser, contextOptions }, { project }) => {
  test.setTimeout(90_000)
  await bosalt()
  const m = metinler(project)
  const telefon = await (await browser.newContext(contextOptions)).newPage()
  const oturumu = () => pb.collection('masa_oturumlari').getFirstListItem(`masa = "${masalar[0].id}" && durum = "acik"`)
  const katil = async (ad) => {
    await telefon.locator('.alt-cubuk').getByLabel(m.siparis.takmaAd).fill(ad)
    await telefon.locator('.alt-cubuk').getByRole('button', { name: m.siparis.katil }).click()
  }
  const sepet = (n) => telefon.locator('.alt-cubuk').getByRole('button', { name: `${m.siparis.sepet} (${n})` })
  const ekle = async (urun) => {
    await urun.locator('.ekle').click()
    await telefon.locator('.pencere').getByRole('button', { name: m.siparis.sepeteEkle }).click()
  }
  const sakli = () => telefon.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('servo_sepet:')).map((k) => JSON.parse(localStorage.getItem(k))))

  await telefon.goto(`/m/ornek-kafe/${masalar[0].qr_anahtari}`)
  await telefon.locator('.karsilama').click()
  await katil('Deniz')
  await expect(sepet(0)).toBeVisible()
  const ilk = await oturumu()
  const eski = new Date(Date.now() - 9 * 60000).toISOString().replace('T', ' ')
  await pb.collection('masa_oturumlari').update(ilk.id, { son_hareket: eski })

  const latte = telefon.locator('.urun').filter({ has: telefon.getByRole('heading', { name: 'Latte', exact: true }) })
  await ekle(latte)
  await expect(async () => expect(Date.parse((await oturumu()).son_hareket)).toBeGreaterThan(Date.now() - 30_000)).toPass({ timeout: 5000 })
  const digeri = telefon.locator('.urun').filter({ has: telefon.locator('.ekle:enabled') }).filter({ hasNot: telefon.getByRole('heading', { name: 'Latte', exact: true }) })
  for (let i = 0; ; i++) {
    await digeri.nth(i).locator('.ekle').click()
    const pencere = telefon.locator('.pencere')
    if (await pencere.locator('input[required]').count()) { await pencere.getByRole('button', { name: m.siparis.kapat }).click(); continue }
    await pencere.getByRole('button', { name: m.siparis.sepeteEkle }).click()
    break
  }
  await expect(sepet(2)).toBeVisible()
  const ikinci = (await sakli())[0].satirlar[1]
  geri.push([ikinci.urun, { tukendi: false }])

  // başka masada eski sepet görünmez
  await telefon.goto(`/m/ornek-kafe/${masalar[1].qr_anahtari}`)
  await katil('Deniz')
  await expect(sepet(0)).toBeVisible()

  // boş masa kendiliğinden kapanır, o sırada bir ürün tükenir: sepet kalır, yeniden katılınca geri gelir
  const bosKapat = async (id) => pb.collection('masa_oturumlari').update(id, { son_hareket: new Date(Date.now() - 11 * 60000).toISOString().replace('T', ' ') })
  await bosKapat(ilk.id)
  await pb.collection('urunler').update(ikinci.urun, { tukendi: true })
  await telefon.goto(`/m/ornek-kafe/${masalar[0].qr_anahtari}`)
  await katil('Deniz')
  await expect(sepet(1)).toBeVisible()
  await expect(telefon.locator('.alt-cubuk [role=status]')).toHaveText(m.siparis.sepettenCikti.replace('{ad}', ikinci.ad))
  await darUygun(telefon, 'geri gelen sepet')
  await resimci(project)(telefon, 'sepet-geri')

  // 12 saati geçmiş sepet boş masa kapanışından sonra da geri gelmez
  await bosKapat((await oturumu()).id)
  await telefon.evaluate(() => {
    for (const k of Object.keys(localStorage).filter((x) => x.startsWith('servo_sepet:'))) {
      localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k)), zaman: Date.now() - 13 * 3600_000 }))
    }
  })
  await telefon.reload()
  await katil('Deniz')
  await expect(sepet(0)).toBeVisible()
  await ekle(latte)
  await expect(sepet(1)).toBeVisible()

  // personel kapatır: saklanan sepet silinir
  const garson = new PocketBase(process.env.PB_URL)
  await garson.collection('users').authWithPassword('garson@ornek-kafe.test', process.env.SEED_PASSWORD)
  const yanit = await fetch(`${process.env.PB_URL}/api/servo/personel/masa/${masalar[0].id}/kapat`, { method: 'POST', headers: { authorization: garson.authStore.token } })
  expect(yanit.status).toBe(200)
  await expect.poll(async () => (await sakli()).length, { timeout: 8000 }).toBe(0)
})

test('sepet: 12 saat sonra geçersizdir; geri yüklenince güncel menüyle doğrulanır, fiyat günceldir', async ({ browser, contextOptions }, { project }) => {
  test.setTimeout(90_000)
  await bosalt()
  const m = metinler(project)
  const telefon = await (await browser.newContext(contextOptions)).newPage()
  const urun = (ad) => pb.collection('urunler').getFirstListItem(pb.filter('ad = {:ad} && kategori.isletme = {:i}', { ad, i: isletme.id }))
  const [latte, filtre] = [await urun('Latte'), await urun('Filtre kahve')]
  const tukenen = await pb.collection('urunler').getFirstListItem(pb.filter(
    'kategori.isletme = {:i} && aktif = true && tukendi = false && ad != "Latte" && ad != "Filtre kahve"', { i: isletme.id }))
  geri.push([latte.id, { fiyat_kurus: latte.fiyat_kurus }], [filtre.id, { aktif: true }], [tukenen.id, { tukendi: false }])

  await telefon.goto(`/m/ornek-kafe/${masalar[0].qr_anahtari}`)
  await telefon.locator('.karsilama').click()
  await telefon.locator('.alt-cubuk').getByLabel(m.siparis.takmaAd).fill('Deniz')
  await telefon.locator('.alt-cubuk').getByRole('button', { name: m.siparis.katil }).click()
  const sepet = (n) => telefon.locator('.alt-cubuk').getByRole('button', { name: `${m.siparis.sepet} (${n})` })
  await expect(sepet(0)).toBeVisible()
  const oturum = (await pb.collection('masa_oturumlari').getFirstListItem(`masa = "${masalar[0].id}" && durum = "acik"`)).id
  const anahtar = `servo_sepet:${isletme.id}:${masalar[0].id}`
  const koy = (saatOnce) => telefon.evaluate(([k, deger]) => localStorage.setItem(k, deger), [anahtar, JSON.stringify({
    oturum, zaman: Date.now() - saatOnce * 3600_000,
    satirlar: [latte, filtre, tukenen].map((u) => ({ urun: u.id, ad: u.ad, adet: 1, not: '', secenekler: [] })),
  })])

  await koy(13)
  await telefon.reload()
  await expect(sepet(0)).toBeVisible()
  expect(await telefon.evaluate((k) => localStorage.getItem(k), anahtar)).toBeNull()

  await koy(11)
  await pb.collection('urunler').update(filtre.id, { aktif: false })
  await pb.collection('urunler').update(tukenen.id, { tukendi: true })
  await pb.collection('urunler').update(latte.id, { fiyat_kurus: 17700 })
  await telefon.reload() // aynı oturumda da geri yükleme doğrulanır
  await expect(sepet(1)).toBeVisible()
  const ileti = telefon.locator('.alt-cubuk [role=status]')
  await expect(ileti).toHaveCount(1)
  await expect(ileti).toHaveText(m.siparis.sepettenCikti.replace('{ad}', `${filtre.ad}, ${tukenen.ad}`))
  await resimci(project)(telefon, 'sepet-dogrulandi')
  await sepet(1).click()
  await expect(telefon.locator('.pencere .toplam b')).toContainText('177')
  // ayıklama süreyi yenilemez: 11 saatlik sepet 11 saatlik kalır
  const sakli = await telefon.evaluate((k) => JSON.parse(localStorage.getItem(k)), anahtar)
  expect(Date.now() - sakli.zaman).toBeGreaterThan(10.9 * 3600_000)
})

test('giriş ve davet alanlarının görünür etiketi var; geri alınamayan düğmeler ayrı görünür', async ({ browser }, { project }) => {
  test.setTimeout(90_000)
  const m = metinler(project)
  const page = await (await browser.newContext({ baseURL: project.use.baseURL, locale: project.use.locale, viewport: DAR })).newPage()
  const etiketli = async (ad) => {
    const etiket = page.locator('label > span', { hasText: ad })
    await expect(etiket).toBeVisible()
    await expect(page.locator('label').filter({ has: page.locator('span', { hasText: ad }) }).locator('input')).not.toHaveAttribute('placeholder', /./)
  }
  await page.goto('/panel')
  await etiketli(m.panel.eposta)
  await etiketli(m.panel.parola)
  await darUygun(page, 'giris')
  await resimci(project)(page, 'giris')
  await page.getByLabel(m.panel.eposta).fill('sahip@ornek-kafe.test')
  await page.getByLabel(m.panel.parola, { exact: true }).fill(process.env.SEED_PASSWORD)
  await page.getByRole('button', { name: m.panel.giris }).click()
  const bolum = (ad) => page.getByRole('navigation', { name: m.panel.bolumler }).getByRole('button', { name: ad, exact: true }).click()

  const kirmizi = (dugme) => expect(dugme).toHaveCSS('color', 'rgb(155, 28, 28)')
  await bolum(m.yonetim.menu)
  const latte = page.locator('.urun-duzen').filter({ hasText: 'Latte' }).first()
  await latte.locator('summary').first().click()
  await kirmizi(latte.getByRole('button', { name: m.yonetim.menudenKaldir }))
  await kirmizi(latte.getByRole('button', { name: m.yonetim.grupKaldir }).first())
  await expect(latte.getByRole('button', { name: m.yonetim.grupKaydet }).first()).not.toHaveCSS('color', 'rgb(155, 28, 28)')

  await bolum(m.yonetim.ayarlar)
  // anahtar iptali yalnız yazıcısı açık işletmede görünür
  await pb.collection('isletmeler').update(isletme.id, { yazici_acik: true })
  try {
    await page.reload()
    await bolum(m.yonetim.ayarlar)
    page.on('dialog', (d) => void d.accept())
    await page.getByRole('button', { name: m.yonetim.anahtarUret }).click()
    await kirmizi(page.getByRole('button', { name: m.yonetim.anahtarIptal }))
    await page.reload() // anahtar ekran görüntüsüne (depoya) girmesin
    await bolum(m.yonetim.ayarlar)
    await kirmizi(page.getByRole('button', { name: m.yonetim.anahtarIptal }))
    await resimci(project)(page, 'tehlike')
    await page.getByRole('button', { name: m.yonetim.anahtarIptal }).click()
  } finally {
    await pb.collection('isletmeler').update(isletme.id, { yazici_acik: isletme.yazici_acik })
  }

  const sahip = new PocketBase(process.env.PB_URL)
  await sahip.collection('users').authWithPassword('sahip@ornek-kafe.test', process.env.SEED_PASSWORD)
  const { anahtar } = await (await fetch(`${process.env.PB_URL}/api/servo/personel/davet`, { method: 'POST', headers: { authorization: sahip.authStore.token } })).json()
  await page.goto(`/davet/${anahtar}`)
  await etiketli(m.panel.eposta)
  await etiketli(m.davet.yeniParola)
  await darUygun(page, 'davet')
  await resimci(project)(page, 'davet')
})

test('parola: komutla verilen ilk parola değiştirilmeden panel açılmaz; garson da kendininkini değiştirir', async ({ browser }, { project }) => {
  test.setTimeout(90_000)
  await bosalt()
  const m = metinler(project)
  const p = m.panel
  const ILK = 'deneme-ilk-parola-1'
  const hesap = async (rol, zorunlu) => {
    const email = `deneme-parola-${rol}-${project.name}@ornek.test`
    const u = await pb.collection('users').create({ email, password: ILK, passwordConfirm: ILK })
    await pb.collection('personel').create({ isletme: isletme.id, kullanici: u.id, rol, durum: 'aktif', parola_zorunlu: zorunlu })
    return email
  }
  const gir = async (email, parola) => {
    const page = await (await browser.newContext({ baseURL: project.use.baseURL, locale: project.use.locale, viewport: DAR })).newPage()
    await page.goto('/panel')
    await page.getByLabel(p.eposta).fill(email)
    await page.getByLabel(p.parola, { exact: true }).fill(parola)
    await page.getByRole('button', { name: p.giris }).click()
    return page
  }
  const degistir = async (page, eski, yeni) => {
    await page.getByLabel(p.eskiParola).fill(eski)
    await page.getByLabel(p.yeniParola).fill(yeni)
    await page.getByRole('button', { name: p.parolaDegistir }).click()
  }

  const sahip = await gir(await hesap('sahip', true), ILK)
  await expect(sahip.getByText(p.parolaZorunlu)).toBeVisible()
  await expect(sahip.getByRole('region', { name: p.masalar })).toHaveCount(0)
  await darUygun(sahip, 'zorunlu parola')
  await resimci(project)(sahip, 'parola-zorunlu')
  await degistir(sahip, 'yanlis-parola', 'deneme-yeni-parola-2')
  await expect(sahip.getByRole('alert')).toHaveText(p.eskiYanlis)
  await degistir(sahip, ILK, ILK)
  await expect(sahip.getByRole('alert')).toHaveText(p.parolaAyni)
  await degistir(sahip, ILK, 'deneme-yeni-parola-2')
  await expect(sahip.getByRole('region', { name: p.masalar })).toBeVisible()

  const email = await hesap('garson', false)
  const garson = await gir(email, ILK)
  await garson.locator('summary', { hasText: p.parolaDegistir }).click()
  await degistir(garson, ILK, 'deneme-yeni-parola-3')
  await expect(garson.getByRole('status').filter({ hasText: p.parolaDegisti })).toBeVisible()
  await darUygun(garson, 'parola')
  await resimci(project)(garson, 'parola')
  await garson.reload()
  await expect(garson.getByRole('region', { name: p.masalar })).toBeVisible() // yeni oturum geçerli
  const yeniden = await gir(email, 'deneme-yeni-parola-3')
  await expect(yeniden.getByRole('region', { name: p.masalar })).toBeVisible()
})

test('parola değişirken eski anahtarla yolda olan istek yeni oturumu düşürmez', async ({ browser }, { project }) => {
  await bosalt()
  const p = metinler(project).panel
  const email = `deneme-parola-yaris-${project.name}@ornek.test`
  const u = await pb.collection('users').create({ email, password: 'deneme-ilk-parola-1', passwordConfirm: 'deneme-ilk-parola-1' })
  await pb.collection('personel').create({ isletme: isletme.id, kullanici: u.id, rol: 'garson', durum: 'aktif' })
  const page = await (await browser.newContext({ baseURL: project.use.baseURL, locale: project.use.locale, viewport: DAR })).newPage()
  await page.goto('/panel')
  await page.getByLabel(p.eposta).fill(email)
  await page.getByLabel(p.parola, { exact: true }).fill('deneme-ilk-parola-1')
  await page.getByRole('button', { name: p.giris }).click()
  const masalarBolumu = page.getByRole('region', { name: p.masalar })
  await expect(masalarBolumu).toBeVisible()

  // bir yenileme isteği yolda tutulur, parola değiştikten sonra bırakılır
  let tutulan
  await page.route(/\/api\/collections\/masalar\/records/, (r) => { if (tutulan) return r.continue(); tutulan = r })
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await expect.poll(() => !!tutulan).toBe(true)
  await page.locator('summary', { hasText: p.parolaDegistir }).click()
  await page.getByLabel(p.eskiParola).fill('deneme-ilk-parola-1')
  await page.getByLabel(p.yeniParola).fill('deneme-yeni-parola-4')
  await page.getByRole('button', { name: p.parolaDegistir }).click()
  const durum = page.getByRole('status').filter({ hasText: p.parolaDegisti })
  await expect(durum).toBeVisible()
  const gec = page.waitForResponse((r) => r.status() === 401)
  await tutulan.continue()
  await (await gec).finished()
  // SDK yanıtı işledikten sonra bakılır: yeni bir istek gidip dönebilmeli
  await page.reload()
  await expect(masalarBolumu).toBeVisible()
})

test('resim olmayan dosya anlaşılır bir mesajla reddedilir (iPhone HEIC)', async ({ browser }, { project }) => {
  const m = metinler(project)
  const sahip = await (await browser.newContext({ baseURL: project.use.baseURL, locale: project.use.locale, viewport: DAR })).newPage()
  await sahip.goto('/panel')
  await sahip.getByLabel(m.panel.eposta).fill('sahip@ornek-kafe.test')
  await sahip.getByLabel(m.panel.parola, { exact: true }).fill(process.env.SEED_PASSWORD)
  await sahip.getByRole('button', { name: m.panel.giris }).click()
  await sahip.getByRole('navigation', { name: m.panel.bolumler }).getByRole('button', { name: m.yonetim.ayarlar, exact: true }).click()
  const ayar = sahip.getByRole('form', { name: m.yonetim.ayarlar })
  const HEIC = Buffer.from('\0\0\0\x18ftypheic\0\0\0\0mif1heic', 'latin1')
  const yukle = async (name, mimeType) => {
    await ayar.getByLabel(m.yonetim.logo).setInputFiles({ name, mimeType, buffer: HEIC })
    await ayar.getByRole('button', { name: m.yonetim.ayarKaydet }).click()
  }
  await yukle('IMG_0001.heic', 'image/heic') // tarayıcı çevirmeden seçtirdiyse: yazmadan önce söylenir
  await expect(sahip.getByRole('alert')).toHaveText(m.hata.logo_dosyasi)
  await yukle('IMG_0001.jpg', 'image/jpeg') // adı yalan söylerse sunucu reddeder
  await expect(sahip.getByRole('alert')).toHaveText(m.hata.dosya_turu)
  await darUygun(sahip, 'dosya')
  await resimci(project)(sahip, 'dosya')
})
