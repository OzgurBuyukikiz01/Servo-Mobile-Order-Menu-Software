// Menü içe aktarımı: CSV -> plan + hatalar (coz), plan -> PocketBase (aktar). Biçim: SPEC 3.5.
import { readFileSync, readdirSync } from 'node:fs'

const DIL_SUTUNU = /^(kategori|ad|aciklama|secenekler)_([a-z]{2,3})$/
const SUTUNLAR = ['kategori', 'ad', 'aciklama', 'fiyat', 'alerjenler', 'fotograf', 'secenekler']

const kucuk = (s) => s.toLocaleLowerCase('tr')
// görünmez karakterler (SPEC 8), bölünemez boşluk ve fazla boşluk temizlenir
const temizle = (s) => s.normalize('NFC').replace(/\p{Cc}/gu, ' ').replace(/\p{Cf}/gu, '').replace(/\s+/g, ' ').trim()

// alerjen: anahtar ya da herhangi bir arayüz dilindeki adı
const ALERJEN = new Map()
const diller = new URL('../web/src/locales/', import.meta.url)
for (const dosya of readdirSync(diller).filter((d) => d.endsWith('.json'))) {
  const { alerjenler } = JSON.parse(readFileSync(new URL(dosya, diller), 'utf8'))
  for (const [anahtar, ad] of Object.entries(alerjenler)) {
    ALERJEN.set(anahtar, anahtar)
    ALERJEN.set(kucuk(ad), anahtar)
    ALERJEN.set(ad.toLowerCase(), anahtar) // İngilizce adlarda büyük I -> i
  }
}

// "1.250,00" -> 125000; geçersizse null. Ondalıklı sayıya hiç çevrilmez.
export function kurus(metin) {
  const m = /^(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?$/.exec(metin)
  return m ? Number(m[1].replaceAll('.', '')) * 100 + Number((m[2] ?? '').padEnd(2, '0')) : null
}

// Noktalı virgülle ayrılmış CSV; tırnaklı alan ; ve satır sonu içerebilir.
function satirlar(metin) {
  const sonuc = []
  let alanlar = [], alan = '', tirnakta = false, satir = 1, ilk = 1
  for (let i = 0; i <= metin.length; i++) {
    const c = metin[i]
    if (tirnakta && c !== undefined) {
      if (c !== '"') { alan += c; if (c === '\n') satir++ }
      else if (metin[i + 1] === '"') { alan += '"'; i++ }
      else tirnakta = false
    } else if (c === '"' && alan === '') tirnakta = true
    else if (c === ';') { alanlar.push(alan); alan = '' }
    else if (c === '\n' || c === undefined) {
      alanlar.push(alan)
      if (alanlar.some((a) => temizle(a))) sonuc.push({ satir: ilk, alanlar: alanlar.map(temizle), acik: tirnakta })
      alanlar = []; alan = ''; ilk = ++satir
    } else alan += c
  }
  return sonuc
}

// "Süt: Bitkisel süt=60 / Yulaf=40 | Boy: Büyük=20"; çeviri sütununda aynı düzen, fiyatsız
function gruplaraAyir(metin) {
  return metin.split('|').map((parca) => {
    const i = parca.indexOf(':')
    const ad = parca.slice(0, i).trim()
    const siklar = parca.slice(i + 1).split('/').map((s) => s.trim())
    return i > 0 && ad && siklar.every(Boolean) ? { ad, siklar } : null
  })
}

function secenekleriCoz(satir, dilSutunlari, hata) {
  if (!satir.secenekler) return []
  const gruplar = gruplaraAyir(satir.secenekler).map((g) => {
    const secenekler = g?.siklar.map((s) => {
      const m = /^(.+?)\s*=\s*(-?)(.+)$/.exec(s)
      const tutar = m && kurus(m[3])
      return m && tutar !== null && m[1].length <= 80 ? { ad: m[1], fiyat_farki_kurus: m[2] ? -tutar : tutar, ceviriler: {} } : null
    })
    return secenekler && secenekler.every(Boolean) && g.ad.length <= 80 ? { ad: g.ad, ceviriler: {}, secenekler } : null
  })
  if (!gruplar.every(Boolean)) {
    hata(`seçenek okunamadı: "${satir.secenekler}" (örnek: "Süt: Bitkisel süt=60 / Yulaf sütü=40 | Boy: Büyük=20")`)
    return []
  }
  for (const [sutun, dil] of dilSutunlari) {
    if (!satir[sutun]) continue
    const ceviri = gruplaraAyir(satir[sutun])
    const uyuyor = ceviri.length === gruplar.length &&
      ceviri.every((c, i) => c && c.siklar.length === gruplar[i].secenekler.length)
    if (!uyuyor) { hata(`${sutun}, secenekler ile aynı sayıda grup ve şık içermeli`); continue }
    ceviri.forEach((c, i) => {
      gruplar[i].ceviriler[dil] = c.ad
      c.siklar.forEach((s, j) => { gruplar[i].secenekler[j].ceviriler[dil] = s })
    })
  }
  return gruplar
}

export function coz(bayt, { fotografVar = () => true } = {}) {
  let metin
  try {
    metin = new TextDecoder('utf-8', { fatal: true }).decode(bayt) // BOM'u da atar
  } catch {
    throw new Error('Dosya UTF-8 değil. Excel\'de "Farklı kaydet" ile "CSV UTF-8" türünü seçin.')
  }
  const [baslik, ...veri] = satirlar(metin)
  if (!baslik) throw new Error('Dosya boş.')
  const sutunlar = baslik.alanlar.map((s) => s.toLowerCase())
  if (sutunlar.length === 1 && sutunlar[0].includes(',')) throw new Error('Sütunlar noktalı virgül (;) ile ayrılmalı.')
  const bilinmeyen = sutunlar.filter((s, i) => s && (!(SUTUNLAR.includes(s) || DIL_SUTUNU.test(s) && !s.endsWith('_tr')) || sutunlar.indexOf(s) !== i))
  if (bilinmeyen.length) throw new Error(`Bilinmeyen ya da yinelenen sütun: ${bilinmeyen.join(', ')}`)
  const eksik = ['kategori', 'ad', 'fiyat'].filter((s) => !sutunlar.includes(s))
  if (eksik.length) throw new Error(`Eksik sütun: ${eksik.join(', ')}`)

  // alan adı -> [sütun, dil] listesi
  const dilSutunlari = { kategori: [], ad: [], aciklama: [], secenekler: [] }
  for (const s of sutunlar) {
    const m = DIL_SUTUNU.exec(s)
    if (m) dilSutunlari[m[1]].push([s, m[2]])
  }

  const kategoriler = new Map()
  const gorulen = new Set()
  const hatalar = []
  for (const { satir: no, alanlar, acik } of veri) {
    const satir = Object.fromEntries(sutunlar.map((s, i) => [s, alanlar[i] ?? '']))
    const oncekiHata = hatalar.length
    const hata = (mesaj) => hatalar.push({ satir: no, mesaj })
    const uzun = (deger, sinir, ad) => { if (deger.length > sinir) hata(`${ad} en fazla ${sinir} karakter olabilir`) }

    if (acik) hata('kapanmamış tırnak')
    if (alanlar.length > sutunlar.length && alanlar.slice(sutunlar.length).some(Boolean)) hata('başlıktan fazla alan var')
    if (!satir.kategori) hata('kategori boş')
    if (!satir.ad) hata('ad boş')
    uzun(satir.kategori, 80, 'kategori')
    uzun(satir.ad, 100, 'ad')
    uzun(satir.aciklama ?? '', 1000, 'aciklama')

    const fiyat_kurus = kurus(satir.fiyat)
    if (fiyat_kurus === null) hata(`fiyat okunamadı: "${satir.fiyat}" (örnek: 150 ya da 1.250,00)`)

    const alerjenler = []
    for (const ad of (satir.alerjenler ?? '').split(',').map((a) => a.trim()).filter(Boolean)) {
      const anahtar = ALERJEN.get(kucuk(ad)) ?? ALERJEN.get(ad.toLowerCase())
      if (!anahtar) hata(`bilinmeyen alerjen: "${ad}"`)
      else if (!alerjenler.includes(anahtar)) alerjenler.push(anahtar)
    }

    const fotograf = satir.fotograf ?? ''
    if (fotograf && !(/^[^/\\]+\.(jpe?g|png|webp)$/i.test(fotograf) && fotografVar(fotograf))) {
      hata(`fotoğraf bulunamadı ya da uygun değil: "${fotograf}" (jpg, png, webp; en fazla 5 MB; yalnızca dosya adı)`)
    }

    const gruplar = secenekleriCoz(satir, dilSutunlari.secenekler, hata)

    const anahtar = JSON.stringify([kucuk(satir.kategori), kucuk(satir.ad)])
    if (satir.ad && gorulen.has(anahtar)) hata(`"${satir.ad}" bu kategoride iki kez yazılmış`)
    gorulen.add(anahtar)

    let kategori = kategoriler.get(kucuk(satir.kategori))
    kategori ??= { ad: satir.kategori, ceviriler: {}, urunler: [] }
    for (const [sutun, dil] of dilSutunlari.kategori) {
      if (!satir[sutun]) continue
      uzun(satir[sutun], 1000, sutun)
      if (kategori.ceviriler[dil] && kategori.ceviriler[dil] !== satir[sutun]) hata(`${sutun} bu kategoride farklı yazılmış`)
      else kategori.ceviriler[dil] = satir[sutun]
    }

    const ceviriler = { ad: {}, aciklama: {} }
    for (const alan of ['ad', 'aciklama']) {
      for (const [sutun, dil] of dilSutunlari[alan]) {
        if (!satir[sutun]) continue
        uzun(satir[sutun], 1000, sutun)
        ceviriler[alan][dil] = satir[sutun]
      }
    }

    if (hatalar.length > oncekiHata) continue
    kategoriler.set(kucuk(satir.kategori), kategori)
    kategori.urunler.push({ ad: satir.ad, aciklama: satir.aciklama ?? '', fiyat_kurus, alerjenler, fotograf, gruplar, ceviriler })
  }

  const liste = [...kategoriler.values()]
  const urunler = liste.flatMap((k) => k.urunler)
  const gruplar = urunler.flatMap((u) => u.gruplar)
  const sayilar = {
    kategori: liste.length, urun: urunler.length, secenekGrubu: gruplar.length,
    secenek: gruplar.reduce((t, g) => t + g.secenekler.length, 0),
  }
  return { kategoriler: liste, hatalar, sayilar }
}

export async function menuDolu(pb, isletme) {
  for (const tablo of ['kategoriler', 'urunler']) {
    const { totalItems } = await pb.collection(tablo).getList(1, 1, { filter: pb.filter('isletme = {:isletme}', { isletme }) })
    if (totalItems) return true
  }
  return false
}

// Yalnızca hatasız planı ve menüsü boş işletmeye yazar; yarıda kalırsa yazdıklarını siler.
export async function aktar(pb, isletme, plan, { fotografOku } = {}) {
  if (plan.hatalar.length || !plan.sayilar.urun) throw new Error('Dosya hatalı ya da boş; hiçbir şey yazılmadı.')
  if (await menuDolu(pb, isletme)) throw new Error('Bu işletmenin menüsü boş değil; hiçbir şey yazılmadı.')

  const yazilan = []
  const ekle = async (tablo, body) => {
    const kayit = await pb.collection(tablo).create(body)
    yazilan.push([tablo, kayit.id])
    return kayit.id
  }
  const cevir = async (kayit_turu, kayit, alan, metinler) => {
    for (const [dil, metin] of Object.entries(metinler)) await ekle('ceviriler', { isletme, kayit_turu, kayit, dil, alan, metin })
  }

  try {
    for (const [sira, k] of plan.kategoriler.entries()) {
      const kategori = await ekle('kategoriler', { isletme, ad: k.ad, sira })
      await cevir('kategoriler', kategori, 'ad', k.ceviriler)
      for (const [urunSira, { gruplar, ceviriler, fotograf, ...alanlar }] of k.urunler.entries()) {
        const body = { ...alanlar, isletme, kategori, sira: urunSira, aktif: true }
        if (fotograf) body.fotograf = new File([fotografOku(fotograf)], fotograf)
        const urun = await ekle('urunler', body)
        await cevir('urunler', urun, 'ad', ceviriler.ad)
        await cevir('urunler', urun, 'aciklama', ceviriler.aciklama)
        for (const [grupSira, g] of gruplar.entries()) {
          const grup = await ekle('secenek_gruplari', { isletme, urun, ad: g.ad, sira: grupSira })
          await cevir('secenek_gruplari', grup, 'ad', g.ceviriler)
          for (const [sikSira, s] of g.secenekler.entries()) {
            const secenek = await ekle('secenekler', { isletme, grup, ad: s.ad, fiyat_farki_kurus: s.fiyat_farki_kurus, sira: sikSira })
            await cevir('secenekler', secenek, 'ad', s.ceviriler)
          }
        }
      }
    }
  } catch (e) {
    for (const [tablo, id] of yazilan.reverse()) {
      // grup ve seçenekler ürünle birlikte silinmiş olabilir
      await pb.collection(tablo).delete(id).catch((silme) => { if (silme.status !== 404) throw silme })
    }
    throw e
  }
}
