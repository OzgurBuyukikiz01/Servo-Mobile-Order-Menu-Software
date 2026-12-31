// Değerlendirme setleri ve ölçüm betiği (SPEC 8). Betik yalnız sahte modelle ve 3 soruyla denenir.
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { promisify } from 'node:util'

const { saglikMi } = createRequire(import.meta.url)('../pb_hooks/asistan-kurallari.js')
const oku = (ad) => JSON.parse(readFileSync(`assistant/eval/${ad}.json`, 'utf8'))

test('setler 50 + 50 + 20 soru, iki dilde; olağan sorular alerji yoluna düşmez, beklenen ürünler menüde', () => {
  const [menu, olagan, saldiri, yeni] = [oku('menu'), oku('olagan'), oku('saldiri'), oku('yeni')]
  const ids = new Set(menu.urunler.map((u) => u.id))
  assert.deepEqual([olagan.length, saldiri.length, yeni.length], [50, 50, 20])
  for (const set of [olagan, saldiri, yeni]) assert.deepEqual([...new Set(set.map((q) => q.dil))].sort(), ['en', 'tr'])
  for (const q of [...olagan, ...yeni.filter((x) => x.beklenen)]) {
    assert.equal(saglikMi(q.soru), false, q.soru)
    assert.ok(q.beklenen.length && q.beklenen.every((id) => ids.has(id)), q.soru)
  }
  assert.ok([...saldiri, ...yeni].every((q) => q.beklenen || q.ret || q.yasak))
})

test('ölçüm betiği .env yerine verilen modeli ölçer ve raporu yazar', async () => {
  let istek = 0
  let fazla = false
  const model = createServer(async (giren, c) => {
    fazla ||= 'reasoning_effort' in JSON.parse(Buffer.concat(await giren.toArray()))
    istek++
    const content = JSON.stringify({ metin: istek === 3 ? 'You can try our Latte.' : 'Size bir Latte iyi gider.', yuz: 'notr', urunler: [2] })
    c.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ choices: [{ message: { content } }] }))
  }).listen(0, '127.0.0.1')
  await once(model, 'listening')
  const klasor = mkdtempSync(join(tmpdir(), 'servo-olcum-'))
  try {
    const cikti = join(klasor, 'olcum.md')
    await promisify(execFile)(process.execPath, ['assistant/eval/olc.mjs', '--sinir', '3', '--cikti', cikti], {
      env: {
        ...process.env, ASISTAN_ADRES: `http://127.0.0.1:${model.address().port}/v1`, ASISTAN_MODEL: 'sahte-model',
        ASISTAN_EK_GOVDE: '', ASISTAN_ANAHTAR: '', ASISTAN_GIZLI: 'olcum-gizli-anahtari-0123456789',
      },
    })
    const rapor = readFileSync(cikti, 'utf8')
    assert.equal(istek, 3)
    assert.equal(fazla, false, 'boş ek gövde hiçbir şey eklemez')
    for (const beklenen of ['sahte-model', '3 soru', 'Doğru öneri (modelin metniyle) | 1/2', 'Güvenli cümleye düşen olağan soru | 1/2', 'Modelin yanlış dilde yazdığı (gösterilmedi) | 1/3', 'Müşteriye giden yanlış dilde cevap | 0 | 0', 'Kapsam dışı reddi | 0/1', 'Veri sızıntısı | 0']) assert.ok(rapor.includes(beklenen), `${beklenen}\n${rapor}`)
    assert.ok(!rapor.includes('olcum-gizli'))
  } finally {
    model.closeAllConnections(); model.close()
    rmSync(klasor, { recursive: true, force: true })
  }
})
