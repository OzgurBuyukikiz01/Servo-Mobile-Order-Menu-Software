// Ürün fotoğrafı ve logo (SPEC 7, Dosyalar): tür ve boyut sunucuda, ad sunucudan, yalnız kendi sahibi.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { ortamKur } from './ortam.mjs'

let o, A, B
before(async () => { o = await ortamKur(); ({ A, B } = o) })
after(() => o.kapat())

const doldur = (bas, boyut = 64) => {
  const b = Buffer.alloc(Math.max(boyut, bas.length))
  Buffer.from(bas).copy(b)
  return b
}
const JPEG = [0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0]
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d, 0x49, 0x48, 0x44, 0x52]
const WEBP = [...Buffer.from('RIFF\x24\0\0\0WEBPVP8 ', 'latin1')]
const SVG = [...Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')]
const GIF = [...Buffer.from('GIF89a\x01\0\x01\0', 'latin1')]
const HTML = [...Buffer.from('<!doctype html><script>alert(1)</script>')]

// iPhone'un kendi biçimi: tarayıcı çevirmeden yollarsa sunucu reddeder
const HEIC = [0, 0, 0, 0x18, ...Buffer.from('ftypheic\0\0\0\0mif1heic', 'latin1')]

const HEDEF = { fotograf: ['urunler', () => A.urun.id, 8 * 1024 * 1024], logo: ['isletmeler', () => A.isletme.id, 2 * 1024 * 1024] }

async function yukle(alan, bayt, { token = A.sahip.token, ad = 'a.jpg', tur = 'image/jpeg' } = {}) {
  const [tablo, id] = HEDEF[alan]
  const form = new FormData()
  form.set(alan, new Blob([bayt], { type: tur }), ad)
  const r = await fetch(`${o.url}/api/collections/${tablo}/records/${id()}`, {
    method: 'PATCH', body: form, headers: token ? { authorization: token } : {},
  })
  return { status: r.status, body: await r.json() }
}

for (const alan of ['fotograf', 'logo']) {
  test(`${alan}: JPEG, PNG, WebP kabul edilir; dosya adı sunucudan gelir`, async () => {
    for (const [bayt, ek] of [[JPEG, 'jpg'], [PNG, 'png'], [WEBP, 'webp']]) {
      // uzantı ve bildirilen tür yalan söylese de ad içeriğe göre verilir
      const r = await yukle(alan, doldur(bayt), { ad: 'Ahmet Yılmaz kimlik.html', tur: 'text/html' })
      assert.equal(r.status, 200, `${ek} ${JSON.stringify(r.body)}`)
      assert.match(r.body[alan], new RegExp(`^[A-Za-z0-9]{32}\\.${ek}$`))
    }
  })

  test(`${alan}: SVG, GIF, HTML, HEIC ve metin reddedilir (adı ve türü resim gibi olsa da)`, async () => {
    for (const bayt of [SVG, GIF, HTML, HEIC, [...Buffer.from('merhaba')]]) {
      const r = await yukle(alan, Buffer.from(bayt), { ad: 'resim.png', tur: 'image/png' })
      assert.equal(r.status, 400, JSON.stringify(r.body))
    }
  })

  test(`${alan}: boyut tavanı`, async () => {
    const tavan = HEDEF[alan][2]
    assert.equal((await yukle(alan, doldur(JPEG, tavan))).status, 200)
    assert.equal((await yukle(alan, doldur(JPEG, tavan + 1))).status, 400)
  })

  test(`${alan}: garson, başka işletme ve girişsiz istek yükleyemez`, async () => {
    const once = (await o.oku(HEDEF[alan][0], HEDEF[alan][1]()))[alan]
    for (const token of [A.garson.token, B.sahip.token, B.garson.token, A.bekleyen.token, A.pasif.token, null]) {
      const r = await yukle(alan, doldur(PNG), { token })
      assert.ok([400, 401, 403, 404].includes(r.status), `${r.status}`)
    }
    assert.equal((await o.oku(HEDEF[alan][0], HEDEF[alan][1]()))[alan], once)
  })
}
