// Yönetici komutları (SPEC 2): işletme açma, sahip atama, pasife alma, AR anahtarı.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { after, before, test } from 'node:test'
import { ortamKur } from './ortam.mjs'

let o
before(async () => { o = await ortamKur() })
after(() => o.kapat())

const komut = (...args) => spawnSync(process.execPath, ['pb/yonetici.mjs', ...args], {
  encoding: 'utf8',
  env: { ...process.env, PB_URL: o.url, PB_SUPERUSER_EMAIL: 'test@ornek.test', PB_SUPERUSER_PASSWORD: 'test-parolasi-123' },
})
const oldu = (...args) => { const r = komut(...args); assert.equal(r.status, 0, r.stderr); return r.stdout }
const olmadi = (...args) => assert.notEqual(komut(...args).status, 0, args.join(' '))
const liste = async (tablo, filtre) =>
  (await o.api('GET', `${tablo}/records?perPage=200&filter=${encodeURIComponent(filtre)}`, { token: o.admin })).body.items
const isletme = async () => (await liste('isletmeler', 'kisa_ad="yeni-kafe"'))[0]

test('işletme kapalı açılır, masaları gizli anahtarla gelir; aynı kısa ad ve bozuk girdi reddedilir', async () => {
  oldu('isletme', 'ekle', 'yeni-kafe', 'Yeni Kafe', '4')
  const i = await isletme()
  assert.deepEqual([i.ad, i.aktif, i.ar_acik, i.diller], ['Yeni Kafe', false, false, ['tr', 'en']])
  assert.deepEqual((await liste('masalar', `isletme="${i.id}"`)).map((m) => m.ad).sort(), ['1', '2', '3', '4'])
  olmadi('isletme', 'ekle', 'yeni-kafe', 'Başka', '2')
  olmadi('isletme', 'ekle', 'Büyük Harf', 'Başka', '2')
  olmadi('isletme', 'ekle', 'digeri', 'Başka', '0')
  assert.equal((await liste('isletmeler', 'ad="Başka"')).length, 0)
})

test('aç, kapat ve AR yalnız adı verilen işletmeyi değiştirir', async () => {
  const onceA = await o.oku('isletmeler', o.A.isletme.id)
  oldu('isletme', 'ac', 'yeni-kafe')
  assert.equal((await isletme()).aktif, true)
  oldu('ar', 'yeni-kafe', 'ac')
  assert.equal((await isletme()).ar_acik, true)
  oldu('ar', 'yeni-kafe', 'kapat')
  oldu('yazici', 'yeni-kafe', 'ac')
  assert.equal((await isletme()).yazici_acik, true)
  oldu('yazici', 'yeni-kafe', 'kapat')
  assert.equal((await isletme()).yazici_acik, false)
  olmadi('yazici', 'yeni-kafe', 'belki')
  const asistan = async () => (await o.api('GET', `isletmeler/records?filter=${encodeURIComponent('kisa_ad="yeni-kafe"')}`, { token: o.admin })).body.items[0].asistan_acik
  assert.equal(await asistan(), false, 'varsayılan kapalı')
  oldu('asistan', 'yeni-kafe', 'ac')
  assert.equal(await asistan(), true)
  oldu('asistan', 'yeni-kafe', 'kapat')
  assert.equal(await asistan(), false)
  olmadi('asistan', 'yeni-kafe', 'belki')
  oldu('isletme', 'kapat', 'yeni-kafe')
  assert.deepEqual([(await isletme()).aktif, (await isletme()).ar_acik], [false, false])
  olmadi('ar', 'yeni-kafe', 'belki')
  olmadi('ar', 'olmayan', 'ac')
  assert.deepEqual(await o.oku('isletmeler', o.A.isletme.id), onceA)
})

test('sahip atanır, parolası bir kez yazılır ve giriş yapar; var olan e-posta reddedilir; pasife alınır', async () => {
  oldu('isletme', 'ac', 'yeni-kafe')
  const cikti = oldu('sahip', 'yeni-kafe', 'patron@ornek.test')
  const parola = /^Parola: (\S{16,})$/m.exec(cikti)?.[1]
  assert.ok(parola, cikti)
  const giris = await o.api('POST', 'users/auth-with-password', { body: { identity: 'patron@ornek.test', password: parola } })
  assert.equal(giris.status, 200)
  const i = await isletme()
  assert.deepEqual((await liste('personel', `isletme="${i.id}"`)).map((p) => [p.rol, p.durum]), [['sahip', 'aktif']])
  // komutla verilen ilk parola ilk girişte değiştirilir
  assert.equal((await liste('personel', `isletme="${i.id}"`))[0].parola_zorunlu, true)
  assert.equal(giris.status, 200)
  assert.equal((await o.api('GET', 'masalar/records', { token: giris.body.token })).status, 403)
  await o.api('PATCH', `personel/records/${(await liste('personel', `isletme="${i.id}"`))[0].id}`, { token: o.admin, body: { parola_zorunlu: false } })
  const gorulen = (await o.api('GET', 'masalar/records', { token: giris.body.token })).body.items
  assert.ok(gorulen.length === 4 && gorulen.every((m) => m.isletme !== o.A.isletme.id))
  olmadi('sahip', 'yeni-kafe', 'patron@ornek.test')
  olmadi('sahip', 'yeni-kafe', 'sahip-a@ornek.test')
  // başka işletmenin personeli bu işletmenin komutuyla değiştirilemez
  olmadi('personel', 'yeni-kafe', 'sahip-a@ornek.test', 'pasif')
  assert.equal((await o.oku('personel', o.A.sahip.personel.id)).durum, 'aktif')
  oldu('personel', 'yeni-kafe', 'patron@ornek.test', 'pasif')
  assert.deepEqual((await o.api('GET', 'masalar/records', { token: giris.body.token })).body.items, [])
  oldu('personel', 'yeni-kafe', 'patron@ornek.test', 'aktif')
})

test('parola sıfırlama: geçici parola bir kez yazılır, eskisi ve oturumlar düşer, ilk girişte değiştirilir', async () => {
  const gir = (identity, password) => o.api('POST', 'users/auth-with-password', { body: { identity, password } })
  const email = 'garson-a@ornek.test'
  const once = await gir(email, 'test-parolasi-123')
  assert.equal(once.status, 200)
  const cikti = oldu('parola', 'kafe-a', email)
  const parola = /^Parola: (\S{16,})$/m.exec(cikti)?.[1]
  assert.ok(parola, cikti)
  assert.equal((await gir(email, 'test-parolasi-123')).status, 400, 'eski parola')
  assert.equal((await o.api('POST', 'users/auth-refresh', { token: once.body.token })).status, 401, 'eski oturum')
  const giris = await gir(email, parola)
  assert.equal(giris.status, 200)
  assert.equal((await o.oku('personel', o.A.garson.personel.id)).parola_zorunlu, true)
  assert.equal((await o.api('GET', 'masalar/records', { token: giris.body.token })).status, 403)
})

test('parola sıfırlama: başka işletmenin kullanıcısı ve olmayan e-posta reddedilir, hiçbir şey değişmez', async () => {
  const onceki = await o.oku('personel', o.B.garson.personel.id)
  olmadi('parola', 'kafe-a', 'garson-b@ornek.test')
  olmadi('parola', 'kafe-a', 'yok@ornek.test')
  olmadi('parola', 'olmayan', 'garson-b@ornek.test')
  olmadi('parola', 'kafe-a')
  assert.deepEqual(await o.oku('personel', o.B.garson.personel.id), onceki)
  assert.equal((await o.api('POST', 'users/auth-with-password', { body: { identity: 'garson-b@ornek.test', password: 'test-parolasi-123' } })).status, 200)
})
