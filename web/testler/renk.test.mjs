// SPEC "Görsel kimlik" renk kuralı: işletme hangi rengi seçerse seçsin yazı okunur kalır.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { TEMA, kontrast, vurgu } from '../src/renk.ts'

test('WCAG kontrast oranı bilinen değerleri verir', () => {
  assert.equal(kontrast('#ffffff', '#000000').toFixed(1), '21.0')
  assert.equal(kontrast('#777777', '#ffffff').toFixed(2), '4.48')
})

test('yeterince koyu renk olduğu gibi kalır', () => {
  assert.deepEqual(vurgu('#8a3b2a'), { dolgu: '#8a3b2a', ustu: '#ffffff', yazi: '#8a3b2a', kenar: '#8a3b2a' })
})

test('açık renkte dolgu aynı kalır; başlık koyulaşır, düğmeye kenar gelir', () => {
  const v = vurgu('#f2c200')
  assert.equal(v.dolgu, '#f2c200')
  assert.equal(v.ustu, '#000000')
  assert.notEqual(v.yazi, '#f2c200')
  assert.ok(kontrast(v.yazi, TEMA.zemin) >= 4.5)
  assert.equal(v.kenar, TEMA.metin)
})

test('renk verilmemişse ya da bozuksa metin rengi kullanılır', () => {
  for (const renk of ['', undefined, 'kirmizi', '#fff']) assert.equal(vurgu(renk).dolgu, TEMA.metin, String(renk))
})

test('her renkte dolgu üstü ve başlık yazısı en az 4,5:1', () => {
  for (let r = 0; r < 256; r += 17) for (let g = 0; g < 256; g += 17) for (let b = 0; b < 256; b += 17) {
    const renk = '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')
    const v = vurgu(renk)
    assert.ok(kontrast(v.ustu, v.dolgu) >= 4.5, `${renk} dolgu üstü`)
    assert.ok(kontrast(v.yazi, TEMA.zemin) >= 4.5, `${renk} başlık`)
  }
})

test('sabit yazı renkleri zemin ve yüzeyde en az 4,5:1', () => {
  for (const yazi of [TEMA.metin, TEMA.soluk]) for (const zemin of [TEMA.zemin, TEMA.yuzey]) {
    assert.ok(kontrast(yazi, zemin) >= 4.5, `${yazi} / ${zemin}`)
  }
})
