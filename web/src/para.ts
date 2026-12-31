// Elle yazılan tutar ↔ kuruş. Ondalıklı sayı kullanılmaz: lira ve kuruş ayrı ayrı tam sayı okunur.

// "45,5", "45.50", dile göre binlik ayraçlı "1.250,00" / "1,250.00"; tutar değilse null
export function kurusOku(metin: string, dil: string): number | null {
  const s = metin.trim()
  const [ondalik, binlik] = dil === 'tr' ? [',', '\\.'] : ['\\.', ',']
  const m = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(s) ?? new RegExp(`^(\\d{1,3}(?:${binlik}\\d{3})+)(?:${ondalik}(\\d{1,2}))?$`).exec(s)
  if (!m) return null
  const lira = m[1].replace(/[.,]/g, '')
  if (lira.length > 7) return null
  return Number(lira) * 100 + Number((m[2] ?? '').padEnd(2, '0'))
}

export const kurusYaz = (kurus: number, dil: string) =>
  `${Math.floor(kurus / 100)}${dil === 'tr' ? ',' : '.'}${String(kurus % 100).padStart(2, '0')}`
