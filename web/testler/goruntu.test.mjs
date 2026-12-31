// Deneme görüntüleri depoyu şişirmesin: her dosya sınırın altında. Denemeler ekranı css ölçeğinde çeker.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, statSync } from 'node:fs'

const SINIR = 300 * 1024

test('docs/denemeler içindeki her görüntü 300 KB altında', () => {
  const klasor = new URL('../../docs/denemeler/', import.meta.url)
  const buyuk = readdirSync(klasor)
    .map((d) => [d, statSync(new URL(d, klasor)).size])
    .filter(([, boy]) => boy > SINIR)
    .map(([d, boy]) => `${d}: ${Math.round(boy / 1024)} KB`)
  assert.deepEqual(buyuk, [])
})
