// Aşama 4 ana akışı: sahip davet eder ve onaylar, menüyü ve fiyatı değiştirir, özet ve ayarlar.
import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import PocketBase from 'pocketbase'
import { DAR, darUygun } from './dar.mjs'

const KATEGORI = 'Deneme Mutfağı'
const URUN = 'Deneme Çorbası'
const FOTO = {
  name: 'tatil fotoğrafım.png', mimeType: 'image/png',
  buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64'),
}
let pb, isletme, adres

test.beforeAll(async () => {
  process.loadEnvFile('.env')
  pb = new PocketBase(process.env.PB_URL)
  await pb.collection('_superusers').authWithPassword(process.env.PB_SUPERUSER_EMAIL, process.env.PB_SUPERUSER_PASSWORD)
  isletme = await pb.collection('isletmeler').getFirstListItem('kisa_ad = "ornek-kafe"')
  const masa = await pb.collection('masalar').getFirstListItem(`isletme = "${isletme.id}" && ad = "5"`)
  adres = `/m/ornek-kafe/${masa.qr_anahtari}`
})

// denemede açılan hesap, ürün ve kategori silinir; ayarlar eski hâline döner
test.afterEach(async ({ browser }) => {
  for (const c of browser.contexts()) await c.close()
  for (const u of await pb.collection('users').getFullList({ filter: 'email ~ "deneme-garson"' })) await pb.collection('users').delete(u.id)
  for (const [tablo, ad] of [['urunler', URUN], ['kategoriler', KATEGORI]]) {
    for (const r of await pb.collection(tablo).getFullList({ filter: `isletme = "${isletme.id}" && ad = "${ad}"` })) await pb.collection(tablo).delete(r.id)
  }
  await pb.collection('isletmeler').update(isletme.id, { renk: isletme.renk, logo: isletme.logo || null })
})

test('davet ve onay, menü ve fiyat düzenleme, özet, ayarlar; dar ekran', async ({ browser, contextOptions }, { project }) => {
  test.setTimeout(120_000)
  const m = JSON.parse(readFileSync(`web/src/locales/${project.name === 'iphone' ? 'tr' : 'en'}.json`, 'utf8'))
  const y = m.yonetim
  const resim = (page, ad) => page.screenshot({ path: `docs/denemeler/asama4-${project.name}-${ad}.png`, scale: 'css', fullPage: true })
  const ekran = async () => {
    const page = await (await browser.newContext({ baseURL: project.use.baseURL, locale: project.use.locale, viewport: DAR })).newPage()
    page.on('dialog', (d) => d.accept())
    return page
  }
  const gir = async (page, eposta, parola) => {
    await page.goto('/panel')
    await page.getByLabel(m.panel.eposta).fill(eposta)
    await page.getByLabel(m.panel.parola).fill(parola)
    await page.getByRole('button', { name: m.panel.giris }).click()
  }

  const sahip = await ekran()
  await gir(sahip, 'sahip@ornek-kafe.test', process.env.SEED_PASSWORD)
  const bolum = (ad) => sahip.getByRole('navigation', { name: m.panel.bolumler }).getByRole('button', { name: ad, exact: true })

  // davet → başvuru → onaysız görünmez → onay → garson girer
  await bolum(y.ekip).click()
  await sahip.getByRole('button', { name: y.davetOlustur }).click()
  const baglanti = await sahip.locator('.baglanti').textContent()
  expect(await sahip.locator('.baglanti').evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true)
  await sahip.getByRole('button', { name: y.kopyala }).click()
  await expect(sahip.getByText(y.kopyalandi)).toBeVisible()
  const eposta = `deneme-garson-${project.name}@ornek.test`
  const parola = 'deneme-parolasi-123'
  const aday = await ekran()
  await aday.goto(new URL(baglanti).pathname)
  await expect(aday.getByRole('heading', { level: 1 })).toHaveText(isletme.ad)
  await aday.getByLabel(m.panel.eposta).fill(eposta)
  await aday.getByLabel(m.davet.yeniParola).fill(parola)
  await darUygun(aday, 'davet')
  await resim(aday, 'davet')
  await aday.getByRole('button', { name: m.davet.katil }).click()
  await expect(aday.getByRole('status')).toHaveText(m.davet.bekle)
  await gir(aday, eposta, parola)
  await expect(aday.getByRole('alert')).toHaveText(m.panel.yetkiYok)

  // başvuru sahibin açık ekranına kendiliğinden düşer
  const uye = sahip.getByRole('listitem', { name: eposta })
  await expect(uye).toContainText(y.durumlar.bekliyor, { timeout: 8000 })
  await darUygun(sahip, 'ekip')
  await resim(sahip, 'ekip')
  await uye.getByRole('button', { name: m.panel.onayla }).click()
  await expect(uye).toContainText(y.durumlar.aktif)
  await aday.reload()
  await expect(aday.getByRole('region', { name: m.panel.masalar })).toBeVisible()
  await expect(aday.getByRole('navigation', { name: m.panel.bolumler })).toHaveCount(0)
  await aday.goto(new URL(baglanti).pathname)
  await expect(aday.getByRole('alert')).toHaveText(m.davet.gecersiz)

  // menü: kategori, ürün, seçenek; fiyat değişikliği müşteriye yansır
  await bolum(y.menu).click()
  const yeniKategori = sahip.getByRole('form', { name: y.kategoriEkle })
  await yeniKategori.getByLabel(y.kategoriAdi, { exact: true }).fill(KATEGORI)
  await yeniKategori.locator('summary', { hasText: y.digerDiller }).click()
  await yeniKategori.getByLabel(`${y.kategoriAdi} (EN)`).fill('Trial kitchen')
  await yeniKategori.getByRole('button', { name: y.kategoriEkle }).click()
  const kategori = sahip.getByRole('region', { name: KATEGORI })
  await kategori.locator('summary', { hasText: y.urunEkle }).click()
  const yeni = kategori.getByRole('form', { name: y.urunEkle })
  await yeni.getByLabel(y.ad, { exact: true }).fill(URUN)
  await yeni.getByLabel(y.fiyat).fill('99,90')
  await yeni.locator('summary', { hasText: y.digerDiller }).click()
  await yeni.getByLabel(`${y.ad} (EN)`).fill('Trial soup')
  // alerjenler kapalı bölümde durur
  await expect(yeni.getByRole('checkbox', { name: m.alerjenler.gluten })).toBeHidden()
  await yeni.locator('summary', { hasText: m.alerjen }).click()
  await yeni.getByRole('checkbox', { name: m.alerjenler.gluten }).check()
  // yanlış dosya kayıt yazılmadan reddedilir; doğru fotoğraf yüklenir
  await yeni.getByLabel(y.fotograf).setInputFiles({ name: 'x.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg/>') })
  await yeni.getByRole('button', { name: y.urunEkle }).click()
  await expect(sahip.getByRole('alert')).toHaveText(m.hata.foto_dosyasi)
  await yeni.getByLabel(y.fotograf).setInputFiles(FOTO)
  await expect(yeni.getByText(FOTO.name)).toBeVisible()
  await yeni.getByRole('button', { name: y.urunEkle }).click()
  await expect(sahip.getByRole('status')).toHaveText(y.kaydedildi.replace('{ad}', URUN))
  await expect(sahip.getByRole('status')).toHaveText('', { timeout: 6000 })
  const [kayitli] = await pb.collection('urunler').getFullList({ filter: `isletme = "${isletme.id}" && ad = "${URUN}"` })
  expect(kayitli.fotograf).toMatch(/^[A-Za-z0-9]{32}\.png$/)
  const urun = kategori.locator('.urun-duzen').filter({ hasText: URUN })
  await expect(urun.locator('summary').first()).toContainText(/99[.,]90/)
  await urun.locator('summary').first().click()

  const grup = urun.getByRole('form', { name: `${URUN}: ${y.grupEkle}` })
  await grup.getByLabel(y.grupAdi).fill('Boy')
  await grup.getByRole('button', { name: y.grupEkle }).click()
  const boy = urun.getByRole('form', { name: 'Boy', exact: true })
  const yeniSecenek = boy.getByRole('group', { name: `Boy: ${y.yeniSecenek}` })
  await yeniSecenek.getByLabel(y.yeniSecenek, { exact: true }).fill('Büyük')
  await yeniSecenek.getByLabel(y.fiyatFarki).fill('20')
  await boy.getByRole('button', { name: y.grupKaydet }).click()
  const buyuk = boy.getByRole('group', { name: 'Boy: Büyük' })
  await expect(buyuk).toBeVisible()

  const duzen = urun.getByRole('form', { name: URUN, exact: true })
  await duzen.getByLabel(y.fiyat).fill('abc')
  await duzen.getByRole('button', { name: y.urunKaydet }).click()
  await expect(sahip.getByRole('alert')).toHaveText(m.hata.fiyat)
  await duzen.getByLabel(y.fiyat).fill('110')
  await duzen.getByRole('button', { name: y.urunKaydet }).click()
  await expect(urun.locator('summary').first()).toContainText('110')
  await darUygun(sahip, 'menü')
  await resim(sahip, 'menu')

  const musteri = await (await browser.newContext(contextOptions)).newPage()
  await musteri.goto(adres)
  await musteri.locator('.karsilama').click()
  const kart = musteri.locator('.urun').filter({ has: musteri.getByRole('heading', { name: project.name === 'iphone' ? URUN : 'Trial soup' }) })
  await musteri.getByRole('button', { name: project.name === 'iphone' ? KATEGORI : 'Trial kitchen' }).click()
  await expect(kart).toContainText('110')

  // kaldırılan seçenek müşteride görünmez
  await expect(kart).toContainText('Büyük')
  await buyuk.getByRole('button', { name: y.kaldir }).click()
  await expect(buyuk).toHaveCount(0)
  await musteri.reload()
  await musteri.getByRole('button', { name: project.name === 'iphone' ? KATEGORI : 'Trial kitchen' }).click()
  await expect(kart).not.toContainText('Büyük')

  await bolum(y.ozet).click()
  await expect(sahip.getByRole('listitem', { name: y.sonYediGun })).toBeVisible()
  await darUygun(sahip, 'özet')
  await resim(sahip, 'ozet')

  await bolum(y.ayarlar).click()
  const ayar = sahip.getByRole('form', { name: y.ayarlar })
  await ayar.getByRole('button', { name: '#7a2e2e' }).click()
  await expect(ayar.getByLabel(y.renkKodu)).toHaveValue('#7a2e2e')
  await ayar.getByLabel(y.logo).setInputFiles(FOTO)
  await ayar.getByRole('button', { name: y.ayarKaydet }).click()
  await expect(sahip.getByRole('status')).toHaveText(y.kaydedildi.replace('{ad}', y.ayarlar))
  expect((await pb.collection('isletmeler').getOne(isletme.id)).logo).toMatch(/^[A-Za-z0-9]{32}\.png$/)
  expect((await pb.collection('isletmeler').getOne(isletme.id)).renk).toBe('#7a2e2e')
  await darUygun(sahip, 'ayarlar')
  await resim(sahip, 'ayarlar')
})
