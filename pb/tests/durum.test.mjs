// SPEC bölüm 4: durum geçişleri ve değişiklik kuralı (saf kurallar).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const { gecisUygun, musteriDegisikligi, DURUMLAR } = createRequire(import.meta.url)('../pb_hooks/siparis-kurallari.js')

test('izinli geçişler yalnızca bunlardır', () => {
  const izinli = [
    'yeni>hazirlaniyor', 'hazirlaniyor>hazir', 'hazir>teslim',
    'yeni>iptal', 'hazirlaniyor>iptal',
  ]
  for (const rol of ['garson', 'sahip']) {
    const sahipEk = rol === 'sahip' ? ['hazir>iptal', 'teslim>iptal'] : []
    for (const eski of DURUMLAR) {
      for (const yeni of DURUMLAR) {
        const g = `${eski}>${yeni}`
        assert.equal(gecisUygun(eski, yeni, rol), [...izinli, ...sahipEk].includes(g), `${rol} ${g}`)
      }
    }
  }
})

test('bilinmeyen durum ya da rol geçiş yapamaz', () => {
  assert.equal(gecisUygun('yeni', 'bitti', 'sahip'), false)
  assert.equal(gecisUygun('yeni', 'hazirlaniyor', 'musteri'), false)
  assert.equal(gecisUygun(undefined, 'iptal', 'sahip'), false)
})

test('yalnız fişle: tek ek geçiş hazırlanıyor → teslim; gerisi aynı', () => {
  for (const rol of ['garson', 'sahip']) {
    for (const eski of DURUMLAR) {
      for (const yeni of DURUMLAR) {
        const ek = eski === 'hazirlaniyor' && yeni === 'teslim'
        assert.equal(gecisUygun(eski, yeni, rol, true), ek || gecisUygun(eski, yeni, rol), `${rol} ${eski}>${yeni}`)
      }
    }
  }
  assert.equal(gecisUygun('hazirlaniyor', 'teslim', 'musteri', true), false)
})

test('müşteri: "yeni" serbest, "hazırlanıyor" istek, sonrası yok; tek bekleyen istek', () => {
  assert.equal(musteriDegisikligi('yeni', false), 'uygula')
  assert.equal(musteriDegisikligi('hazirlaniyor', false), 'istek')
  assert.equal(musteriDegisikligi('hazirlaniyor', true), null)
  for (const d of ['hazir', 'teslim', 'iptal']) assert.equal(musteriDegisikligi(d, false), null, d)
})
