// Asistan paneli (SPEC 8): hazır sorular, yazı alanı, kısa cevap ve ürün kartları. Fiyat ve alerjen
// cevaptan değil menüden gösterilir. Durum Siparis'te tutulur: ürün penceresi açılınca sohbet kaybolmaz.
import type { RecordModel } from 'pocketbase'
import type { FormEvent } from 'react'
import { metinler, type Metinler } from './i18n'
import { cevirici, fiyatci, siraya, type MenuVerisi } from './Menu'
import notr from './servo/govde-0-notr.webp'
import sevinc from './servo/govde-2-sevinc.webp'
import uzgun from './servo/govde-3-uzgun.webp'

export type Yanit = {
  tur: 'cevap' | 'guvenli' | 'kapsam_disi' | 'alerji' | 'yok' | 'sinir'
  metin?: string; yuz: 'notr' | 'acikmis' | 'dusunuyor' | 'uzgun'; urunler: string[]
  dil?: string // cevabın dili; hazır cümleler de bu dilde
  cok_satan?: string[] // rozet: satış verisinden, sunucu verir
  alerjen?: keyof Metinler['alerjenler'] | null
}
export type Sohbet = { soru: string; yanit?: Yanit } // yanit yoksa bekleniyor

// cevaptaki yüz -> Servo ifadesi (tek yer); acikmis ve dusunuyor görselleri henüz yok
const YUZ: Record<Yanit['yuz'], string> = { notr, acikmis: sevinc, dusunuyor: notr, uzgun }

type Props = {
  veri: MenuVerisi; dil: string; metin: Metinler; katildi: boolean
  sohbet: Sohbet | null; sor: (soru: string) => void; ekle: (urun: RecordModel) => void
}

export function Asistan({ veri, dil, metin, katildi, sohbet, sor, ekle }: Props) {
  const m = metin.asistan
  const cevir = cevirici(veri, dil)
  const fiyat = fiyatci(dil)
  const kategoriler = veri.kategoriler.filter((k) => veri.urunler.some((u) => u.kategori === k.id)).sort(siraya)
  const hazir = kategoriler.length
    ? [m.hazir1, m.hazir2.replace('{kategori}', cevir(kategoriler[0])), m.hazir3.replace('{kategori}', cevir(kategoriler.at(-1)!))]
    : [m.hazir1]
  const yanit = sohbet?.yanit
  const bekliyor = !!sohbet && !yanit
  // sayfa dili değil, sorunun dili
  const cevapMetni = (yanit?.dil && metinler(yanit.dil)) || metin
  const c = cevapMetni.asistan
  const sabit = { cevap: '', guvenli: '', kapsam_disi: c.kapsamDisi, alerji: c.personel, yok: c.yok, sinir: c.sinir }
  const kartlar = (yanit?.urunler ?? []).flatMap((id) => veri.urunler.filter((u) => u.id === id))

  const gonder = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const soru = String(new FormData(e.currentTarget).get('soru')).trim()
    if (soru) sor(soru)
  }

  return (
    <div className="asistan">
      <div className="asistan-ust">
        <img src={YUZ[yanit?.yuz ?? 'notr']} alt="" width={72} />
        <p>{m.uyari}</p>
      </div>
      {!katildi ? <p>{m.katil}</p> : (
        <>
          {/* alan üstte: klavye açılınca görünür kalır */}
          <form onSubmit={gonder}>
            <label className="alan">
              <span>{m.soru}</span>
              <input name="soru" maxLength={300} required autoComplete="off" enterKeyHint="send" />
            </label>
            <button type="submit" className="ana" disabled={bekliyor}>{m.sor}</button>
          </form>
          <div className="hazir">
            {hazir.map((s) => <button key={s} type="button" disabled={bekliyor} onClick={() => sor(s)}>{s}</button>)}
          </div>
          {sohbet && (
            <div role="status" className="yanit">
              <p className="sorulan">{sohbet.soru}</p>
              {bekliyor && <p><span className="sr-only">{m.bekliyor}</span><span className="noktalar" aria-hidden="true">•••</span></p>}
              {yanit?.tur === 'cevap' && <p lang={yanit.dil}>{yanit.metin}</p>}
              {yanit?.tur === 'guvenli' && <p lang={yanit.dil}>{c.guvenli}</p>}
              {yanit?.tur === 'alerji' && yanit.alerjen && kartlar.length > 0 && <p lang={yanit.dil}>{c.icerir.replace('{alerjen}', cevapMetni.alerjenler[yanit.alerjen])}</p>}
              {yanit && sabit[yanit.tur] && <p lang={yanit.dil}><b>{sabit[yanit.tur]}</b></p>}
            </div>
          )}
          {kartlar.length > 0 && (
            <ul className="kartlar">
              {kartlar.map((u) => {
                const alerjenler = (u.alerjenler ?? []) as (keyof Metinler['alerjenler'])[]
                return (
                  <li key={u.id} className="satirlar">
                    <div>
                      <b>{cevir(u)}</b>
                      {yanit?.cok_satan?.includes(u.id) && <span className="durum">{m.cokSatan}</span>}
                      <p>{fiyat(u.fiyat_kurus)}</p>
                      <p>{alerjenler.length ? `${metin.alerjen}: ${alerjenler.map((a) => metin.alerjenler[a]).join(', ')}` : m.alerjenYok}</p>
                      {u.tukendi && <p className="hata">{metin.tukendi}</p>}
                    </div>
                    {!u.tukendi && <button type="button" aria-label={metin.siparis.sepeteEkle} onClick={() => ekle(u)}>+</button>}
                  </li>
                )
              })}
            </ul>
          )}
        </>
      )}
    </div>
  )
}
