import { useEffect, useRef, useState } from 'react'
import { bayrak, metinler } from './i18n'

type Props = { dil: string; diller: string[]; dilDegistir: (dil: string) => void }

// Tek kutu: seçili dilin bayrağı; basınca diğerleri açılır. Ekranda yazı yok, ad yalnızca ekran okuyucuya.
export function DilKutusu({ dil, diller, dilDegistir }: Props) {
  const [acik, setAcik] = useState(false)
  const kutu = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!acik) return
    const disari = (e: Event) => !kutu.current?.contains(e.target as Node) && setAcik(false)
    const kacis = (e: KeyboardEvent) => e.key === 'Escape' && setAcik(false)
    document.addEventListener('pointerdown', disari)
    document.addEventListener('keydown', kacis)
    return () => {
      document.removeEventListener('pointerdown', disari)
      document.removeEventListener('keydown', kacis)
    }
  }, [acik])

  const dugme = (d: string, props: React.ButtonHTMLAttributes<HTMLButtonElement>) => (
    <button key={d} type="button" lang={d} aria-label={metinler(d).dilAdi} {...props}>
      <img src={bayrak(d)} alt="" />
    </button>
  )

  return (
    <div className="dil-kutusu" ref={kutu} role="group" aria-label={metinler(dil).dilSecimi}>
      {dugme(dil, { 'aria-expanded': acik, onClick: () => setAcik(!acik) })}
      {acik && (
        <div className="dil-listesi">
          {diller.filter((d) => d !== dil).map((d) => dugme(d, { onClick: () => { dilDegistir(d); setAcik(false) } }))}
        </div>
      )}
    </div>
  )
}
