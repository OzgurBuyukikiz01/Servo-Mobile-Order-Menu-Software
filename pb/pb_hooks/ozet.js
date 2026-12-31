// Satış özeti (SPEC 4.3), saf hesap. Tutarlar kuruş tam sayıdır; burada bölme yoktur.
const GUN = 24 * 60 * 60 * 1000
// shortcut: Türkiye yıl boyu UTC+3; başka ülkeden işletme gelirse işletmeye saat dilimi alanı gerekir
const KAYMA = 3 * 60 * 60 * 1000

// hafta: bugünle birlikte son 7 gün
const baslangiclar = (simdi) => {
  const bugun = Math.floor((simdi + KAYMA) / GUN) * GUN - KAYMA
  return { bugun, hafta: bugun - 6 * GUN }
}

// kalemler: [{ zaman (ms), siparis, urun, ad, adet, birim_kurus }], iptal edilenler verilmez
const ozetle = (kalemler, simdi) => {
  const bas = baslangiclar(simdi)
  const donem = (liste) => ({
    toplam: liste.reduce((t, k) => t + k.adet * k.birim_kurus, 0),
    siparis: Object.keys(liste.reduce((t, k) => { t[k.siparis] = true; return t }, {})).length,
  })
  const hafta = kalemler.filter((k) => k.zaman >= bas.hafta)
  const urunler = {}
  for (const k of hafta) {
    const u = urunler[k.urun] || (urunler[k.urun] = { ad: k.ad, adet: 0 })
    u.adet += k.adet
  }
  return {
    bugun: donem(hafta.filter((k) => k.zaman >= bas.bugun)),
    hafta: donem(hafta),
    cokSatan: Object.values(urunler).sort((a, b) => b.adet - a.adet || (a.ad < b.ad ? -1 : 1)).slice(0, 10),
  }
}

module.exports = { baslangiclar, ozetle }
