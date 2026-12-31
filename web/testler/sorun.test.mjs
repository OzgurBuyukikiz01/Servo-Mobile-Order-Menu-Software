// "Sorun bildir" bağlantısı: yalnız sürüm ve tarayıcı; alanlar issue formuyla aynı.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { test } from 'node:test'

// Vite'ın adlı JSON içe aktarımı düz node'da yoktur
registerHooks({
  load(url, baglam, sonraki) {
    if (!url.endsWith('/package.json')) return sonraki(url, baglam)
    const { version } = JSON.parse(readFileSync(new URL(url), 'utf8'))
    return { format: 'module', shortCircuit: true, source: `export const version = ${JSON.stringify(version)}` }
  },
})
const { SURUM, sorunAdresi } = await import('../src/panel/sorun.ts')

test('adres yalnız şablon, sürüm ve tarayıcı taşır', () => {
  const a = new URL(sorunAdresi('Deneme/1.0 (a&b=c)'))
  assert.equal(a.hostname, 'github.com')
  assert.deepEqual([...a.searchParams], [['template', 'hata.yml'], ['surum', SURUM], ['tarayici', 'Deneme/1.0 (a&b=c)']])
  assert.equal(SURUM, JSON.parse(readFileSync('package.json', 'utf8')).version)
})

test('formda bu alanlar var; bağlantı sitenin adresini yönlendirenle de sızdırmaz', () => {
  const form = readFileSync('.github/ISSUE_TEMPLATE/hata.yml', 'utf8')
  for (const alan of ['surum', 'tarayici']) assert.match(form, new RegExp(`id: ${alan}\\n`))
  assert.match(readFileSync('web/src/panel/Yonetim.tsx', 'utf8'), /sorunAdresi\(navigator\.userAgent\)\} target="_blank" rel="noopener noreferrer"/)
})
