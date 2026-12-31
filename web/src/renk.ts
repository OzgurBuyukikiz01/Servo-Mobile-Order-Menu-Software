// SPEC "Görsel kimlik": sabit renkler ve işletme rengini okunur tutan kural.
export const TEMA = {
  zemin: '#eef3f5',
  yuzey: '#ffffff',
  metin: '#14303b',
  soluk: '#4d6570',
  cizgi: '#d3dfe4',
} as const

const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
const hex = (c: number[]) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')
const parlaklik = (h: string) =>
  rgb(h)
    .map((v) => v / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    .reduce((t, v, i) => t + v * [0.2126, 0.7152, 0.0722][i], 0)

// WCAG 2 kontrast oranı
export function kontrast(a: string, b: string) {
  const [x, y] = [parlaklik(a), parlaklik(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}

export function vurgu(renk?: string) {
  const dolgu = renk && /^#[0-9a-f]{6}$/i.test(renk) ? renk : TEMA.metin
  // dolgu üstündeki yazı: siyah ya da beyazdan biri her zaman 4,5'i geçer
  const ustu = kontrast(dolgu, '#ffffff') >= kontrast(dolgu, '#000000') ? '#ffffff' : '#000000'
  // zemindeki başlık: 4,5 sağlanana dek metin rengine doğru karıştır
  let yazi: string = dolgu
  for (let t = 1; t <= 20 && kontrast(yazi, TEMA.zemin) < 4.5; t++) {
    yazi = hex(rgb(dolgu).map((v, i) => v + (rgb(TEMA.metin)[i] - v) * (t / 20)))
  }
  const kenar: string = kontrast(dolgu, TEMA.zemin) >= 3 ? dolgu : TEMA.metin
  return { dolgu, ustu, yazi, kenar }
}
