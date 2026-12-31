// Hesap kuralları (SPEC bölüm 5), saf hesap. Tutarlar kuruş tam sayıdır; bölme yalnızca bol() içinde yapılır.

// artan kuruşlar ilk kişilere birer birer; payların toplamı her zaman tutara eşit
const bol = (tutar, n) => {
  const taban = Math.floor(tutar / n)
  return Array.from({ length: n }, (_, i) => taban + (i < tutar - taban * n ? 1 : 0))
}

const topla = (liste) => liste.reduce((t, x) => t + x, 0)

// misafirler: katılma sırasıyla kimlikler; kisi: personelin girdiği sayı (0: misafir sayısı)
const hesapla = ({ siparisler, misafirler, kisi, odemeler }) => {
  let toplam = 0
  const kendiPay = {}
  for (const s of siparisler) {
    if (s.durum === 'iptal') continue
    for (const k of s.kalemler) {
      const birim = k.birim_fiyat_kurus + topla(k.fiyat_farklari)
      toplam += birim * k.adet
      // aynı kişilerin paylaştığı adetler birlikte bölünür
      const gruplar = {}
      for (let i = 0; i < k.adet; i++) {
        const secili = misafirler.filter((m) => (k.birim_paylari[i] || []).includes(m))
        const bolenler = secili.length ? secili : [s.misafir]
        const g = gruplar[bolenler.join()] || (gruplar[bolenler.join()] = { bolenler, tutar: 0 })
        g.tutar += birim
      }
      for (const g of Object.values(gruplar)) {
        bol(g.tutar, g.bolenler.length).forEach((p, i) => { kendiPay[g.bolenler[i]] = (kendiPay[g.bolenler[i]] || 0) + p })
      }
    }
  }
  const odenen = topla(odemeler.map((o) => o.tutar_kurus))
  const kalan = Math.max(0, toplam - odenen)
  const misafirinOdedigi = (m) => topla(odemeler.filter((o) => o.misafir === m).map((o) => o.tutar_kurus))
  const kisisiz = misafirinOdedigi('')

  const n = kisi || misafirler.length
  let havuz = kisisiz // adsız ödemeler adsız paylara sırayla sayılır
  const satir = (misafir, pay) => {
    let odedi = 0
    if (misafir) odedi = misafirinOdedigi(misafir)
    else {
      odedi = Math.min(havuz, pay)
      havuz -= odedi
    }
    return { misafir, pay, odenen: odedi }
  }
  // borçların toplamı kalana eşittir: kişi sayısı ya da atama ödemeden sonra değişse de fazlası istenmez
  const borclandir = (satirlar) => {
    let acik = kalan
    return satirlar.map((s) => {
      const borc = Math.max(0, Math.min(s.pay - s.odenen, acik))
      acik -= borc
      return { ...s, borc }
    })
  }
  const kendi = borclandir(misafirler.map((m) => satir(m, kendiPay[m] || 0)))
  havuz = kisisiz
  const esit = borclandir(n ? bol(toplam, n).map((pay, i) => satir(misafirler[i] || null, pay)) : [])
  return { toplam, odenen, kalan, fazla: Math.max(0, odenen - toplam), kisisiz, kisi: n, kendi, esit }
}

module.exports = { bol, hesapla }
