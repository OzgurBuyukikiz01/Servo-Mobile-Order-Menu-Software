// Elle yazılan tutar kuruşa çevrilir; ondalıklı sayı kullanılmaz.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { kurusOku, kurusYaz } from '../src/para.ts'

test('tutar metni kuruş tam sayıya çevrilir', () => {
  for (const [metin, dil, kurus] of [
    ['150', 'tr', 15000], ['45,5', 'tr', 4550], ['45.50', 'tr', 4550], ['45.50', 'en', 4550], ['45,50', 'en', 4550],
    [' 0,07 ', 'tr', 7], ['1.250,00', 'tr', 125000], ['1,250.00', 'en', 125000], ['1.250', 'tr', 125000], ['1,250', 'en', 125000],
    ['19,99', 'tr', 1999], ['1.005', 'tr', 100500],
  ]) assert.equal(kurusOku(metin, dil), kurus, `${metin} (${dil})`)
})

test('belirsiz ya da tutar olmayan metin reddedilir', () => {
  for (const [metin, dil] of [
    ['', 'tr'], ['abc', 'tr'], ['-5', 'tr'], ['1e3', 'en'], ['12,345', 'tr'], ['12.345', 'en'], ['1,250.00', 'tr'],
    ['1.250,00', 'en'], ['1,2,3', 'tr'], ['5,', 'tr'], ['100000000', 'tr'],
  ]) assert.equal(kurusOku(metin, dil), null, `${metin} (${dil})`)
})

test('kuruş, yazı alanına geri okunacak biçimde yazılır', () => {
  assert.equal(kurusYaz(4550, 'tr'), '45,50')
  assert.equal(kurusYaz(7, 'en'), '0.07')
  for (const k of [1, 99, 100, 4286, 125000, 999999]) for (const dil of ['tr', 'en']) assert.equal(kurusOku(kurusYaz(k, dil), dil), k)
})
