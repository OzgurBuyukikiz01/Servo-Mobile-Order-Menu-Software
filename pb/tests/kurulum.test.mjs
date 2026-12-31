// Kurulum: eksik ayarda anlaşılır hata, örnek dosyalarda parola yok, compose sürümleri sabit.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { parseEnv } from 'node:util'
import { ortamKur } from './ortam.mjs'

const oku = (yol) => readFileSync(new URL(`../../${yol}`, import.meta.url), 'utf8')
const calistir = (betik, env) => spawnSync(process.execPath, [`pb/${betik}`], { encoding: 'utf8', env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, ...env } })

test('zorunlu ayar eksikse ya da parola kısaysa betikler adını söyleyip durur', () => {
  const kimlik = { PB_SUPERUSER_EMAIL: 'a@ornek.test', PB_SUPERUSER_PASSWORD: 'yeterince-uzun-parola' }
  for (const [betik, env, beklenen] of [
    ['superuser.mjs', {}, /eksik ayar: PB_SUPERUSER_EMAIL, PB_SUPERUSER_PASSWORD/],
    ['superuser.mjs', { ...kimlik, PB_SUPERUSER_PASSWORD: 'kisa' }, /en az 10 karakter/],
    ['seed.mjs', kimlik, /eksik ayar: SEED_PASSWORD/],
    ['seed.mjs', { ...kimlik, SEED_PASSWORD: 'uzun-parola', PB_URL: 'http://127.0.0.1:9' }, /ulaşılamadı/],
  ]) {
    const r = calistir(betik, env)
    assert.equal(r.status, 1, betik)
    assert.match(r.stderr, beklenen)
    assert.doesNotMatch(r.stderr, /at .*\.mjs|yeterince-uzun-parola/, 'yığın izi ve parola yazılmaz')
  }
})

test('örnek ayar dosyalarında parola, anahtar ve kimlik boştur; her ayarın üstünde açıklama var', () => {
  for (const yol of ['.env.example', 'assistant/.env.example']) {
    const ayarlar = parseEnv(oku(yol))
    for (const ad of Object.keys(ayarlar).filter((a) => /PASSWORD|EMAIL|ANAHTAR|GIZLI|MODEL/.test(a))) assert.equal(ayarlar[ad], '', ad)
    const satirlar = oku(yol).split('\n')
    satirlar.forEach((s, i) => { if (/^[A-Z_]+=/.test(s)) assert.match(satirlar[i - 1], /^# /, s) })
  }
})

test('örnek veri tam adresleri ve giriş e-postalarını yazar, parolayı yazmaz; sonradan değişen SEED_PASSWORD hesabı değiştirmez', async (t) => {
  const o = await ortamKur()
  t.after(() => o.kapat())
  const seed = (parola, ek) => {
    const r = calistir('seed.mjs', { PB_URL: o.url, PB_SUPERUSER_EMAIL: 'test@ornek.test', PB_SUPERUSER_PASSWORD: 'test-parolasi-123', SEED_PASSWORD: parola, ...ek })
    assert.equal(r.status, 0, r.stderr)
    assert.ok(!(r.stdout + r.stderr).includes(parola), 'parola yazılmaz')
    return r.stdout
  }
  const ilk = seed('ilk-ornek-parola')
  assert.equal(ilk.match(new RegExp(`${o.url}/m/ornek-kafe/\\S+`, 'g')).length, 6)
  for (const s of [`${o.url}/panel`, 'sahip@ornek-kafe.test', 'garson@ornek-kafe.test', 'sahip@deneme-lokantasi.test', "SEED_PASSWORD", 'bilgisayarın ağ adresini']) assert.ok(ilk.includes(s), s)

  const ikinci = seed('ikinci-ornek-parola', { SERVO_ADRES: 'https://menu.ornek.test/' })
  assert.match(ikinci, /https:\/\/menu\.ornek\.test\/m\/ornek-kafe\//)
  assert.ok(!ikinci.includes('bilgisayarın ağ adresini'), 'adres yerel değilse uyarı yok')
  const giris = async (password) => (await o.api('POST', 'users/auth-with-password', { body: { identity: 'sahip@ornek-kafe.test', password } })).status
  assert.deepEqual([await giris('ilk-ornek-parola'), await giris('ikinci-ornek-parola')], [200, 400])
})

test('compose yerelde derlenen imajları internetten aramaz', () => {
  const compose = oku('compose.yaml')
  assert.equal(compose.match(/^ {4}build: /gm).length, compose.match(/^ {4}pull_policy: build\b/gm)?.length)
})

test('imaj sürümleri sabit; paket sürümü compose ve CHANGELOG ile aynı', () => {
  const { version } = JSON.parse(oku('package.json'))
  for (const ad of ['servo', 'servo-asistan']) assert.ok(oku('compose.yaml').includes(`image: ${ad}:${version}\n`), ad)
  assert.equal(oku('CHANGELOG.md').match(/^## (\S+)/m)[1], version)
  for (const yol of ['Dockerfile', 'assistant/Dockerfile']) {
    for (const [, imaj] of oku(yol).matchAll(/^FROM (\S+)/gm)) assert.match(imaj, /:\d+\.\d+\.\d+-/, imaj)
  }
})
