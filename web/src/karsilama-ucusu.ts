// Karşılama → köşe: Servo el sallar, çömelir, yay çizerek zıplar (docs/SERVO-MASKOT.md bölüm 6; değerler onaylıdır).
// Konma esnemesi ve sevinç katmanlı Servo'dadır ('kondu' olayı).
const COMEL = 140, ZIPLA = 640
export const BEKLE = 350 + 1100 + 200 // el sallamadan önceki bekleme, sallama, sonraki bekleme

const donme = (ne: Element, acilar: number[]) =>
  ne.animate(acilar.map((a) => ({ transform: `rotate(${a}deg)` })), { delay: 350, duration: 1100, easing: 'ease-in-out' })
// Yalnızca el bilekten sallanır, gövde çok hafif eşlik eder. El -3° ile 14° dışına çıkarsa arkasındaki dolgu görünür.
export const elSalla = (govde: Element, el: Element) => [donme(govde, [0, 1.2, -0.8, 1, 0]), donme(el, [0, 14, -3, 13, -3, 11, 0])]

// yol: görseli saran kutu (yer ve boy); resim: iki katmanı saran, esneyen ve eğilen kutu. Hedef, katmanlı Servo'nun tuvali.
export function zipla(yol: Element, resim: Element, hedef: Element) {
  const a = yol.getBoundingClientRect(), b = hedef.getBoundingClientRect()
  const dx = b.left - a.left, dy = b.top - a.top, olcek = b.width / a.width
  const yay = Math.max(70, Math.abs(dy) * 0.35)
  const sure = COMEL + ZIPLA, an = (t: number) => (COMEL + ZIPLA * t) / sure
  const nokta = Array.from({ length: 25 }, (_, i) => {
    const t = i / 24, e = t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) ** 2
    return { offset: an(t), transform: `translate(${dx * e}px, ${dy * e - yay * 4 * t * (1 - t)}px) scale(${1 + (olcek - 1) * e})` }
  })
  resim.animate(
    [
      { offset: 0, transform: 'none', easing: 'ease-out' },
      { offset: an(0), transform: 'scale(1.08, .86)' },
      { offset: an(0.25), transform: 'scale(.93, 1.1) rotate(9deg)' },
      { offset: an(0.6), transform: 'scale(.97, 1.04) rotate(5deg)' },
      { offset: 1, transform: 'scale(1.02, .98) rotate(-4deg)' },
    ],
    { duration: sure, fill: 'forwards' },
  )
  return yol.animate([{ offset: 0, transform: 'none' }, ...nokta], { duration: sure, fill: 'forwards' })
}
