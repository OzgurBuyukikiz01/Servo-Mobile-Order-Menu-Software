// Aşama sonu denemesi: iPhone (WebKit) ve Android (Chromium). Başka tarayıcı eklenmez.
// Deneme her zaman kendi sunucularını, boş veriyle ve rastgele parolayla açar (web/denemeler/sunucu.mjs);
// geliştirme sunucusuna, onun verisine ve cikti/ klasörüne dokunmaz.
import { defineConfig, devices } from '@playwright/test'
import { randomBytes } from 'node:crypto'

const PB = 'http://127.0.0.1:8190'
const WEB_PORT = '5273'
const WEB = `http://localhost:${WEB_PORT}`
// bu dosya her işçi sürecinde yeniden yüklenir: parola ilk süreçte üretilir, çevreyle aktarılır
process.env.SERVO_DENEME_PAROLA ??= `p${randomBytes(18).toString('base64url')}` // baştaki "-" komut satırında seçenek sanılır
Object.assign(process.env, {
  PB_URL: PB,
  SERVO_API: PB,
  SERVO_WEB_PORT: WEB_PORT,
  PB_SUPERUSER_EMAIL: 'deneme@ornek.test',
  PB_SUPERUSER_PASSWORD: process.env.SERVO_DENEME_PAROLA,
  SEED_PASSWORD: process.env.SERVO_DENEME_PAROLA,
  SERVO_CIKTI: 'test-results/cikti',
  // asistan: sahte model (sunucu.mjs) ve kendi servisi; assistant/.env'deki gerçek model kullanılmaz
  ASISTAN_SERVIS: 'http://127.0.0.1:8195',
  ASISTAN_ADRES: 'http://127.0.0.1:8192/v1',
  ASISTAN_ANAHTAR: '',
  ASISTAN_EK_GOVDE: '',
  ASISTAN_MODEL: 'sahte-model',
  ASISTAN_GIZLI: 'deneme-gizli-anahtari-0123456789',
  ASISTAN_ZAMAN_ASIMI: '5',
  ASISTAN_ACIK: '1',
})

export default defineConfig({
  testDir: 'web/denemeler',
  workers: 1, // denemeler aynı örnek veriyi değiştirir
  use: { baseURL: WEB },
  projects: [
    { name: 'iphone', use: { ...devices['iPhone 15'], locale: 'tr-TR' } },
    { name: 'android', use: { ...devices['Pixel 7'], locale: 'en-US' } },
  ],
  webServer: { command: 'node web/denemeler/sunucu.mjs', url: WEB, reuseExistingServer: false },
})
