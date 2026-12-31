// Yeni dil eklemek = locales/ altına bir JSON çeviri dosyası ve aynı adlı SVG bayrak eklemek.
import tr from './locales/tr.json'

export type Metinler = typeof tr
const dosyalar = import.meta.glob<Metinler>('./locales/*.json', { eager: true, import: 'default' })

export const ARAYUZ_DILLERI = Object.keys(dosyalar).map((yol) => yol.slice('./locales/'.length, -'.json'.length))
export const metinler = (dil: string) => dosyalar[`./locales/${dil}.json`]

const bayraklar = import.meta.glob<string>('./locales/*.svg', { eager: true, query: '?url', import: 'default' })
export const bayrak = (dil: string) => bayraklar[`./locales/${dil}.svg`]
