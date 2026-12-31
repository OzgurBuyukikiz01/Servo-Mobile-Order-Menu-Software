// Personel paneli (SPEC 3.3) ve mutfak ekranı (SPEC 3.4): aynı giriş, aynı canlı veri.
// Okuma koleksiyon kurallarıyla (yalnız kendi işletmesi), yazma /api/servo/personel rotalarıyla.
import type { RecordModel } from 'pocketbase'
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { servo, ServoHata } from '../api'
import { dilSec } from '../dil'
import { ARAYUZ_DILLERI, metinler, type Metinler } from '../i18n'
import { fiyatci } from '../Menu'
import { Pencere } from '../Siparis'
import { HesapEkrani, type Hesap } from './Hesap'
import { Parola } from './Parola'
import { pb } from './oturum'
import { Yonetim, type Bolum } from './Yonetim'
import '../siparis.css'
import './panel.css'

const CANLI = ['masa_oturumlari', 'cagrilar', 'siparisler', 'siparis_kalemleri', 'urunler', 'misafirler', 'odeme_isaretleri']
const SONRAKI = { yeni: ['hazirlaniyor', 'hazirlaniyorYap'], hazirlaniyor: ['hazir', 'hazirYap'], hazir: ['teslim', 'teslimYap'] } as const

type Fis = { id: string; masa: string; tur: 'siparis' | 'degisiklik' | 'iptal'; olusturma: string }

type Veri = Record<'masalar' | 'oturumlar' | 'cagrilar' | 'urunler' | 'siparisler' | 'misafirler', RecordModel[]> & {
  hesaplar: Record<string, Hesap>
  gecikenler: Fis[]
  dolanlar: Fis[] // 30 dakikayı geçti: kendiliğinden basılmaz
  dogrulanamayanlar: Fis[] // yazıcı basımdan sonra sustu: kendiliğinden yeniden basılmaz
}

async function yukle(yazici: boolean): Promise<Veri> {
  const liste = (tablo: string, filter = '', sort = '', expand = '') => pb.collection(tablo).getFullList({ filter, sort, expand })
  const [masalar, oturumlar, cagrilar, urunler, siparisler, misafirler, { hesaplar }, { gecikenler, dolanlar, dogrulanamayanlar }] = await Promise.all([
    liste('masalar'),
    liste('masa_oturumlari', 'durum = "acik"'),
    liste('cagrilar', 'durum = "bekliyor"', 'olusturma'),
    liste('urunler', 'aktif = true', 'ad'),
    liste('siparisler', 'oturum.durum = "acik" && durum != "iptal"', 'olusturma',
      'misafir,oturum,siparis_kalemleri_via_siparis.urun,siparis_kalemleri_via_siparis.kalem_secenekleri_via_siparis_kalemi.secenek'),
    liste('misafirler', 'oturum.durum = "acik"', 'olusturma,id'),
    // toplam ve paylar tek yerde, sunucuda hesaplanır
    servo<{ hesaplar: Record<string, Hesap> }>('personel/hesaplar', { token: pb.authStore.token }, 'GET'),
    yazici ? servo<Pick<Veri, 'gecikenler' | 'dolanlar' | 'dogrulanamayanlar'>>('personel/yazici', { token: pb.authStore.token }, 'GET') : { gecikenler: [], dolanlar: [], dogrulanamayanlar: [] },
  ])
  masalar.sort((a, b) => a.ad.localeCompare(b.ad, 'tr', { numeric: true }))
  return { masalar, oturumlar, cagrilar, urunler, siparisler, misafirler, hesaplar, gecikenler, dolanlar, dogrulanamayanlar }
}

export default function Panel({ mutfak }: { mutfak: boolean }) {
  const [kimlik, setKimlik] = useState(pb.authStore.isValid ? pb.authStore.record : null)
  const { dil } = dilSec(ARAYUZ_DILLERI, ARAYUZ_DILLERI, navigator.languages, null)
  const metin = metinler(dil)
  useEffect(() => {
    document.documentElement.lang = dil
    document.documentElement.dir = metin.dir
  }, [dil, metin])
  useEffect(() => pb.authStore.onChange(() => setKimlik(pb.authStore.isValid ? pb.authStore.record : null)), [])

  return <div className="panel">{kimlik ? <Salon key={kimlik.id} kimlik={kimlik.id} metin={metin} mutfak={mutfak} /> : <Giris metin={metin} />}</div>
}

function Giris({ metin }: { metin: Metinler }) {
  const m = metin.panel
  const [hata, setHata] = useState('')
  const gir = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    setHata('')
    try {
      await pb.collection('users').authWithPassword(String(f.get('eposta')), String(f.get('parola')))
    } catch {
      setHata(m.girisHatasi)
    }
  }
  return (
    <form className="giris" onSubmit={(e) => void gir(e)}>
      <h1>{m.baslik}</h1>
      <label className="alan">
        <span>{m.eposta}</span>
        <input name="eposta" type="email" required autoComplete="username" />
      </label>
      <label className="alan">
        <span>{m.parola}</span>
        <input name="parola" type="password" required autoComplete="current-password" />
      </label>
      {hata && <p className="hata" role="alert">{hata}</p>}
      <button type="submit" className="ana">{m.giris}</button>
    </form>
  )
}

function Salon({ kimlik, metin, mutfak }: { kimlik: string; metin: Metinler; mutfak: boolean }) {
  const m = metin.panel
  const [personel, setPersonel] = useState<RecordModel | null>()
  const [veri, setVeri] = useState<Veri>()
  const [hata, setHata] = useState('')
  const [hesapMasa, setHesapMasa] = useState('')
  const [bolum, setBolum] = useState<'salon' | Bolum>('salon')

  // fiş yazıcısı isteğe bağlı ektir; "yalnız fişle" onun üstüne bir sahip ayarıdır
  const yazici = !!personel?.expand?.isletme?.yazici_acik
  const fisle = yazici && !!personel?.expand?.isletme?.yalniz_fis

  // yenilemeler üst üste binebilir; geç dönen eski cevap yenisinin üstüne yazmasın
  const sira = useRef(0)
  const yenile = useCallback(() => {
    const bu = ++sira.current
    return yukle(yazici)
      .then((v) => { if (bu === sira.current) setVeri(v) })
      .catch(() => { /* sonraki olayda ya da turda yeniden */ })
  }, [yazici])

  // bekleyen ve pasif personel hiçbir kayıt göremez
  const personelYukle = useCallback(() => {
    pb.collection('personel')
      .getFirstListItem(pb.filter('kullanici = {:k}', { k: kimlik }), { expand: 'isletme' })
      .then(setPersonel, () => setPersonel(null))
  }, [kimlik])
  useEffect(personelYukle, [personelYukle])

  useEffect(() => {
    if (!personel || personel.parola_zorunlu) return
    let bekle = 0
    const sonra = () => {
      if (document.hidden) return
      clearTimeout(bekle)
      bekle = window.setTimeout(yenile, 100) // bir işlemin olayları birlikte gelir
    }
    void yenile()
    for (const tablo of CANLI) void pb.collection(tablo).subscribe('*', sonra)
    // bağlantı kopup yeniden kurulunca arada kaçanlar yüklenir
    const birak = pb.realtime.subscribe('PB_CONNECT', sonra)
    // geçen süre ve kendiliğinden kapanan masalar; görünmeyen sekme sormaz, görünür olunca bir kez sorar
    let tur = 0
    const gorunurluk = () => {
      clearInterval(tur)
      if (document.hidden) return
      tur = window.setInterval(yenile, 30_000)
    }
    const geldi = () => {
      gorunurluk()
      if (!document.hidden) void yenile()
    }
    gorunurluk()
    document.addEventListener('visibilitychange', geldi)
    return () => {
      clearTimeout(bekle)
      clearInterval(tur)
      document.removeEventListener('visibilitychange', geldi)
      for (const tablo of CANLI) void pb.collection(tablo).unsubscribe('*')
      void birak.then((f) => f())
    }
  }, [personel, yenile])

  const yap = async (yol: string, body?: unknown) => {
    setHata('')
    try {
      await servo(`personel/${yol}`, { token: pb.authStore.token, body })
    } catch (e) {
      setHata((e instanceof ServoHata && metin.hata[e.kod as keyof Metinler['hata']]) || metin.hata.genel)
    }
    void yenile()
  }

  const cikis = <button type="button" onClick={() => pb.authStore.clear()}>{m.cikis}</button>
  if (personel === null) return <main><p role="alert">{m.yetkiYok}</p>{cikis}</main>
  // komutla verilen ilk parola: değiştirilmeden hiçbir veri gelmez (sunucu da kapatır)
  if (personel?.parola_zorunlu) {
    return (
      <main className="giris">
        <h1>{m.parolaDegistir}</h1>
        <p>{m.parolaZorunlu}</p>
        <Parola metin={metin} bitti={personelYukle} />
        {cikis}
      </main>
    )
  }
  if (!personel || !veri) return <main><p role="status">{metin.yukleniyor}</p></main>

  const masaAdi = (id: string) => `${metin.masa} ${veri.masalar.find((x) => x.id === id)?.ad ?? ''}`
  const fiyat = fiyatci(document.documentElement.lang)
  const kapatMasa = (id: string, kalan: number) =>
    confirm(kalan ? `${m.kapatOnay} ${m.kalan}: ${fiyat(kalan)}` : m.kapatOnay) && void yap(`masa/${id}/kapat`)
  const hesapOturumu = veri.oturumlar.find((o) => o.masa === hesapMasa)
  const bekleyen = veri.siparisler.filter((s) => s.durum !== 'teslim')
  const teslim = veri.siparisler.filter((s) => s.durum === 'teslim')

  const siparisKarti = (s: RecordModel) => {
    const istek = s.degisiklik_istegi as { iptal?: boolean; kalemler?: { id: string; adet: number; not: string }[] } | null
    const kalemler = (s.expand?.siparis_kalemleri_via_siparis ?? []) as RecordModel[]
    const sonraki = fisle && !mutfak && s.durum === 'hazirlaniyor'
      ? (['teslim', 'teslimEt'] as const) // yalnız fişle: "hazır" adımını sunucu geçer
      : SONRAKI[s.durum as keyof typeof SONRAKI]
    const iptalEdebilir = s.durum === 'yeni' || s.durum === 'hazirlaniyor' || personel.rol === 'sahip'
    return (
      <li key={s.id} className="kart" data-siparis={s.id}>
        <h3>{masaAdi(s.expand?.oturum?.masa)} · {s.expand?.misafir?.takma_ad} <span className="durum" data-durum={s.durum}>{metin.durum[s.durum as keyof Metinler['durum']]}</span></h3>
        <ul>
          {kalemler.map((k) => (
            <li key={k.id}>
              <b>{k.adet} × {k.expand?.urun?.ad}</b>
              <p>{[...(k.expand?.kalem_secenekleri_via_siparis_kalemi ?? []).map((x: RecordModel) => x.expand?.secenek?.ad), k.not].filter(Boolean).join(' · ')}</p>
            </li>
          ))}
        </ul>
        {istek && (
          <div className="istek">
            <b>{istek.iptal ? m.iptalIstegi : m.degisiklik}</b>
            {istek.kalemler?.map((x) => (
              <p key={x.id}>{x.adet} × {kalemler.find((k) => k.id === x.id)?.expand?.urun?.ad}{x.not && ` · ${x.not}`}</p>
            ))}
            <div className="ikili">
              <button type="button" onClick={() => void yap(`siparis/${s.id}/istek`, { karar: 'reddet' })}>{m.reddet}</button>
              <button type="button" className="ana" onClick={() => void yap(`siparis/${s.id}/istek`, { karar: 'onayla' })}>{m.onayla}</button>
            </div>
          </div>
        )}
        <div className="ikili">
          {!mutfak && iptalEdebilir && (
            <button type="button" onClick={() => confirm(m.iptalOnay) && void yap(`siparis/${s.id}/durum`, { durum: 'iptal' })}>{m.iptal}</button>
          )}
          {sonraki && !(mutfak && s.durum === 'hazir') && (
            <button type="button" className="ana" disabled={!!istek && s.durum === 'hazirlaniyor'} onClick={() => void yap(`siparis/${s.id}/durum`, { durum: sonraki[0] })}>
              {m[sonraki[1]]}
            </button>
          )}
        </div>
        {yazici && !mutfak && s.durum !== 'yeni' && (
          <button type="button" onClick={() => void yap(`siparis/${s.id}/yeniden-bas`)}>{m.yenidenBas}</button>
        )}
      </li>
    )
  }

  const ust = (
    <>
      <header>
        <h1>{personel.expand?.isletme?.ad}{mutfak && ` · ${m.mutfak}`}</h1>
        <a href={mutfak ? '/panel' : '/mutfak'}>{mutfak ? m.salon : m.mutfak}</a>
        {cikis}
      </header>
      {!mutfak && personel.rol === 'sahip' && (
        <nav className="bolumler" aria-label={m.bolumler}>
          {(['salon', 'menu', 'ekip', 'ozet', 'ayarlar'] as const).map((b) => (
            <button key={b} type="button" aria-pressed={bolum === b} onClick={() => setBolum(b)}>{b === 'salon' ? m.salon : metin.yonetim[b]}</button>
          ))}
        </nav>
      )}
      {hata && <p className="hata" role="alert">{hata}</p>}
    </>
  )

  if (mutfak) {
    // mutfak yalnızca hazırlanacakları görür, geliş sırasıyla
    const hazirlanacak = bekleyen.filter((s) => s.durum !== 'hazir')
    return (
      <main className="mutfak">
        {ust}
        {!hazirlanacak.length && <p>{m.mutfakBos}</p>}
        <ul className="siparisler">{hazirlanacak.map(siparisKarti)}</ul>
      </main>
    )
  }

  if (bolum !== 'salon' && personel.expand?.isletme) {
    return (
      <main>
        {ust}
        <Yonetim bolum={bolum} isletme={personel.expand.isletme} metin={metin} yenileIsletme={personelYukle} />
      </main>
    )
  }

  return (
    <main>
      {ust}
      {([['gecikenler', m.fisGecikti, m.fisGeciktiNe], ['dolanlar', m.fisDoldu, m.fisDolduNe], ['dogrulanamayanlar', m.fisDogrulanamadi, m.fisDogrulanamadiNe]] as const).map(([ad, baslik, ne]) =>
        veri[ad].length > 0 && (
          <section key={ad} aria-label={baslik}>
            <h2>{baslik}</h2>
            <ul className="masalar">
              {veri[ad].map((f) => (
                <li key={f.id} className={ad === 'dolanlar' ? 'kart' : 'kart talepli'}>
                  <h3>{metin.masa} {f.masa}</h3>
                  <p>{m.fisTur[f.tur]} · {new Date(f.olusturma).toLocaleTimeString(document.documentElement.lang, { hour: '2-digit', minute: '2-digit' })}</p>
                  {ad !== 'gecikenler' && <button type="button" onClick={() => void yap(`fis/${f.id}/yeniden-bas`)}>{m.yenidenBas}</button>}
                </li>
              ))}
            </ul>
            <p className="fis-notu">{ne}</p>
          </section>
        ))}
      {veri.cagrilar.length > 0 && (
        <section aria-label={m.cagrilar}>
          <h2>{m.cagrilar}</h2>
          <ul className="masalar">
            {veri.cagrilar.map((c) => (
              <li key={c.id} className="kart talepli">
                <h3>{masaAdi(c.masa)}</h3>
                <p>{c.tur === 'hesap' ? m.cagriHesap : m.cagriGarson}</p>
                <button type="button" onClick={() => void yap(`cagri/${c.id}`)}>{m.tamam}</button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section aria-label={m.masalar}>
        <h2>{m.masalar}</h2>
        <ul className="masalar">
          {veri.masalar.map((masa) => {
            const oturum = veri.oturumlar.find((o) => o.masa === masa.id)
            const acikSiparis = bekleyen.filter((s) => s.expand?.oturum?.masa === masa.id).length
            const hesap = oturum && veri.hesaplar[oturum.id]
            // henüz hiçbir siparişi kabul edilmemiş masa: personel ilk siparişte masaya bakar
            const yeni = !!oturum && !veri.siparisler.some((s) => s.oturum === oturum.id && s.durum !== 'yeni')
            const dakika = oturum?.acilis ? Math.max(0, Math.floor((Date.now() - Date.parse(oturum.acilis)) / 60000)) : null
            return (
              <li key={masa.id} className={yeni ? 'kart talepli' : hesap?.hareketsiz ? 'kart hareketsiz' : 'kart'} aria-label={masaAdi(masa.id)}>
                <h3>{masaAdi(masa.id)}</h3>
                <p>{oturum ? `${m.acik} · ${acikSiparis} ${m.acikSiparis}` : m.kapali}</p>
                {yeni && <p><b>{m.yeniAcildi}</b></p>}
                {hesap?.hareketsiz && <p><b>{m.hareketsiz}</b></p>}
                {hesap && (
                  <>
                    {dakika !== null && (
                      <p>{m.oturdu} {new Date(oturum.acilis).toLocaleTimeString(document.documentElement.lang, { hour: '2-digit', minute: '2-digit' })} · {dakika} {m.dk}</p>
                    )}
                    <p>{hesap.kisi} {m.kisiEk} · <b>{fiyat(hesap.toplam)}</b></p>
                  </>
                )}
                {oturum ? (
                  <div className="ikili">
                    <button type="button" className="ana" onClick={() => { setHata(''); setHesapMasa(masa.id) }}>{m.hesap}</button>
                    <button type="button" onClick={() => kapatMasa(masa.id, hesap?.kalan ?? 0)}>{m.kapat}</button>
                  </div>
                ) : (
                  <button type="button" onClick={() => void yap(`masa/${masa.id}/ac`)}>{m.ac}</button>
                )}
              </li>
            )
          })}
        </ul>
      </section>
      <section aria-label={m.siparisler}>
        <h2>{m.siparisler}</h2>
        {!bekleyen.length && <p>{m.yok}</p>}
        <ul className="siparisler">{bekleyen.map(siparisKarti)}</ul>
        {teslim.length > 0 && (
          <details>
            <summary>{m.teslimEdilenler} ({teslim.length})</summary>
            <ul className="siparisler">{teslim.map(siparisKarti)}</ul>
          </details>
        )}
      </section>
      {hesapOturumu && veri.hesaplar[hesapOturumu.id] && (
        <Pencere baslik={`${masaAdi(hesapMasa)} · ${m.hesap}`} kapat={() => setHesapMasa('')} kapatYazi={metin.siparis.kapat}>
          {hata && <p className="hata" role="alert">{hata}</p>}
          <HesapEkrani
            masa={hesapMasa}
            hesap={veri.hesaplar[hesapOturumu.id]}
            misafirler={veri.misafirler.filter((x) => x.oturum === hesapOturumu.id)}
            siparisler={veri.siparisler.filter((s) => s.oturum === hesapOturumu.id)}
            metin={metin}
            yap={yap}
            kapatMasa={() => kapatMasa(hesapMasa, veri.hesaplar[hesapOturumu.id].kalan)}
          />
        </Pencere>
      )}
      <details className="urunler">
        <summary>{m.urunler}</summary>
        <ul>
          {veri.urunler.map((u) => (
            <li key={u.id} className="satirlar">
              <div>
                <b>{u.ad}</b>
                {u.tukendi && <p>{metin.tukendi}</p>}
              </div>
              <button type="button" onClick={() => void yap(`urun/${u.id}/tukendi`, { tukendi: !u.tukendi })}>
                {u.tukendi ? m.satisaAc : m.tukendiYap}
              </button>
            </li>
          ))}
        </ul>
      </details>
      <details>
        <summary>{m.parolaDegistir}</summary>
        <Parola metin={metin} />
      </details>
    </main>
  )
}
