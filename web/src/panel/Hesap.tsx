// Hesap ekranı (SPEC 3.3, 5): yöntem, ödemeler, kimin ne yediği. Sistem ödeme almaz, yalnızca işaret tutar.
// Bütün tutarlar sunucudan gelir; burada para toplanmaz ve bölünmez.
import type { RecordModel } from 'pocketbase'
import { useState, type FormEvent } from 'react'
import type { Metinler } from '../i18n'
import { fiyatci } from '../Menu'
import { kurusOku, kurusYaz } from '../para'
import { Adet } from '../Siparis'

type Satir = { misafir: string | null; pay: number; odenen: number; borc: number }
export type Hesap = {
  hareketsiz: boolean
  toplam: number; odenen: number; kalan: number; fazla: number; kisi: number; kisisiz: number
  yontem: 'kendi' | 'esit'; elle: boolean; kendi: Satir[]; esit: Satir[]
  odemeler: { id: string; misafir: string; tutar_kurus: number }[]
}

type Props = {
  masa: string; hesap: Hesap; misafirler: RecordModel[]; siparisler: RecordModel[]; metin: Metinler
  yap: (yol: string, body?: unknown) => Promise<void>; kapatMasa: () => void
}

// tutar payın kalanıyla dolu gelir: tek dokunuş tam ödeme, değiştirilirse parça ödeme
function OdemeFormu({ borc, etiket, metin, odedi }: { borc: number; etiket: string; metin: Metinler; odedi: (kurus: number) => void }) {
  const m = metin.panel
  const [hatali, setHatali] = useState(false)
  const gonder = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const kurus = kurusOku(String(new FormData(e.currentTarget).get('tutar')), document.documentElement.lang)
    setHatali(!kurus)
    if (kurus) odedi(kurus)
  }
  return (
    <form className="odeme" onSubmit={gonder}>
      <input name="tutar" inputMode="decimal" autoComplete="off" aria-label={`${etiket} ${m.tutar}`} defaultValue={kurusYaz(borc, document.documentElement.lang)} />
      <button type="submit">{m.odedi}</button>
      {hatali && <p className="hata" role="alert">{m.tutarYazin}</p>}
    </form>
  )
}

// aynı ürün, fiyat, seçenek ve not tek satırda görünür; adetler yine ayrı ayrı atanır
function grupla(siparisler: RecordModel[]) {
  const gruplar = new Map<string, { kalem: RecordModel; adetler: { kalem: RecordModel; birim: number; ismarlayan: string }[] }>()
  for (const s of siparisler) {
    for (const k of (s.expand?.siparis_kalemleri_via_siparis ?? []) as RecordModel[]) {
      const secenekler = ((k.expand?.kalem_secenekleri_via_siparis_kalemi ?? []) as RecordModel[])
        .map((x) => `${x.secenek}:${x.fiyat_farki_kurus}`).sort()
      const anahtar = JSON.stringify([k.urun, k.birim_fiyat_kurus, secenekler, k.not])
      const g = gruplar.get(anahtar) ?? { kalem: k, adetler: [] }
      for (let birim = 0; birim < k.adet; birim++) g.adetler.push({ kalem: k, birim, ismarlayan: s.misafir })
      gruplar.set(anahtar, g)
    }
  }
  return [...gruplar]
}

export function HesapEkrani({ masa, hesap, misafirler, siparisler, metin, yap, kapatMasa }: Props) {
  const m = metin.panel
  const fiyat = fiyatci(document.documentElement.lang)
  const { yontem } = hesap
  const kilitli = hesap.odemeler.length > 0
  // telefonla katılmamışların adı yok: katılma sırasındaki numarasıyla görünür
  const ad = (id: string | null) => {
    const i = misafirler.findIndex((x) => x.id === id)
    return i < 0 ? undefined : misafirler[i].adsiz ? `${m.kisi} ${i + 1}` : (misafirler[i].takma_ad as string)
  }
  const ode = (misafir: string | null) => (tutar_kurus: number) =>
    void yap(`masa/${masa}/odeme`, { yontem, misafir, tutar_kurus, odenen_kurus: hesap.odenen })

  // eşit bölmede adsız paylar tek satırda; sunucu onları sırayla doldurur
  const satirlar = yontem === 'kendi' ? hesap.kendi : hesap.esit.filter((s) => s.misafir)
  const adsizlar = yontem === 'esit' ? hesap.esit.filter((s) => !s.misafir) : []
  const bekleyen = adsizlar.filter((s) => s.borc > 0)

  return (
    <div className="hesap">
      <div className="ikili yontem">
        {(['kendi', 'esit'] as const).map((y) => (
          <button key={y} type="button" aria-pressed={yontem === y} disabled={kilitli && yontem !== y} onClick={() => void yap(`masa/${masa}/yontem`, { yontem: y })}>
            {y === 'kendi' ? m.kendiYedigi : m.esitBol}
          </button>
        ))}
      </div>
      {kilitli && <p className="aciklama">{m.yontemKilitli}</p>}

      {yontem === 'esit' && (
        <div className="kisi-sayisi">
          <span>{m.kisiSayisi}</span>
          {hesap.elle && <button type="button" onClick={() => void yap(`masa/${masa}/kisi`, { kisi: 0 })}>{m.otomatik} ({misafirler.length})</button>}
          <Adet metin={metin.siparis} adet={hesap.kisi} enAz={1} degistir={(kisi) => void yap(`masa/${masa}/kisi`, { kisi })} />
        </div>
      )}

      <p className="toplam"><span>{m.toplam}</span> <b>{fiyat(hesap.toplam)}</b></p>
      <p className="toplam"><span>{m.odenen}</span> <b>{fiyat(hesap.odenen)}</b></p>
      <p className="toplam"><span>{m.kalan}</span> <b data-kalan>{fiyat(hesap.kalan)}</b></p>
      {hesap.fazla > 0 && <p className="hata">{m.fazla}: {fiyat(hesap.fazla)}</p>}

      <ul className="paylar">
        {satirlar.map((s) => {
          const kisi = misafirler.find((x) => x.id === s.misafir)
          return (
            <li key={s.misafir} className="pay" data-kisi={ad(s.misafir)}>
              <div className="ikili">
                <b>{ad(s.misafir)}</b>
                <span>{fiyat(s.pay)}</span>
                {s.pay > 0 && s.odenen >= s.pay && <b className="odendi">{m.odendi}</b>}
              </div>
              {s.odenen > 0 && s.odenen < s.pay && <p>{m.odenen} {fiyat(s.odenen)} · {m.kalan} {fiyat(s.borc)}</p>}
              {s.borc > 0 && <OdemeFormu key={`${s.borc}-${hesap.odenen}`} borc={s.borc} etiket={ad(s.misafir)!} metin={metin} odedi={ode(s.misafir)} />}
              {kisi?.adsiz && !hesap.odemeler.some((o) => o.misafir === kisi.id) && (
                <button type="button" className="sil" onClick={() => void yap(`misafir/${kisi.id}/sil`)}>{m.kisiSil}</button>
              )}
            </li>
          )
        })}
        {adsizlar.length > 0 && (
          <li className="pay" data-kisi={m.adsizPaylar}>
            <div className="ikili">
              <b>{m.adsizPaylar}</b>
              <span>{bekleyen.length} / {adsizlar.length} {m.odenmedi}</span>
              {!bekleyen.length && hesap.toplam > 0 && <b className="odendi">{m.odendi}</b>}
            </div>
            {bekleyen[0] && (
              <>
                {bekleyen[0].odenen > 0 && <p>{m.odenen} {fiyat(bekleyen[0].odenen)} · {m.kalan} {fiyat(bekleyen[0].borc)}</p>}
                <OdemeFormu key={`${bekleyen[0].borc}-${hesap.odenen}`} borc={bekleyen[0].borc} etiket={m.adsizPaylar} metin={metin} odedi={ode(null)} />
              </>
            )}
          </li>
        )}
      </ul>
      {yontem === 'kendi' && <button type="button" onClick={() => void yap(`masa/${masa}/adsiz`)}>{m.kisiEkle}</button>}

      {yontem === 'kendi' && misafirler.length > 1 && (
        <section aria-label={m.kimYedi}>
          <h3>{m.kimYedi}</h3>
          {grupla(siparisler).map(([anahtar, g]) => {
            const secili = g.adetler.map(({ kalem, birim, ismarlayan }) => {
              const s = ((kalem.birim_paylari?.[birim] ?? []) as string[]).filter((x) => ad(x))
              return s.length ? s : [ismarlayan]
            })
            const ozet = misafirler.map((x) => [x.id, secili.filter((s) => s.includes(x.id)).length] as const)
              .filter(([, n]) => n).map(([id, n]) => (n > 1 ? `${ad(id)} ${n}` : ad(id))).join(', ')
            return (
              // aynı adlı details: aynı anda tek satır açık kalır
              <details key={anahtar} name="kim-yedi" className="kim">
                <summary><b>{g.adetler.length} × {g.kalem.expand?.urun?.ad}</b> <span>{ozet}</span></summary>
                {g.adetler.map(({ kalem, birim }, i) => (
                  <div key={`${kalem.id}-${birim}`} className="adet-satiri" role="group" aria-label={`${i + 1}. ${kalem.expand?.urun?.ad}`}>
                    {g.adetler.length > 1 && <span>{i + 1}.</span>}
                    {misafirler.map((x) => (
                      <button
                        key={x.id}
                        type="button"
                        aria-pressed={secili[i].includes(x.id)}
                        onClick={() => void yap(`kalem/${kalem.id}/paylas`, { birim, misafir: x.id, secili: !secili[i].includes(x.id) })}
                      >
                        {ad(x.id)}
                      </button>
                    ))}
                  </div>
                ))}
              </details>
            )
          })}
        </section>
      )}

      {hesap.odemeler.length > 0 && (
        <ul className="odemeler">
          {hesap.odemeler.map((o) => (
            <li key={o.id} className="satirlar">
              <span>{ad(o.misafir) ?? m.kisisiz}: {fiyat(o.tutar_kurus)}</span>
              <button type="button" onClick={() => void yap(`odeme/${o.id}/sil`)}>{m.geriAl}</button>
            </li>
          ))}
        </ul>
      )}

      <button type="button" onClick={kapatMasa}>{m.kapat}</button>
    </div>
  )
}
