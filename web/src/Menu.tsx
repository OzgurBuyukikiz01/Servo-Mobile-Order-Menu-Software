import type PocketBase from 'pocketbase'
import type { RecordModel } from 'pocketbase'
import { useEffect, useState } from 'react'
import { DilKutusu } from './DilKutusu'
import type { Metinler } from './i18n'
import { vurgu } from './renk'
import { Servo } from './servo/Servo'
import { servoOlay } from './servo/tepki'

export type MenuVerisi = {
  isletme: RecordModel
  masa: RecordModel
  kategoriler: RecordModel[]
  urunler: RecordModel[]
  gruplar: RecordModel[]
  secenekler: RecordModel[]
  ceviriler: RecordModel[]
}

type Props = {
  veri: MenuVerisi; pb: PocketBase; dil: string; metin: Metinler; diller: string[]; dilDegistir: (dil: string) => void
  ekle?: (urun: RecordModel) => void // açık masaya katılmış misafirde; yoksa menü salt okunur
  servoDokun?: () => void // asistan açıksa Servo sohbet panelini açar
  children?: React.ReactNode
}

export const siraya = (a: RecordModel, b: RecordModel) => a.sira - b.sira || a.ad.localeCompare(b.ad, 'tr')

// çevirisi olmayan metin Türkçe aslıyla görünür
export const cevirici = (veri: MenuVerisi, dil: string) => {
  const ceviriler = new Map(veri.ceviriler.map((c) => [`${c.kayit}:${c.dil}:${c.alan}`, c.metin as string]))
  return (kayit: RecordModel, alan: 'ad' | 'aciklama' = 'ad') => ceviriler.get(`${kayit.id}:${dil}:${alan}`) ?? (kayit[alan] as string)
}

// Yalnızca gösterim; kuruş üzerinde hesap yapılmaz.
export const fiyatci = (dil: string) => (kurus: number) =>
  `${new Intl.NumberFormat(dil, { minimumFractionDigits: kurus % 100 ? 2 : 0 }).format(kurus / 100)} ₺`

export function Menu({ veri, pb, dil, metin, diller, dilDegistir, ekle, servoDokun, children }: Props) {
  const { isletme, masa, urunler } = veri
  // ürünü olmayan kategori gösterilmez
  const kategoriler = veri.kategoriler.filter((k) => urunler.some((u) => u.kategori === k.id))
  const [secili, setSecili] = useState(kategoriler[0]?.id)
  const renk = vurgu(isletme.renk)
  // önce menü, sonra Servo: görselleri ilk çizimi bekletmez
  const [servo, setServo] = useState(false)
  useEffect(() => {
    const kare = requestAnimationFrame(() => setServo(true))
    return () => cancelAnimationFrame(kare)
  }, [])

  const cevir = cevirici(veri, dil)
  const fiyat = fiyatci(dil)
  const fark = (kurus: number) => (kurus ? ` ${kurus > 0 ? '+' : '−'}${fiyat(Math.abs(kurus))}` : '')

  const secenekSatiri = (grup: RecordModel) => {
    const siklar = veri.secenekler.filter((s) => s.grup === grup.id).sort(siraya)
    if (!siklar.length) return null
    return <p key={grup.id}>{`${cevir(grup, 'ad')}: ${siklar.map((s) => cevir(s, 'ad') + fark(s.fiyat_farki_kurus)).join(', ')}`}</p>
  }

  const kart = (urun: RecordModel) => {
    const alerjenler = (urun.alerjenler ?? []) as (keyof Metinler['alerjenler'])[]
    const aciklama = cevir(urun, 'aciklama')
    // tepki süs ("Tükendi" zaten yazıyor), bu yüzden tükenen kart düğme değil
    return (
      <li key={urun.id} className={urun.tukendi ? 'urun tukendi' : 'urun'} onClick={urun.tukendi ? () => servoOlay('tukendi') : undefined}>
        {urun.fotograf && (
          <img src={pb.files.getURL(urun, urun.fotograf, { thumb: '240x240' })} alt="" width={72} height={72} loading="lazy" />
        )}
        <div className="bilgi">
          <div className="satir">
            <h3>{cevir(urun, 'ad')}</h3>
            <span className="fiyat">{fiyat(urun.fiyat_kurus)}</span>
          </div>
          {aciklama && <p>{aciklama}</p>}
          {veri.gruplar.filter((g) => g.urun === urun.id).sort(siraya).map(secenekSatiri)}
          {alerjenler.length > 0 && <p className="alerjen">{`${metin.alerjen}: ${alerjenler.map((a) => metin.alerjenler[a]).join(', ')}`}</p>}
          {urun.tukendi && <p className="etiket">{metin.tukendi}</p>}
        </div>
        {ekle && !urun.tukendi && (
          <button type="button" className="ekle" aria-label={`${metin.siparis.sepeteEkle}: ${cevir(urun, 'ad')}`} onClick={() => ekle(urun)}>+</button>
        )}
      </li>
    )
  }

  return (
    <div
      style={{ '--vurgu': renk.dolgu, '--vurgu-ustu': renk.ustu, '--vurgu-yazi': renk.yazi, '--vurgu-kenar': renk.kenar } as React.CSSProperties}
    >
      {/* şerit, Servo ve kategori satırı birlikte yapışır */}
      <div className="yapisik">
        <header className="tabela">
          {isletme.logo && <img className="logo" src={pb.files.getURL(isletme, isletme.logo, { thumb: '0x96' })} alt="" />}
          <h1>{isletme.ad}</h1>
          {/* uzun masa adında yazı küçülür (stil.css) */}
          <p className="masa" style={{ '--harf': masa.ad.length } as React.CSSProperties}>
            {metin.masa} <b>{masa.ad}</b>
          </p>
        </header>
        <div className="ust">
          {servo && <Servo metin={metin.servo} dokun={servoDokun} />}
          {/* dil kutusu kayan şeridin dışında: içinde olsa açılan liste kırpılırdı */}
          <div className="raf">
            <nav className="sekmeler" aria-label={metin.kategoriler}>
              {kategoriler.map((k) => (
                <button key={k.id} type="button" aria-pressed={k.id === secili} onClick={() => setSecili(k.id)}>
                  {cevir(k, 'ad')}
                </button>
              ))}
            </nav>
            {diller.length > 1 && <DilKutusu dil={dil} diller={diller} dilDegistir={dilDegistir} />}
          </div>
        </div>
      </div>
      <main className="govde">
        <div className="kutu">
          {kategoriler.length === 0 && <p className="uyari" role="status">{metin.menuBos}</p>}
          {kategoriler
            .filter((k) => k.id === secili)
            .map((k) => (
              <section key={k.id}>
                <h2>{cevir(k, 'ad')}</h2>
                {/* tükenenler kategorinin sonunda */}
                <ul>{urunler.filter((u) => u.kategori === k.id).sort((a, b) => a.tukendi - b.tukendi || siraya(a, b)).map(kart)}</ul>
              </section>
            ))}
          {kategoriler.length > 0 && <p className="uyari">{metin.alerjiUyarisi}</p>}
        </div>
      </main>
      {children}
    </div>
  )
}
