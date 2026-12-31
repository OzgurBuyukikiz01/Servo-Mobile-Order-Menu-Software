import { useEffect, useRef, useState } from 'react'
import type PocketBase from 'pocketbase'
import type { RecordModel } from 'pocketbase'
import type { Metinler } from './i18n'
import { karsilamaGerekli } from './karsilama-suresi'
import { BEKLE, elSalla, zipla } from './karsilama-ucusu'
import { vurgu } from './renk'
import elSallamaEl from './servo/el-sallama-el.webp'
import elSallamaGovde from './servo/el-sallama-govde.webp'
import elSallama from './servo/el-sallama.webp'
import { servoOlay } from './servo/tepki'

// Depolama kapalıysa her açılışta çıkar.
const anahtar = (kisaAd: string) => `servo_karsilama:${kisaAd}`
export const karsilanacak = (kisaAd: string) => {
  try { return karsilamaGerekli(localStorage.getItem(anahtar(kisaAd)), Date.now()) } catch { return true }
}

const sakin = () => matchMedia('(prefers-reduced-motion: reduce)').matches

type Props = { isletme: RecordModel; pb: PocketBase; metin: Metinler; hazir: boolean; bitti: () => void }

export function Karsilama({ isletme, pb, metin, hazir, bitti }: Props) {
  const [sureDoldu, setSureDoldu] = useState(false)
  const renk = vurgu(isletme.renk)
  // el sallama bitene kadar (1,65 sn); menü daha gelmediyse gelene kadar durur (boş sayfaya geçmesin)
  const soluyor = sureDoldu && hazir
  const resim = useRef<HTMLSpanElement>(null)
  const el = useRef<HTMLImageElement>(null)

  useEffect(() => {
    // renk, sonraki açılışta sayfa daha yüklenmeden boyanabilsin diye saklanır (index.html)
    try { localStorage.setItem(anahtar(isletme.kisa_ad), JSON.stringify({ an: Date.now(), renk: renk.dolgu, yazi: renk.ustu })) } catch { /* depolama kapalı */ }
    // ön boyamanın işi bitti
    document.documentElement.style.background = ''
    document.documentElement.style.removeProperty('--onboyama-yazi')
    const sallama = sakin() ? [] : elSalla(resim.current!, el.current!)
    const sure = setTimeout(() => setSureDoldu(true), sakin() ? 1500 : BEKLE)
    return () => {
      clearTimeout(sure)
      sallama.forEach((s) => s.cancel())
    }
  }, [])

  // Kapanış: Servo menü kutusunun köşesine zıplar. Gidecek yer yoksa ekran yalnızca solar.
  // Hareket azaltmada ikisi de yok. Dokununca ekran kalkar, Servo yerinde görünür.
  const [kapanis, setKapanis] = useState<'ucuyor' | 'soluyor'>()
  useEffect(() => {
    if (!soluyor) return
    if (sakin()) {
      bitti()
      return
    }
    let son = 0
    let kap: HTMLElement | null = null
    let ucus: Animation | undefined
    const basla = () => {
      kap = document.querySelector('.kap')
      if (!kap) {
        setKapanis('soluyor')
        son = window.setTimeout(bitti, 300)
        return
      }
      kap.style.visibility = 'hidden' // gerçek Servo konunca görünür
      setKapanis('ucuyor')
      ucus = zipla(resim.current!.parentElement!, resim.current!, kap)
      ucus.onfinish = () => {
        kap!.style.visibility = ''
        servoOlay('kondu')
        bitti()
      }
    }
    // Servo menü çizildikten bir kare sonra takılır
    let kare = requestAnimationFrame(() => (kare = requestAnimationFrame(basla)))
    return () => {
      cancelAnimationFrame(kare)
      clearTimeout(son)
      if (ucus) ucus.onfinish = null
      if (kap) kap.style.visibility = ''
    }
  }, [soluyor])

  // aria-hidden: süs ekranı; ekran okuyucu arkadaki menüyü okur.
  return (
    <div
      className={kapanis ? `karsilama ${kapanis}` : 'karsilama'}
      style={{ backgroundColor: kapanis === 'ucuyor' ? 'transparent' : renk.dolgu, color: renk.ustu }}
      onClick={bitti}
      aria-hidden="true"
    >
      {/* logo asıl dosyadan ve kendi boyutunu aşmadan */}
      {isletme.logo ? <img className="logo" src={pb.files.getURL(isletme, isletme.logo)} alt="" /> : <strong>{isletme.ad}</strong>}
      {/* açık zeminli karo: saçın kızılı her işletme renginde seçilsin */}
      <div className="karo">
        <span className="ucan">
          {/* iki katman birlikte zıplar; hareket azaltmada tek parça görsel */}
          <span ref={resim} className="el-sallayan">
            {sakin() ? (
              <img src={elSallama} alt="" width={373} height={249} />
            ) : (
              <>
                <img src={elSallamaGovde} alt="" width={373} height={249} />
                <img ref={el} className="el" src={elSallamaEl} alt="" width={373} height={249} />
              </>
            )}
          </span>
        </span>
      </div>
      <p>{metin.hosgeldiniz}</p>
    </div>
  )
}
