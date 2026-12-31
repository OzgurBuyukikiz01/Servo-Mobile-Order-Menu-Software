// Aşama 2 migration'ları geri alınabilmeli: geri alınca kurallar öncekiyle birebir aynı olur.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cpSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'
import { bin } from '../serve.mjs'

const migrations = fileURLToPath(new URL('../pb_migrations', import.meta.url))
const ASAMA1_SONU = '1700000005'

test('aşama 2 migration\'ları geri alınınca kurallar ve alanlar aşama 1 sonundaki hâline döner', () => {
  const gecici = mkdtempSync(join(tmpdir(), 'servo-mig-'))
  const eskiler = join(gecici, 'eski')
  const yeniler = readdirSync(migrations).filter((d) => d.slice(0, 10) > ASAMA1_SONU)
  cpSync(migrations, eskiler, { recursive: true, filter: (d) => !yeniler.some((y) => d.endsWith(y)) })
  const calistir = (veri, klasor, ...komut) =>
    execFileSync(bin, ['migrate', ...komut, `--dir=${join(gecici, veri)}`, `--migrationsDir=${klasor}`, '--automigrate=false'], { input: 'y\n' })
  const kurallar = (veri) => {
    const db = new DatabaseSync(join(gecici, veri, 'data.db'), { readOnly: true })
    const satirlar = db.prepare('select name, listRule, viewRule, createRule, updateRule, deleteRule, json_array_length(fields) as alan from _collections order by name').all()
    db.close()
    return satirlar.map((s) => ({ ...s }))
  }
  try {
    calistir('once', eskiler, 'up')
    calistir('geri', migrations, 'up')
    assert.notDeepEqual(kurallar('geri'), kurallar('once'), 'yeni migration hiçbir şey değiştirmiyor')
    calistir('geri', migrations, 'down', String(yeniler.length))
    assert.deepEqual(kurallar('geri'), kurallar('once'))
    calistir('geri', migrations, 'up') // yeniden uygulanabiliyor
  } finally {
    rmSync(gecici, { recursive: true, force: true })
  }
})

test('ortak kalem seçimi yeni alana taşınır ve geri alınınca döner', () => {
  const gecici = mkdtempSync(join(tmpdir(), 'servo-mig-'))
  const eskiler = join(gecici, 'eski')
  const yeniler = readdirSync(migrations).filter((d) => d.slice(0, 10) > '1700000007')
  cpSync(migrations, eskiler, { recursive: true, filter: (d) => !yeniler.some((y) => d.endsWith(y)) })
  const calistir = (klasor, ...komut) =>
    execFileSync(bin, ['migrate', ...komut, `--dir=${join(gecici, 'veri')}`, `--migrationsDir=${klasor}`, '--automigrate=false'], { input: 'y\n' })
  const db = (is) => {
    const d = new DatabaseSync(join(gecici, 'veri', 'data.db'))
    try { return is(d) } finally { d.close() }
  }
  const oku = (alan) => db((d) => JSON.parse(d.prepare(`select ${alan} as v from siparis_kalemleri where id = 'kalem0000000001'`).get().v))
  try {
    calistir(eskiler, 'up')
    db((d) => d.prepare("insert into siparis_kalemleri (id, adet, paylasanlar) values ('kalem0000000001', 2, '[\"a\",\"b\"]')").run())
    calistir(migrations, 'up')
    assert.deepEqual(oku('birim_paylari'), [['a', 'b'], ['a', 'b']])
    calistir(migrations, 'down', String(yeniler.length))
    assert.deepEqual(oku('paylasanlar'), ['a', 'b'])
  } finally {
    rmSync(gecici, { recursive: true, force: true })
  }
})
