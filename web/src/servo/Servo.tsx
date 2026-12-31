import { useEffect, useRef } from 'react'
import type { Metinler } from '../i18n'
import eller from './eller.webp'
import notr from './govde-0-notr.webp'
import goz from './govde-1-goz-kapali.webp'
import sevinc from './govde-2-sevinc.webp'
import uzgun from './govde-3-uzgun.webp'
import saskin from './govde-4-saskin.webp'
import kikir from './govde-5-kikirdama.webp'
import somurt from './govde-6-somurtma.webp'
import { servoKur } from './hareket'
import { Isaretler } from './Isaretler'
import { servoOlay } from './tepki'
import './servo.css'

const YUZLER = { goz, sevinc, uzgun, saskin, kikir, somurt }

export function Servo({ metin, dokun }: { metin: Metinler['servo']; dokun?: () => void }) {
  const kok = useRef<HTMLDivElement>(null)
  const sozler = useRef(metin)
  sozler.current = metin // dil değişince cümleler de değişir, hareket yeniden kurulmaz
  useEffect(() => servoKur(kok.current!, () => sozler.current), [])

  return (
    <div className="servo" ref={kok}>
      <p className="balon" role="status" />
      <div className="kap">
        <button type="button" className="servo-dugme" aria-label={metin.etiket} onClick={() => { servoOlay('dokunuldu'); dokun?.() }}>
          <span className="egim">
            <span className="salla">
              <span className="nefes">
                <img className="taban" src={notr} alt="" />
                {Object.entries(YUZLER).map(([ad, src]) => <img key={ad} data-y={ad} src={src} alt="" />)}
                <span className="kuyruk sol"><canvas width={448} height={249} /></span>
                <span className="kuyruk sag"><canvas width={448} height={249} /></span>
              </span>
            </span>
          </span>
        </button>
        <img className="eller" src={eller} alt="" />
        {/* kafayla dönmez: sol üstteki boşlukta durur, saça binmez */}
        <Isaretler />
      </div>
    </div>
  )
}
