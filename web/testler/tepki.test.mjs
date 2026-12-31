import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { tepkiSec } from '../src/servo/tepki.ts'

const sozler = JSON.parse(readFileSync(new URL('../src/locales/tr.json', import.meta.url), 'utf8')).servo
// sırayla verilen sayıları döndüren sahte rastgele
const zar = (...d) => () => d.shift() ?? 0
const sec = (olay, r = [], durum = {}, simdi = 0) => tepkiSec(olay, sozler, durum, simdi, zar(...r))

test('masa açıldı: sevinç, zıplama, "Hoş geldiniz!"', () => {
  const { tepki } = sec('masaAcildi')
  assert.deepEqual([tepki.ifade, tepki.hareket, tepki.soz], ['sevinc', 'zipla', 'Hoş geldiniz!'])
})

test('sepete ekleme: %65 kıkırdama, %35 şaşkın; ikisinde de zıplama ve havuzdan cümle', () => {
  const k = sec('sepeteEklendi', [0.649, 0]).tepki
  const s = sec('sepeteEklendi', [0.65, 0.99]).tepki
  assert.deepEqual([k.ifade, k.hareket, k.soz], ['kikir', 'zipla', sozler.sepeteEklendi.kikir[0]])
  assert.deepEqual([s.ifade, s.hareket, s.soz], ['saskin', 'zipla', sozler.sepeteEklendi.saskin.at(-1)])
})

test('tükenen ürün ve hesap isteme: yarı yarıya üzgün ya da somurtma', () => {
  for (const olay of ['tukendi', 'hesapIstendi']) {
    assert.equal(sec(olay, [0.49]).tepki.ifade, 'uzgun')
    assert.equal(sec(olay, [0.5]).tepki.ifade, 'somurt')
  }
  assert.equal(sec('tukendi', [0.9]).tepki.soz, 'Maalesef tükendi')
  assert.ok(sozler.hesapIstendi.somurt.includes(sec('hesapIstendi', [0.9, 0]).tepki.soz))
})

test('dokunma: kıkırdama ve sallanma, balon yok', () => {
  const { tepki } = sec('dokunuldu')
  assert.deepEqual([tepki.ifade, tepki.hareket, tepki.soz], ['kikir', 'salla', undefined])
})

test('sıklık: ilk eklemede tepki; sonra üçte bir olasılık ve en az 20 sn', () => {
  const ilk = sec('sepeteEklendi', [0.99, 0], {}, 1000)
  assert.ok(ilk.tepki)
  const sonra = (zarlar, simdi) => tepkiSec('sepeteEklendi', sozler, ilk.durum, simdi, zar(...zarlar))
  assert.equal(sonra([0], 20999).tepki, null) // 20 sn dolmadı
  assert.ok(sonra([0.33, 0, 0], 21000).tepki)
  assert.equal(sonra([0.34], 60000).tepki, null)
  // tepki verilmeyen ekleme süreyi yeniden başlatmaz
  assert.deepEqual(sonra([0.34], 60000).durum, ilk.durum)
  // öteki olaylar sepet sayacına dokunmaz
  assert.deepEqual(tepkiSec('tukendi', sozler, ilk.durum, 5000, zar(0)).durum, ilk.durum)
})

test('karşılamadan konunca: sevinç 1,5 sn, konma esnemesi, balon yok', () => {
  const { tepki } = sec('kondu')
  assert.deepEqual([tepki.ifade, tepki.sure, tepki.hareket, tepki.soz], ['sevinc', 1500, 'kon', undefined])
})
