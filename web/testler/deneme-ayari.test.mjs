// Aşama sonu denemesi geliştirme sunucusuna (8090/5173) ve cikti/ klasörüne dokunamaz.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import ayar from '../../playwright.config.mjs'

test('deneme kendi sunucularını açar; açık bir sunucuya bağlanmaz', () => {
  const sunucular = [ayar.webServer].flat()
  assert.ok(sunucular.length && sunucular.every((s) => s.reuseExistingServer === false))
  for (const adres of [ayar.use.baseURL, process.env.PB_URL, process.env.SERVO_API, ...sunucular.map((s) => s.url)]) {
    assert.ok(adres && !/:(8090|5173)\b/.test(adres), String(adres))
  }
})

test('deneme kimlikleri rastgele: .env değerleri başka sunucuda denenmez', () => {
  assert.equal(process.env.PB_SUPERUSER_PASSWORD, process.env.SERVO_DENEME_PAROLA)
  assert.equal(process.env.SEED_PASSWORD, process.env.SERVO_DENEME_PAROLA)
  assert.ok(process.env.SERVO_DENEME_PAROLA.length >= 20)
})

test('deneme QR sayfası ayrı klasöre yazılır; denemelerde sabit sunucu adresi yok', () => {
  assert.match(process.env.SERVO_CIKTI, /^test-results/)
  for (const ad of readdirSync('web/denemeler')) {
    const kod = readFileSync(`web/denemeler/${ad}`, 'utf8')
    assert.ok(!/8090|5173|['"`]cikti\//.test(kod), ad)
  }
})
