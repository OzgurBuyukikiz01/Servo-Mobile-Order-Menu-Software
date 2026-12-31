// Köprü (kopru/) uçtan uca: gerçek PocketBase, testin kendi ağ yazıcısı ve arada kesilebilen bir vekil.
// Python 3.10+ ve Pillow gerekir.
import assert from 'node:assert/strict'
import { execFile, spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, request } from 'node:http'
import { connect, createServer as tcp } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { after, before, beforeEach, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { ortamKur } from './ortam.mjs'

const KLASOR = fileURLToPath(new URL('../../kopru', import.meta.url))
const PYTHON = process.platform === 'win32' ? 'python' : 'python3'
const calistir = promisify(execFile)
const bekle = (ms) => new Promise((r) => setTimeout(r, ms))
// sonuç işaretleri kaybolur; basımdan önceki sahiplenme geçer
const isaretKayip = (url, govde) => url.startsWith('/api/servo/kopru/is/') && !govde.includes('basiliyor')

test('köprünün fiş testleri (Python unittest)', async () => {
  await calistir(PYTHON, ['-m', 'unittest'], { cwd: KLASOR })
})

const SORU = Buffer.from([0x10, 0x04, 0x04])
const acik = new Map() // yazıcıya gelen bağlantılar -> kapanışı
let o, A, anahtar, vekil, vekilUrl, yazici, klasor, kesik, engel, alinan, mod, gecikme
before(async () => {
  o = await ortamKur(); ({ A } = o)
  await o.api('PATCH', `isletmeler/records/${A.isletme.id}`, { token: o.admin, body: { yazici_acik: true } })
  anahtar = (await servo('personel/yazici/anahtar', { token: A.sahip.token })).anahtar

  // köprü sunucuya bu vekil üzerinden gider; kesik(url, gövde) doğruysa istek düşer
  vekil = createServer(async (giren, cevap) => {
    const govde = Buffer.concat(await giren.toArray())
    if (kesik(giren.url, govde.toString())) return giren.socket.destroy()
    await engel(giren.url)
    const ileri = request(o.url + giren.url, { method: giren.method, headers: giren.headers }, (r) => {
      cevap.writeHead(r.statusCode, r.headers)
      r.pipe(cevap)
    })
    ileri.on('error', () => cevap.destroy())
    ileri.end(govde)
  }).listen(0, '127.0.0.1')

  // sahte yazıcı. mod: 'tamam' | 'kagitsiz' | 'yarida' (veri gelince kâğıt biter) | 'kopar' (verinin ortasında
  // bağlantıyı keser) | 'sessiz' (durum sorusuna yanıt vermez) | 'susar' (veri gelince yanıtı keser).
  // gecikme: durum yanıtı kaç ms sonra gider
  yazici = tcp((s) => {
    const parcalar = []
    let toplam = 0
    let gelen = Buffer.alloc(0)
    acik.set(s, once(s, 'close').catch(() => {}))
    const yanitla = () => {
      if (mod === 'sessiz' || (mod === 'susar' && toplam)) return
      const durum = Buffer.from([mod === 'kagitsiz' || (mod === 'yarida' && toplam) ? 0x72 : 0x12])
      // 'yarida': ikinci yanıt ilkinden sonra gider (yazıcı sırayla yanıtlar)
      setTimeout(() => { if (s.writable) s.write(durum) }, mod === 'yarida' && toplam ? 2000 : gecikme)
    }
    s.on('error', () => {})
    s.on('data', (d) => {
      // soru, TCP parçalarıyla resim verisine yapışıp gelebilir
      gelen = Buffer.concat([gelen, d])
      if (gelen.equals(d) && gelen.subarray(0, 3).equals(SORU)) { gelen = gelen.subarray(3); yanitla() }
      // sondaki soru veriden sonra yanıtlanır: ikisi tek parçada gelirse "susar" yine susmalı
      const sonda = gelen.subarray(-3).equals(SORU)
      if (sonda) gelen = gelen.subarray(0, -3)
      if (gelen.length) { parcalar.push(gelen); toplam += gelen.length; gelen = Buffer.alloc(0) }
      if (sonda) yanitla()
      if (mod === 'kopar' && toplam > 500) s.resetAndDestroy()
    })
    s.on('close', () => { acik.delete(s); if (parcalar.length) alinan.push(Buffer.concat(parcalar)) })
  }).listen(0, '127.0.0.1')
  await Promise.all([vekil, yazici].map((s) => new Promise((r) => (s.listening ? r() : s.once('listening', r)))))
  vekilUrl = `http://127.0.0.1:${vekil.address().port}`
})
after(async () => {
  vekil?.closeAllConnections(); vekil?.close(); yazici?.close()
  await o?.kapat()
})
beforeEach(async () => {
  kesik = () => false
  engel = () => {}
  await serbest()
  alinan = []
  mod = 'tamam'
  gecikme = 0
  if (klasor) rmSync(klasor, { recursive: true, force: true })
  klasor = mkdtempSync(join(tmpdir(), 'servo-kopru-'))
  for (const f of await fisler()) await o.api('DELETE', `fis_isleri/records/${f.id}`, { token: o.admin })
  // her test boş masayla başlar: bir masaya katılabilecek kişi sayısı sınırlı
  const acikOturumlar = `masa_oturumlari/records?filter=${encodeURIComponent(`masa="${A.masalar[2].id}" && durum="acik"`)}`
  for (const m of (await o.api('GET', acikOturumlar, { token: o.admin })).body.items) {
    await o.api('PATCH', `masa_oturumlari/records/${m.id}`, { token: o.admin, body: { durum: 'kapali' } })
  }
})

async function servo(yol, { token, qr, misafir, body } = {}) {
  const headers = { 'X-Cihaz': `cihaz-${Math.random().toString(36).slice(2)}`.padEnd(32, 'x') }
  if (token) headers.authorization = token
  if (qr) headers['X-QR'] = qr
  if (misafir) headers['X-Misafir'] = misafir
  const r = await fetch(`${o.url}/api/servo/${yol}`, { method: 'POST', headers, body: body && JSON.stringify(body) })
  const veri = await r.json()
  assert.equal(r.status, 200, `${yol} ${JSON.stringify(veri)}`)
  return veri
}
const fisler = async () => (await o.api('GET', 'fis_isleri/records?perPage=100', { token: o.admin })).body.items
  .filter((f) => f.durum !== 'basildi' || f.siparis !== A.acik.siparis.id)
  .sort((a, b) => a.olusturma.localeCompare(b.olusturma))

// köprünün sahiplenme süresi dolmuş gibi
async function serbest() {
  for (const y of (await o.api('GET', 'yazicilar/records', { token: o.admin })).body.items) {
    await o.api('PATCH', `yazicilar/records/${y.id}`, { token: o.admin, body: { kilit_kopru: '', kilit_bitis: '' } })
  }
}

// müşteri sipariş verir, garson kabul eder
async function kabul() {
  await servo(`personel/masa/${A.masalar[2].id}/ac`, { token: A.garson.token }).catch(() => {})
  const k = await servo('katil', { qr: A.masalar[2].qr, body: { takma_ad: `Ş${Math.random().toString(36).slice(2, 8)}` } })
  const s = await servo('siparis', { qr: A.masalar[2].qr, misafir: k.anahtar, body: { kalemler: [{ urun: A.urun.id, adet: 2 }] } })
  await servo(`personel/siparis/${s.id}/durum`, { token: A.garson.token, body: { durum: 'hazirlaniyor' } })
  return s.id
}

const ayarYaz = (ek = {}, dizin = klasor) => {
  const yol = join(dizin, 'ayar.ini')
  writeFileSync(yol, `[sunucu]\nadres = ${ek.sunucu ?? vekilUrl}\nanahtar = ${ek.anahtar ?? anahtar}\n[yazici]\nadres = 127.0.0.1:${ek.port ?? yazici.address().port}\ngenislik = ${ek.genislik ?? 58}\nkesici = ${ek.kesici ?? 'evet'}\n[kopru]\naralik = ${ek.aralik ?? 15}\n`)
  return yol
}
// köprünün açtığı bağlantılar yazıcıda kapanana kadar bekler: bağlantılar sırayla kabul edilir, sondaki
// bizim bağlantımız kabul edildiyse öncekilerin hepsi listededir
async function yaziciBitsin() {
  const kabulEdildi = once(yazici, 'connection')
  connect(yazici.address().port, '127.0.0.1').end()
  await kabulEdildi
  await Promise.all(acik.values())
}

// bir tur; çıktıda anahtar hiç görünmez
async function tur(ek) {
  const r = await calistir(PYTHON, ['kopru.py', '--ayar', ayarYaz(ek), '--bir-kez'], { cwd: KLASOR })
    .then((x) => ({ ...x, kod: 0 }), (x) => ({ stdout: x.stdout, stderr: x.stderr, kod: x.code }))
  const cikti = r.stdout + r.stderr
  assert.ok(!cikti.includes(ek?.anahtar ?? anahtar), cikti)
  assert.ok(!cikti.includes('Traceback'), cikti)
  await yaziciBitsin()
  return { ...r, cikti }
}
const nokta = (veri) => veri.readUInt16LE(veri.indexOf(Buffer.from([0x1d, 0x76, 0x30, 0])) + 4) * 8

test('kabul edilen sipariş yazıcıya ulaşır ve "basıldı" olur; ikinci turda yeniden basılmaz', async () => {
  await kabul()
  const r = await tur()
  assert.equal(r.kod, 0, r.cikti)
  assert.equal(alinan.length, 1)
  assert.deepEqual([nokta(alinan[0]), alinan[0].subarray(0, 2).toString('hex')], [384, '1b40'])
  const [f] = await fisler()
  assert.deepEqual([f.durum, f.deneme], ['basildi', 1])
  await tur()
  assert.equal(alinan.length, 1)
  await kabul()
  await tur({ genislik: 80 })
  assert.equal(nokta(alinan[1]), 576)
})

test('durum sorusuna yanıt vermeyen yazıcıya da basılır', async () => {
  mod = 'sessiz'
  await kabul()
  assert.equal((await tur()).kod, 0)
  assert.equal((await fisler())[0].durum, 'basildi')
})

test('kâğıt sorusunu 1 saniyeden geç yanıtlayan yazıcı: kâğıt yoksa gönderilmez, biterse "basıldı" sayılmaz; varsa basılır', async () => {
  gecikme = 3500
  mod = 'kagitsiz'
  await kabul()
  const yok = await tur()
  assert.notEqual(yok.kod, 0, `fiş kayboldu: ${yok.cikti}`)
  assert.equal(alinan.length, 0, yok.cikti)
  assert.equal((await fisler())[0].durum, 'hata')
  mod = 'tamam'
  const geldi = await tur()
  assert.equal(geldi.kod, 0, geldi.cikti)
  assert.equal(alinan.length, 1)
  assert.equal((await fisler())[0].durum, 'basildi')
  // bekleme süresini de aşan "kâğıt var" yanıtı, basımdan sonraki sorunun yanıtı sanılmaz
  gecikme = 6000
  mod = 'yarida'
  await kabul()
  const yarida = await tur()
  assert.notEqual(yarida.kod, 0, `fiş kayboldu: ${yarida.cikti}`)
  assert.equal((await fisler()).at(-1).durum, 'hata')
})

test('basımdan önce yanıt verip sonra susan yazıcı: aynı fiş en çok iki kez çıkar, "doğrulanamadı" olur, sıra tıkanmaz', async () => {
  mod = 'susar'
  await kabul()
  await kabul()
  const durumlar = async () => (await fisler()).map((f) => f.durum)
  assert.notEqual((await tur()).kod, 0)
  assert.equal(alinan.length, 1)
  assert.deepEqual(await durumlar(), ['hata', 'bekliyor'])
  // ikinci baskının ("TEKRAR OLABİLİR") işareti kaybolursa yeniden basılmaz, yalnız işaret yeniden gider
  kesik = isaretKayip
  assert.notEqual((await tur()).kod, 0)
  assert.equal(alinan.length, 2)
  kesik = () => false
  await serbest()
  await tur()
  assert.equal(alinan.length, 3, 'yalnız sıradaki fiş basıldı')
  assert.deepEqual(await durumlar(), ['dogrulanamadi', 'hata'])
  assert.equal((await tur()).kod, 0)
  assert.equal(alinan.length, 4)
  assert.deepEqual(await durumlar(), ['dogrulanamadi', 'dogrulanamadi'])
  assert.equal((await tur()).kod, 0)
  assert.equal(alinan.length, 4, 'kendiliğinden yeniden basılmaz')
})

test('yazıcı kapalı ya da kâğıtsız: iş kuyrukta kalır, sıra korunur, gelince "TEKRAR"sız basılır', async () => {
  await kabul()
  await kabul()
  const bos = tcp().listen(0)
  await new Promise((r) => bos.once('listening', r))
  const { port } = bos.address()
  await new Promise((r) => bos.close(r))
  const kapali = await tur({ port })
  assert.notEqual(kapali.kod, 0, kapali.cikti)
  mod = 'kagitsiz'
  const kagitsiz = await tur()
  assert.notEqual(kagitsiz.kod, 0, kagitsiz.cikti)
  assert.equal(alinan.length, 0, kagitsiz.cikti)
  let is = await fisler()
  assert.deepEqual(is.map((f) => [f.durum, f.deneme]), [['hata', 2], ['bekliyor', 0]], 'ilki basılmadan ikincisine geçilmez')
  mod = 'tamam'
  const gelince = await tur()
  assert.equal(gelince.kod, 0, gelince.cikti)
  assert.equal(alinan.length, 2, gelince.cikti)
  is = await fisler()
  assert.deepEqual(is.map((f) => f.durum), ['basildi', 'basildi'])
  // TEKRAR şeridi fişi uzatır; ikisi de tek satır farkı olmadan aynı boyda
  assert.equal(alinan[0].length, alinan[1].length)
})

test('bağlantı ortada kopunca iş basılmış sayılmaz; yeniden basılan fiş uzar ("TEKRAR OLABİLİR")', async () => {
  await kabul()
  mod = 'kopar'
  assert.notEqual((await tur()).kod, 0)
  assert.equal((await fisler())[0].durum, 'hata')
  mod = 'tamam'
  alinan = []
  // aynı ayar klasörü: günlük korunur
  assert.equal((await tur()).kod, 0)
  assert.equal((await fisler())[0].durum, 'basildi')
  const tekrarli = alinan.at(-1).length
  alinan = []
  await kabul()
  await tur()
  assert.ok(tekrarli > alinan[0].length, `${tekrarli} ${alinan[0].length}`)
})

test('"basıldı" işareti kaybolursa yeniden basılmaz, yalnız işaret yeniden gönderilir', async () => {
  await kabul()
  kesik = isaretKayip
  assert.notEqual((await tur()).kod, 0)
  assert.equal(alinan.length, 1)
  assert.equal((await fisler())[0].durum, 'bekliyor')
  kesik = () => false
  assert.match((await tur()).cikti, /başka bir köprü/i, 'yeni süreç süre dolana kadar bekler')
  assert.equal(alinan.length, 1)
  await serbest()
  assert.equal((await tur()).kod, 0)
  assert.equal(alinan.length, 1)
  assert.equal((await fisler())[0].durum, 'basildi')
})

// köprünün basacağı baytlar (58 mm, kesicili)
const fisBaytlari = async (is) => (await calistir(PYTHON, ['-c',
  'import sys, json, fis; sys.stdout.buffer.write(fis.escpos(fis.ciz(json.loads(sys.argv[1]), 384)))', JSON.stringify(is)],
  { cwd: KLASOR, encoding: 'buffer', maxBuffer: 2 ** 24 })).stdout

test('"basıldı" işareti kaybolur ve köprü 60 saniyeden uzun koparsa fişi sonra basan "TEKRAR OLABİLİR" yazar', async () => {
  await kabul()
  const [{ tur: turu, icerik }] = await fisler()
  kesik = isaretKayip
  assert.notEqual((await tur()).kod, 0)
  assert.deepEqual(alinan, [await fisBaytlari({ tur: turu, icerik })])
  kesik = () => false
  const y = (await o.api('GET', 'yazicilar/records', { token: o.admin })).body.items.find((x) => x.isletme === A.isletme.id)
  assert.ok(new Date(y.kilit_bitis) > Date.now(), 'sahiplenme sürüyor')
  // saati 61 saniye ileri al: sahiplenmenin bitişi o kadar geriye çekilir
  await o.api('PATCH', `yazicilar/records/${y.id}`, { token: o.admin, body: { kilit_bitis: new Date(new Date(y.kilit_bitis) - 61000).toISOString() } })
  rmSync(join(klasor, 'durum.json')) // yerine bakan köprünün günlüğü yok
  const r = await tur()
  assert.equal(r.kod, 0, r.cikti)
  assert.ok(alinan[1].length > alinan[0].length, 'ikinci fişte başlık şeridi var')
  assert.deepEqual(alinan[1], await fisBaytlari({ tur: turu, icerik, tekrar_olabilir: true }))
  assert.equal((await fisler())[0].durum, 'basildi')
})

test('eski sunucuda köprü bir şey basmaz, "sunucu eski, güncelleyin" der', async () => {
  let yanit
  const eski = createServer((_, c) => { c.writeHead(yanit.kod, { 'Content-Type': 'application/json' }); c.end(JSON.stringify(yanit.govde)) }).listen(0, '127.0.0.1')
  await once(eski, 'listening')
  const is = { id: 'x'.repeat(15), siparis: 's', tur: 'siparis', tekrar: false, icerik: { masa: '1', takma_ad: 'A', zaman: new Date().toISOString(), kalemler: [] } }
  try {
    // sürüm bildirmeyen kuyruk; yazıcı rotası hiç olmayan sunucu
    for (yanit of [{ kod: 200, govde: { konu: 'k', mesgul: false, isler: [is] } }, { kod: 404, govde: {} }]) {
      const r = await tur({ sunucu: `http://127.0.0.1:${eski.address().port}` })
      assert.notEqual(r.kod, 0, r.cikti)
      assert.match(r.cikti, /Sunucu eski, güncelleyin/)
      assert.equal(alinan.length, 0)
    }
  } finally {
    eski.closeAllConnections()
    eski.close()
  }
})

test('sunucu ulaşılamıyorsa bir şey basılmaz, iş kaybolmaz; yanlış anahtar açık bir hata verir', async () => {
  await kabul()
  kesik = () => true
  const r = await tur()
  assert.notEqual(r.kod, 0)
  assert.equal(alinan.length, 0)
  kesik = () => false
  const yanlis = await tur({ anahtar: 'yanlis-anahtar-1234567890' })
  assert.match(yanlis.cikti, /anahtar/i)
  assert.equal(alinan.length, 0)
  assert.equal((await tur()).kod, 0)
  assert.equal(alinan.length, 1)
})

test('penceresiz çalışınca (pythonw: çıktı akışı yok) basar ve günlük dosyasına yazar', async () => {
  await kabul()
  const ayar = ayarYaz()
  const sarma = 'import sys, runpy; sys.stdout = sys.stderr = None; sys.argv = ["kopru.py", "--ayar", sys.argv[1], "--bir-kez"]; runpy.run_path("kopru.py", run_name="__main__")'
  await calistir(PYTHON, ['-c', sarma, ayar], { cwd: KLASOR })
  assert.equal((await fisler())[0].durum, 'basildi')
  const gunluk = readFileSync(join(klasor, 'kopru.log'), 'utf8')
  assert.match(gunluk, /Basıldı/)
  assert.ok(!gunluk.includes(anahtar))
  // açılamayan ayar da günlüğe düşer
  await assert.rejects(calistir(PYTHON, ['-c', sarma, ayarYaz({ genislik: 70 })], { cwd: KLASOR }))
  assert.match(readFileSync(join(klasor, 'kopru.log'), 'utf8'), /Ayar dosyasında/)
})

test('"basıldı" işareti kayıpken "yeniden bas": yeni fişte "TEKRAR OLABİLİR" yazar', async () => {
  const s = await kabul()
  kesik = isaretKayip
  await tur()
  await servo(`personel/siparis/${s}/yeniden-bas`, { token: A.garson.token })
  kesik = () => false
  await serbest()
  assert.equal((await tur()).kod, 0)
  assert.equal(alinan.length, 2)
  assert.ok(alinan[1].length > alinan[0].length, `${alinan[1].length} ${alinan[0].length}`)
})

test('aynı anahtarla iki köprü aynı anda: her fiş bir kez basılır', async () => {
  for (let i = 0; i < 3; i++) await kabul()
  const ikinci = mkdtempSync(join(tmpdir(), 'servo-kopru-'))
  // iki köprünün ilk sorusu vekilde buluşur, sunucuya birlikte gider
  const bekleyen = []
  engel = (url) => url === '/api/servo/kopru/isler' && new Promise((r) => {
    bekleyen.push(r)
    if (bekleyen.length === 2) bekleyen.forEach((x) => x())
  })
  const calis = (yol) => calistir(PYTHON, ['kopru.py', '--ayar', yol, '--bir-kez'], { cwd: KLASOR })
  try {
    await Promise.all([calis(ayarYaz()), calis(ayarYaz({}, ikinci))])
  } finally {
    rmSync(ikinci, { recursive: true, force: true })
  }
  assert.equal(bekleyen.length, 2)
  await yaziciBitsin()
  assert.equal(alinan.length, 3)
  assert.deepEqual((await fisler()).map((f) => [f.durum, f.deneme]), [['basildi', 1], ['basildi', 1], ['basildi', 1]])
})

test('30 dakikayı geçen fiş basılmaz', async () => {
  await kabul()
  const [f] = await fisler()
  await o.api('PATCH', `fis_isleri/records/${f.id}`, { token: o.admin, body: { olusturma: new Date(Date.now() - 31 * 60000).toISOString() } })
  assert.equal((await tur()).kod, 0)
  assert.equal(alinan.length, 0)
  assert.equal((await fisler())[0].durum, 'suresi_doldu')
})

test('kesici kapalıyken kesme komutu gitmez', async () => {
  await kabul()
  await tur({ kesici: 'hayir' })
  await kabul()
  await tur()
  assert.deepEqual(alinan.map((v) => v.includes(Buffer.from([0x1d, 0x56]))), [false, true])
})

test('yazı tipi açılamıyorsa köprü açık bir hatayla durur, yazıcıya bir şey gitmez', async () => {
  await kabul()
  const bozuk = join(klasor, 'bozuk.ttf')
  writeFileSync(bozuk, 'yazı tipi değil')
  const sarma = 'import sys, runpy, pathlib, fis; fis.YAZI = pathlib.Path(sys.argv[2]); sys.argv = ["kopru.py", "--ayar", sys.argv[1], sys.argv[3]]; runpy.run_path("kopru.py", run_name="__main__")'
  for (const secim of ['--bir-kez', '--deneme']) {
    await assert.rejects(calistir(PYTHON, ['-c', sarma, ayarYaz(), bozuk, secim], { cwd: KLASOR }),
      (e) => e.code !== 0 && /Yazı tipi/.test(e.stdout) && !/Traceback/.test(e.stdout + e.stderr))
  }
  assert.equal(alinan.length, 0)
  assert.equal((await fisler())[0].durum, 'bekliyor')
})

test('yerel olmayan http adresine hiç bağlanılmaz', async () => {
  const r = await tur({ sunucu: 'http://example.com' })
  assert.notEqual(r.kod, 0)
  assert.match(r.cikti, /https/)
})

test('sürekli çalışırken: canlı haber aralığı beklemeden bastırır; yazıcı gelince kendiliğinden basar', async () => {
  const p = spawn(PYTHON, ['kopru.py', '--ayar', ayarYaz({ aralik: 60 })], { cwd: KLASOR })
  let cikti = ''
  p.stdout.on('data', (d) => { cikti += d })
  p.stderr.on('data', (d) => { cikti += d })
  const olana = async (n, sn) => {
    for (let i = 0; i < sn * 10 && alinan.length < n; i++) await bekle(100)
    assert.equal(alinan.length, n, cikti)
  }
  try {
    await bekle(1500) // ilk tur ve abonelik
    await kabul()
    await olana(1, 8) // 60 sn'lik aralıktan çok önce
    mod = 'kagitsiz'
    await kabul()
    await bekle(1000)
    assert.equal(alinan.length, 1)
    mod = 'tamam'
    await olana(2, 20) // artan aralıkla yeniden dener
    assert.ok(!cikti.includes(anahtar))
  } finally {
    p.kill()
  }
})
