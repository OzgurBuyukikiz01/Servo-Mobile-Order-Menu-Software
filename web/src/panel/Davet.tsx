// Davet bağlantısı (SPEC 2): hesap açılır, istek sahibe düşer; onaya kadar hiçbir veri görünmez.
import { useEffect, useState, type FormEvent } from 'react'
import { servo, ServoHata } from '../api'
import { dilSec } from '../dil'
import { ARAYUZ_DILLERI, metinler, type Metinler } from '../i18n'
import '../siparis.css'
import './panel.css'

const anahtar = window.location.pathname.split('/')[2] ?? ''

export default function Davet() {
  const { dil } = dilSec(ARAYUZ_DILLERI, ARAYUZ_DILLERI, navigator.languages, null)
  const metin = metinler(dil)
  const m = metin.davet
  // undefined: bakılıyor, null: geçersiz
  const [isletme, setIsletme] = useState<string | null>()
  const [bitti, setBitti] = useState(false)
  const [hata, setHata] = useState('')
  useEffect(() => {
    document.documentElement.lang = dil
    document.documentElement.dir = metin.dir
  }, [dil, metin])
  useEffect(() => {
    void servo<{ isletme: string }>('davet', { body: { anahtar } }).then((v) => setIsletme(v.isletme), () => setIsletme(null))
  }, [])

  const katil = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    setHata('')
    try {
      await servo('davet/katil', { body: { anahtar, eposta: f.get('eposta'), parola: f.get('parola') } })
      setBitti(true)
    } catch (e) {
      setHata((e instanceof ServoHata && metin.hata[e.kod as keyof Metinler['hata']]) || metin.hata.genel)
    }
  }

  return (
    <div className="panel">
      <main className="giris-sayfa">
        {isletme === undefined && <p role="status">{metin.yukleniyor}</p>}
        {isletme === null && <p role="alert">{m.gecersiz}</p>}
        {isletme && bitti && (
          <>
            <p role="status">{m.bekle}</p>
            <a href="/panel">{m.panelAc}</a>
          </>
        )}
        {isletme && !bitti && (
          <form className="giris" onSubmit={(e) => void katil(e)}>
            <h1>{isletme}</h1>
            <p>{m.aciklama}</p>
            <label className="alan">
              <span>{metin.panel.eposta}</span>
              <input name="eposta" type="email" required autoComplete="username" />
            </label>
            <label className="alan">
              <span>{m.yeniParola}</span>
              <input name="parola" type="password" required minLength={8} autoComplete="new-password" />
            </label>
            {hata && <p className="hata" role="alert">{hata}</p>}
            <button type="submit" className="ana">{m.katil}</button>
          </form>
        )}
      </main>
    </div>
  )
}
