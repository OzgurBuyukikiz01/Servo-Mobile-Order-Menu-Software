// SPEC bölüm 4. Saf kurallar: hem kancalar hem node testi okur.
const DURUMLAR = ['yeni', 'hazirlaniyor', 'hazir', 'teslim', 'iptal']
const SONRAKI = { yeni: 'hazirlaniyor', hazirlaniyor: 'hazir', hazir: 'teslim' }

// personelin durum geçişi: sırayla ilerler; "hazır" ve "teslim"i yalnızca sahip iptal eder.
// yalnız fişle çalışan işletmede "hazır" adımı atlanabilir
const gecisUygun = (eski, yeni, rol, fisle) => {
  if ((rol !== 'garson' && rol !== 'sahip') || DURUMLAR.indexOf(eski) < 0 || eski === 'iptal') return false
  if (yeni === 'iptal') return eski === 'yeni' || eski === 'hazirlaniyor' || rol === 'sahip'
  if (fisle && eski === 'hazirlaniyor' && yeni === 'teslim') return true
  return SONRAKI[eski] === yeni
}

// müşterinin değişikliği ya da iptali: doğrudan uygulanır, isteğe dönüşür ya da reddedilir (null)
const musteriDegisikligi = (durum, bekleyenVar) => {
  if (durum === 'yeni') return 'uygula'
  if (durum === 'hazirlaniyor' && !bekleyenVar) return 'istek'
  return null
}

module.exports = { DURUMLAR, gecisUygun, musteriDegisikligi }
