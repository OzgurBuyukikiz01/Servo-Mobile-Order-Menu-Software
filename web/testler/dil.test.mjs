import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import test from 'node:test'
import { dilSec } from '../src/dil.ts'

const arayuz = ['en', 'ru', 'tr']

test('telefonun ilk desteklenen dili; işletmenin sunmadığı dil seçilmez', () => {
  assert.equal(dilSec(arayuz, ['tr', 'en'], ['ru-RU', 'tr-TR']).dil, 'tr')
  assert.deepEqual(dilSec(arayuz, ['tr', 'en'], []).secenekler, ['en', 'tr'])
})

test('hiçbiri yoksa İngilizce, o da sunulmuyorsa Türkçe', () => {
  assert.equal(dilSec(arayuz, ['tr', 'en'], ['de-DE']).dil, 'en')
  assert.equal(dilSec(arayuz, ['tr', 'ru'], ['de-DE']).dil, 'tr')
})

test('elle seçim telefondan önce gelir; sunulmayan seçim yok sayılır', () => {
  assert.equal(dilSec(arayuz, ['tr', 'en'], ['tr-TR'], 'en').dil, 'en')
  assert.equal(dilSec(arayuz, ['tr', 'en'], ['tr-TR'], 'ru').dil, 'tr')
})

test('her arayüz dilinin bayrağı ve aynı metin anahtarları var', () => {
  const klasor = new URL('../src/locales/', import.meta.url)
  // iç içe anahtarlar da; boş cümle havuzu boş balon demektir
  const yollar = (v, on = '') => {
    if (Array.isArray(v)) return v.length ? [on] : [on + ' (boş)']
    return typeof v === 'object' ? Object.entries(v).flatMap(([k, a]) => yollar(a, `${on}.${k}`)) : [on]
  }
  const anahtarlar = (d) => yollar(JSON.parse(readFileSync(new URL(d, klasor), 'utf8'))).sort()
  for (const dosya of readdirSync(klasor).filter((d) => d.endsWith('.json'))) {
    assert.ok(existsSync(new URL(dosya.replace('.json', '.svg'), klasor)), `${dosya}: bayrak yok`)
    assert.deepEqual(anahtarlar(dosya), anahtarlar('tr.json'), dosya)
  }
})

test('asistanın hazır cümleleri iki dilde de dolu ve birbirinden farklı', () => {
  const [tr, en] = ['tr', 'en'].map((d) => JSON.parse(readFileSync(`web/src/locales/${d}.json`, 'utf8')))
  for (const ad of ['guvenli', 'kapsamDisi', 'yok', 'personel', 'icerir', 'alerjenYok', 'sinir']) {
    assert.ok(tr.asistan[ad] && en.asistan[ad], ad)
    assert.notEqual(tr.asistan[ad], en.asistan[ad], ad)
  }
})
