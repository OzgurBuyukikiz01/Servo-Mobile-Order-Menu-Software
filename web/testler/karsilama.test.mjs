import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { karsilamaGerekli, PENCERE } from '../src/karsilama-suresi.ts'
import { TEMA } from '../src/renk.ts'

test('3 saatlik pencere', () => {
  const kayit = (an) => JSON.stringify({ an, renk: '#8a3b2a' })
  assert.equal(karsilamaGerekli(null, 0), true)
  assert.equal(karsilamaGerekli('bozuk', 0), true)
  assert.equal(karsilamaGerekli(kayit(1000), 1000 + PENCERE - 1), false)
  assert.equal(karsilamaGerekli(kayit(1000), 1000 + PENCERE), true)
  assert.equal(karsilamaGerekli(kayit(5000), 1000), true) // saati geri alınmış telefon
})

test('index.html ön boyaması zemin rengiyle ve aynı süreyle', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
  assert.ok(html.includes(`html { background: ${TEMA.zemin}; }`))
  assert.ok(html.includes(String(PENCERE)))
})
