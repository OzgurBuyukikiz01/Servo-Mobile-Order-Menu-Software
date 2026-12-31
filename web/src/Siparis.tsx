// Müşterinin sipariş akışı (SPEC 3.1): takma ad (ilk misafir masayı açar) → sepet → gönder → değiştir.
// Sunucu masaya boş bir "değişti" haberi yollar, telefon durumu rotadan sorar. Fiyat burada yalnızca gösterilir.
import type { RecordModel } from 'pocketbase'
import { useCallback, useEffect, useRef, useState, type ComponentProps, type FormEvent } from 'react'
import { servo, ServoHata } from './api'
import { Asistan, type Sohbet, type Yanit } from './Asistan'
import type { Metinler } from './i18n'
import { cevirici, fiyatci, Menu, siraya } from './Menu'
import { servoOlay } from './servo/tepki'
import './siparis.css'

type Satir = { urun: string; ad: string; adet: number; not: string; secenekler: string[] }
// telefonda işletme ve masa başına saklanır; zaman son sepet hareketidir (SPEC 3.7)
type Sakli = { oturum: string; zaman: number; satirlar: Satir[] }
const SEPET_OMRU = 12 * 60 * 60_000
type SiparisKaydi = {
  id: string; durum: keyof Metinler['durum']; benim: boolean; takma_ad: string
  istek: { iptal?: boolean } | null
  kalemler: { id: string; urun: string; adet: number; not: string; secenekler: { secenek: string }[] }[]
}
type Masa = {
  // bekleme: bu cihazın masayı yeniden açabilmesine kalan saniye
  acik: boolean; bekleme: number; oturum: string | null
  misafir: { id: string; takma_ad: string } | null; siparisler: SiparisKaydi[]; cagrilar: ('garson' | 'hesap')[]
  hesap: { toplam: number; payim: number; odenen: number; borcum: number } | null
  sepet_sil?: boolean // saklanan sepetin masasını personel kapattı
  asistan?: boolean // açık, ayarlı ve bugünkü sınır dolmamış
}

const oku = (anahtar: string) => { try { return localStorage.getItem(anahtar) } catch { return null } }
const yaz = (anahtar: string, deger: string | null) => {
  try { deger === null ? localStorage.removeItem(anahtar) : localStorage.setItem(anahtar, deger) } catch { /* depolama kapalı */ }
}

const sakliSepet = (ad: string): Sakli | null => {
  try {
    const s = JSON.parse(oku(ad) ?? 'null') as Sakli | null
    if (!Array.isArray(s?.satirlar)) return null
    if (Date.now() - s.zaman < SEPET_OMRU) return s // zamanı olmayan kayıt da geçersiz
    yaz(ad, null)
    return null
  } catch { return null } // bozuk kayıt
}

// masayı yeniden açma beklemesi cihaza göredir: rastgele anahtar telefonda kalır, sunucu özetini tutar.
// (crypto.randomUUID şifresiz yerel adreste yoktur.)
let cihazBellek = ''
const cihazAnahtari = () => {
  cihazBellek ||= oku('servo_cihaz') || Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(16).padStart(2, '0')).join('')
  yaz('servo_cihaz', cihazBellek)
  return cihazBellek
}

// yerel <dialog>: odak tuzağı ve Escape tarayıcıdan
export function Pencere({ baslik, kapat, kapatYazi, sinif, children }: { baslik: string; kapat: () => void; kapatYazi: string; sinif?: string; children: React.ReactNode }) {
  const kutu = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (!kutu.current!.open) kutu.current!.showModal()
    kutu.current!.focus() // yoksa ilk düğme ("Kapat") odak çerçevesiyle açılır
  }, [])
  return (
    <dialog ref={kutu} tabIndex={-1} className={sinif ? `pencere ${sinif}` : 'pencere'} onClose={kapat} aria-label={baslik}>
      <header>
        <h2>{baslik}</h2>
        <button type="button" onClick={kapat}>{kapatYazi}</button>
      </header>
      {children}
    </dialog>
  )
}

export function Adet({ adet, degistir, enAz, metin }: { adet: number; degistir: (n: number) => void; enAz: number; metin: Metinler['siparis'] }) {
  return (
    <span className="adet">
      <button type="button" aria-label={metin.azalt} disabled={adet <= enAz} onClick={() => degistir(adet - 1)}>−</button>
      <output aria-label={metin.adet}>{adet}</output>
      <button type="button" aria-label={metin.artir} disabled={adet >= 50} onClick={() => degistir(adet + 1)}>+</button>
    </span>
  )
}

// haber kaçarsa diye yavaş bir yedek sorgu
const YEDEK_SORGU = 30_000

type Props = Omit<ComponentProps<typeof Menu>, 'ekle' | 'children'> & { qr: string; urunleriYenile: () => void }

export function Siparis({ qr, urunleriYenile, ...menu }: Props) {
  const { veri, pb, dil, metin } = menu
  const m = metin.siparis
  const anahtarAdi = `servo_misafir:${qr}`
  const [anahtar, setAnahtar] = useState(() => oku(anahtarAdi))
  const [masa, setMasa] = useState<Masa>()
  const [pencere, setPencere] = useState<'sepet' | 'siparisler' | 'cagri' | 'asistan' | RecordModel | null>(null)
  const [sohbet, setSohbet] = useState<Sohbet | null>(null)
  const [sepet, setSepet] = useState<Satir[]>([])
  const [hata, setHata] = useState('')
  const [mesgul, setMesgul] = useState(false)
  const [cikan, setCikan] = useState('') // sepetten ayıklanan ürünler
  const sira = useRef(0)
  const sepetAdi = `servo_sepet:${veri.isletme.id}:${veri.masa.id}`

  const yenile = useCallback(async () => {
    const bu = ++sira.current
    try {
      const vardi = oku(sepetAdi) !== null
      const sakli = sakliSepet(sepetAdi)
      if (vardi && !sakli) setSepet([]) // süresi doldu: açık kalan sayfada da düşer
      const yeni = await servo<Masa>('oturum', { qr, misafir: anahtar, cihaz: cihazAnahtari(), sepet: sakli?.oturum }, 'GET')
      if (bu !== sira.current) return // daha yeni bir soru yolda
      if (yeni.sepet_sil) yaz(sepetAdi, null)
      // oturum kapandıysa misafir anahtarı geçersizdir
      if (anahtar && !yeni.misafir) {
        yaz(anahtarAdi, null)
        setAnahtar(null)
      }
      setMasa(yeni)
    } catch { /* bağlantı yok: sonraki turda yeniden sorulur */ }
  }, [qr, anahtar, anahtarAdi, sepetAdi])

  // abonelik bir kez kurulur; haberler her zaman güncel işlevleri çağırır
  const guncel = useRef({ yenile, urunleriYenile })
  guncel.current = { yenile, urunleriYenile }
  useEffect(() => { void yenile() }, [yenile])

  useEffect(() => {
    // görünmeyen sekme sormaz; görünür olunca bir kez sorulur
    const sor = () => { if (!document.hidden) void guncel.current.yenile() }
    const urunSor = () => { if (!document.hidden) guncel.current.urunleriYenile() }
    let tur = 0
    const gorunurluk = () => {
      clearInterval(tur)
      if (document.hidden) return
      tur = window.setInterval(sor, YEDEK_SORGU)
    }
    const geldi = () => {
      gorunurluk()
      sor()
      urunSor()
    }
    gorunurluk()
    document.addEventListener('visibilitychange', geldi)
    const abonelikler = [
      pb.realtime.subscribe(`servo/masa/${veri.masa.id}`, sor),
      pb.realtime.subscribe(`servo/isletme/${veri.isletme.id}`, urunSor),
      // bağlantı yeniden kurulunca arada kaçanlar sorulur
      pb.realtime.subscribe('PB_CONNECT', () => { sor(); urunSor() }),
    ]
    return () => {
      clearInterval(tur)
      document.removeEventListener('visibilitychange', geldi)
      for (const a of abonelikler) void a.then((birak) => birak()).catch(() => { /* bağlantı zaten yok */ })
    }
  }, [pb, veri.masa.id, veri.isletme.id])

  // bekleme bitince hemen sorulur
  useEffect(() => {
    if (!masa?.bekleme) return
    const t = window.setTimeout(() => void yenile(), masa.bekleme * 1000 + 500)
    return () => clearTimeout(t)
  }, [masa, yenile])

  const oturum = masa?.misafir ? masa.oturum! : null
  const cevir = cevirici(veri, dil)
  useEffect(() => {
    document.documentElement.dataset.oturum = oturum ?? ''
    const sakli = oturum ? sakliSepet(sepetAdi) : null
    // geri yüklenen sepet güncel menüyle doğrulanır: tükenen ve menüden kalkan ayıklanır (fiyat güncel menüden)
    const satista = (s: Satir) => veri.urunler.some((u) => u.id === s.urun && !u.tukendi)
      && s.secenekler.every((id) => veri.secenekler.some((x) => x.id === id && veri.gruplar.some((g) => g.id === x.grup)))
    const satirlar = sakli?.satirlar.filter(satista) ?? []
    setCikan([...new Set(sakli?.satirlar.filter((s) => !satista(s)).map((s) => s.ad))].join(', '))
    // ayıklama süreyi yenilemez
    if (sakli) yaz(sepetAdi, satirlar.length ? JSON.stringify({ oturum, zaman: sakli.zaman, satirlar }) : null)
    setSepet(satirlar)
    if (!oturum) {
      setPencere(null)
      setSohbet(null)
    }
    // menü yalnız geri yüklenirken bakılır: sonradan tükenen ürün sepette "Tükendi" görünür
  }, [oturum, sepetAdi]) // eslint-disable-line react-hooks/exhaustive-deps

  // sunucuya "masadayız" haberi: en fazla dakikada bir
  const sonHaber = useRef(0)
  const sepetYaz = (yeni: Satir[]) => {
    setSepet(yeni)
    setCikan('')
    yaz(sepetAdi, yeni.length ? JSON.stringify({ oturum, zaman: Date.now(), satirlar: yeni }) : null)
    if (Date.now() - sonHaber.current < 60_000) return
    sonHaber.current = Date.now()
    void servo('sepet', { qr, misafir: anahtar }).catch(() => { sonHaber.current = 0; void yenile() })
  }
  const ac = (hedef: typeof pencere) => {
    setHata('')
    setPencere(hedef)
  }

  // tek seferde bir işlem; sonunda masa durumu tazelenir
  const yap = async (is: () => Promise<unknown>) => {
    setMesgul(true)
    setHata('')
    try {
      await is()
      return true
    } catch (e) {
      if (e instanceof ServoHata && e.kod === 'tukendi') urunleriYenile()
      setHata((e instanceof ServoHata && metin.hata[e.kod as keyof Metinler['hata']]) || metin.hata.genel)
      return false
    } finally {
      setMesgul(false)
      void yenile()
    }
  }

  const katil = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const takma_ad = new FormData(e.currentTarget).get('takma_ad')
    void yap(async () => {
      const yanit = await servo<{ anahtar: string; ilk: boolean }>('katil', { qr, cihaz: cihazAnahtari(), body: { takma_ad } })
      yaz(anahtarAdi, yanit.anahtar)
      setAnahtar(yanit.anahtar)
      if (yanit.ilk) servoOlay('masaAcildi') // masayı bu katılım açtı (ya da ilk oturan)
    })
  }

  const gonder = async () => {
    if (await yap(() => servo('siparis', { qr, misafir: anahtar, body: { kalemler: sepet.map(({ ad: _ad, ...k }) => k) } }))) {
      sepetYaz([])
      setPencere('siparisler')
    }
  }

  // asistan yalnız okur: sepete ekleme müşterinin karttaki dokunuşudur
  const sor = async (soru: string) => {
    setSohbet({ soru })
    let yanit: Yanit
    try {
      yanit = await servo<Yanit>('asistan', { qr, misafir: anahtar, body: { soru, dil } })
    } catch (e) {
      yanit = { tur: e instanceof ServoHata && e.kod === 'soru_siniri' ? 'sinir' : 'yok', yuz: 'uzgun', urunler: [] }
      void yenile() // kapatılmış ya da günlük sınır dolmuş olabilir
    }
    setSohbet({ soru, yanit })
  }

  const cagir = async (tur: 'garson' | 'hesap') => {
    if (!(await yap(() => servo('cagri', { misafir: anahtar, body: { tur } })))) return
    setPencere(null) // zil bekleyen çağrıyı gösterir, veda da perdenin arkasında kalmaz
    if (tur === 'hesap') servoOlay('hesapIstendi')
  }
  const bekleyenCagri = !!masa?.cagrilar.length
  const zilAdi = bekleyenCagri ? `${m.zil}: ${m.zilBekliyor}` : m.zil
  const tukendiMi = (id: string) => !!veri.urunler.find((u) => u.id === id)?.tukendi

  const fiyat = fiyatci(dil)
  const urunAdi = (id: string) => {
    const u = veri.urunler.find((x) => x.id === id)
    return u ? cevir(u) : ''
  }
  const secilenler = (idler: string[]) => veri.secenekler.filter((s) => idler.includes(s.id))
  const adlar = (idler: string[]) => secilenler(idler).map((s) => cevir(s)).join(', ')
  // kuruş tam sayı: yalnızca toplama ve çarpma
  const satirTutari = (s: Satir) =>
    ((veri.urunler.find((u) => u.id === s.urun)?.fiyat_kurus ?? 0) + secilenler(s.secenekler).reduce((t, x) => t + x.fiyat_farki_kurus, 0)) * s.adet

  const uyari = hata && <p className="hata" role="alert">{hata}</p>

  return (
    <Menu {...menu} ekle={oturum ? ac : undefined} servoDokun={masa?.asistan ? () => ac('asistan') : undefined}>
      {masa && (
        <div className="alt-cubuk">
          {!pencere && uyari}
          {!pencere && cikan && <p role="status">{m.sepettenCikti.replace('{ad}', cikan)}</p>}
          {!masa.acik && masa.bekleme > 0 ? (
            <p role="status">{m.bekleme.replace('{dk}', String(Math.ceil(masa.bekleme / 60)))}</p>
          ) : !masa.misafir ? (
            <form onSubmit={katil}>
              <input name="takma_ad" maxLength={30} required autoComplete="off" aria-label={m.takmaAd} placeholder={m.takmaAd} />
              <button type="submit" className="ana" disabled={mesgul}>{m.katil}</button>
            </form>
          ) : (
            <div className="ikili">
              <button type="button" className={bekleyenCagri ? 'zil bekliyor' : 'zil'} aria-label={zilAdi} title={zilAdi} onClick={() => ac('cagri')}>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M6 9a6 6 0 0 1 12 0c0 6 2 7 2 8H4c0-1 2-2 2-8M10 21h4" />
                </svg>
              </button>
              <button type="button" onClick={() => ac('siparisler')}>{m.siparisler}</button>
              <button type="button" className="ana" disabled={!sepet.length} onClick={() => ac('sepet')}>
                {m.sepet} ({sepet.reduce((t, s) => t + s.adet, 0)})
              </button>
            </div>
          )}
        </div>
      )}

      {pencere && typeof pencere === 'object' && (
        <UrunPenceresi
          urun={pencere}
          veri={veri}
          dil={dil}
          metin={metin}
          kapat={() => setPencere(null)}
          sepeteKoy={(satir) => {
            sepetYaz([...sepet, satir])
            setPencere(null)
            servoOlay('sepeteEklendi')
          }}
        />
      )}

      {pencere === 'asistan' && (
        <Pencere baslik={metin.asistan.baslik} sinif="pencere-uzun" kapat={() => setPencere(null)} kapatYazi={m.kapat}>
          <Asistan veri={veri} dil={dil} metin={metin} katildi={!!oturum} sohbet={sohbet} sor={(s) => void sor(s)} ekle={ac} />
        </Pencere>
      )}

      {pencere === 'cagri' && masa && (
        <Pencere baslik={m.zil} kapat={() => setPencere(null)} kapatYazi={m.kapat}>
          {uyari}
          <div className="cagir">
            {(['garson', 'hesap'] as const).map((tur) => {
              const bekliyor = masa.cagrilar.includes(tur)
              const yazi = tur === 'garson' ? [m.garsonCagir, m.garsonCagrildi] : [m.hesapIste, m.hesapIstendi]
              return (
                <button key={tur} type="button" className={bekliyor ? 'bekliyor' : undefined} disabled={mesgul || bekliyor} onClick={() => void cagir(tur)}>{yazi[bekliyor ? 1 : 0]}</button>
              )
            })}
          </div>
        </Pencere>
      )}

      {pencere === 'sepet' && (
        <Pencere baslik={m.sepet} kapat={() => setPencere(null)} kapatYazi={m.kapat}>
          <ul>
            {sepet.map((s, i) => (
              <li key={i} className="satirlar">
                <div>
                  <b>{urunAdi(s.urun)}</b>
                  <p>{[adlar(s.secenekler), s.not].filter(Boolean).join(' · ')}</p>
                  <p>{fiyat(satirTutari(s))}</p>
                  {tukendiMi(s.urun) && <p className="hata">{metin.tukendi}</p>}
                </div>
                <Adet metin={m} adet={s.adet} enAz={0} degistir={(n) => sepetYaz(n ? sepet.map((x, j) => (j === i ? { ...x, adet: n } : x)) : sepet.filter((_, j) => j !== i))} />
              </li>
            ))}
          </ul>
          <p className="toplam"><span>{m.toplam}</span> <b>{fiyat(sepet.reduce((t, s) => t + satirTutari(s), 0))}</b></p>
          {uyari}
          <button type="button" className="ana" disabled={mesgul || !sepet.length || sepet.some((s) => tukendiMi(s.urun))} onClick={() => void gonder()}>{m.gonder}</button>
        </Pencere>
      )}

      {pencere === 'siparisler' && masa && (
        <Pencere baslik={m.siparisler} kapat={() => setPencere(null)} kapatYazi={m.kapat}>
          {uyari}
          {masa.hesap && (
            <>
              <p className="toplam"><span>{m.masaToplami}</span> <b>{fiyat(masa.hesap.toplam)}</b></p>
              <p className="toplam"><span>{m.payin}{masa.hesap.payim > 0 && masa.hesap.odenen >= masa.hesap.payim && ` · ${m.odendi}`}</span> <b data-payim>{fiyat(masa.hesap.payim)}</b></p>
              {masa.hesap.odenen > 0 && (
                <>
                  <p className="toplam"><span>{m.odedigin}</span> <b>{fiyat(masa.hesap.odenen)}</b></p>
                  <p className="toplam"><span>{m.kalanPayin}</span> <b>{fiyat(masa.hesap.borcum)}</b></p>
                </>
              )}
            </>
          )}
          {!masa.siparisler.length && <p>{m.siparisYok}</p>}
          {masa.siparisler.map((s) => (
            <SiparisKarti
              key={s.id}
              siparis={s}
              metin={metin}
              mesgul={mesgul}
              urunAdi={urunAdi}
              secenekAdlari={adlar}
              gonder={(body) => yap(() => servo(`siparis/${s.id}/degistir`, { misafir: anahtar, body }))}
            />
          ))}
        </Pencere>
      )}
    </Menu>
  )
}

type KartProps = {
  siparis: SiparisKaydi; metin: Metinler; mesgul: boolean
  urunAdi: (id: string) => string; secenekAdlari: (idler: string[]) => string
  gonder: (body: unknown) => Promise<boolean>
}

// "yeni" durumunda doğrudan, "hazırlanıyor"da istek olarak değişir (SPEC 4)
function SiparisKarti({ siparis: s, metin, mesgul, urunAdi, secenekAdlari, gonder }: KartProps) {
  const m = metin.siparis
  const [taslak, setTaslak] = useState<{ id: string; adet: number; not: string }[] | null>(null)
  const istekle = s.durum === 'hazirlaniyor'
  const degisebilir = s.benim && (s.durum === 'yeni' || (istekle && !s.istek))
  return (
    <section className="siparis">
      <h3>
        {s.takma_ad}{s.benim && ` (${m.sen})`} <span className="durum">{metin.durum[s.durum]}</span>
      </h3>
      <ul>
        {s.kalemler.map((k) => {
          const t = degisebilir ? taslak?.find((x) => x.id === k.id) : undefined
          const ayrinti = [secenekAdlari(k.secenekler.map((x) => x.secenek)), t ? '' : k.not].filter(Boolean).join(' · ')
          const taslakYaz = (ek: { adet?: number; not?: string }) => setTaslak(taslak!.map((x) => (x.id === k.id ? { ...x, ...ek } : x)))
          return (
            <li key={k.id} className="satirlar">
              <div>
                <b>{t ? '' : `${k.adet} × `}{urunAdi(k.urun)}</b>
                {ayrinti && <p>{ayrinti}</p>}
                {t && <input aria-label={m.not} placeholder={m.not} maxLength={200} value={t.not} onChange={(e) => taslakYaz({ not: e.target.value })} />}
              </div>
              {t && <Adet metin={m} adet={t.adet} enAz={0} degistir={(adet) => taslakYaz({ adet })} />}
            </li>
          )
        })}
      </ul>
      {s.benim && s.istek && <p role="status">{m.istekBekliyor}</p>}
      {degisebilir && (taslak ? (
        <div className="ikili">
          <button type="button" onClick={() => setTaslak(null)}>{m.vazgec}</button>
          <button type="button" className="ana" disabled={mesgul} onClick={() => void gonder({ kalemler: taslak }).then((oldu) => oldu && setTaslak(null))}>
            {istekle ? m.degisiklikIste : m.kaydet}
          </button>
        </div>
      ) : (
        <div className="ikili">
          <button type="button" disabled={mesgul} onClick={() => void gonder({ iptal: true })}>{istekle ? m.iptalIste : m.iptalEt}</button>
          <button type="button" onClick={() => setTaslak(s.kalemler.map((k) => ({ id: k.id, adet: k.adet, not: k.not })))}>{m.degistir}</button>
        </div>
      ))}
    </section>
  )
}

type UrunProps = { urun: RecordModel; veri: Props['veri']; dil: string; metin: Metinler; kapat: () => void; sepeteKoy: (s: Satir) => void }

function UrunPenceresi({ urun, veri, dil, metin, kapat, sepeteKoy }: UrunProps) {
  const m = metin.siparis
  const cevir = cevirici(veri, dil)
  const fiyat = fiyatci(dil)
  const [adet, setAdet] = useState(1)
  const gruplar = veri.gruplar.filter((g) => g.urun === urun.id).sort(siraya)

  const gonder = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const secenekler = gruplar.flatMap((g) => form.getAll(g.id) as string[])
    sepeteKoy({ urun: urun.id, ad: cevir(urun), adet, not: String(form.get('not') ?? '').trim(), secenekler })
  }

  return (
    <Pencere baslik={cevir(urun)} kapat={kapat} kapatYazi={m.kapat}>
      <form onSubmit={gonder}>
        {gruplar.map((g) => (
          <fieldset key={g.id}>
            <legend>{cevir(g)}{g.zorunlu ? ` (${m.zorunlu})` : ''}</legend>
            {veri.secenekler.filter((s) => s.grup === g.id).sort(siraya).map((s) => (
              <label key={s.id}>
                {/* zorunlu tek seçimde radyo; diğerlerinde kaldırılabilir onay kutusu, tek seçimde öteki işaret kalkar */}
                <input
                  type={g.zorunlu && !g.coklu_secim ? 'radio' : 'checkbox'}
                  name={g.id}
                  value={s.id}
                  required={g.zorunlu && !g.coklu_secim}
                  onChange={(e) => {
                    if (g.coklu_secim || !e.target.checked || e.target.type === 'radio') return
                    for (const x of e.target.form!.querySelectorAll<HTMLInputElement>(`input[name="${g.id}"]`)) if (x !== e.target) x.checked = false
                  }}
                />
                {cevir(s)}
                {s.fiyat_farki_kurus !== 0 && ` ${s.fiyat_farki_kurus > 0 ? '+' : '−'}${fiyat(Math.abs(s.fiyat_farki_kurus))}`}
              </label>
            ))}
          </fieldset>
        ))}
        <input name="not" maxLength={200} aria-label={m.not} placeholder={m.not} />
        <div className="ikili">
          <Adet metin={m} adet={adet} enAz={1} degistir={setAdet} />
          <button type="submit" className="ana">{m.sepeteEkle}</button>
        </div>
      </form>
    </Pencere>
  )
}
