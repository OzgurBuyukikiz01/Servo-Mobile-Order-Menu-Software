// Sahibin bölümleri (SPEC 2, 4): menü, ekip, satış özeti, ayarlar. Menü ve ayarlar koleksiyon
// kurallarıyla yazılır (yalnız kendi işletmesinin sahibi); ekip ve özet /api/servo/personel rotalarıyla.
import { ClientResponseError, type RecordModel } from 'pocketbase'
import { useCallback, useEffect, useRef, useState, type FormEvent, type InputHTMLAttributes, type ReactNode } from 'react'
import { servo, ServoHata } from '../api'
import { ARAYUZ_DILLERI, metinler, type Metinler } from '../i18n'
import { fiyatci } from '../Menu'
import { kurusOku, kurusYaz } from '../para'
import { pb } from './oturum'
import { sorunAdresi, SURUM } from './sorun'

export type Bolum = 'menu' | 'ekip' | 'ozet' | 'ayarlar'
type Props = { isletme: RecordModel; metin: Metinler; yenileIsletme: () => void }

const dilKodu = () => document.documentElement.lang
const sira = (a: RecordModel, b: RecordModel) => a.sira - b.sira || String(a.ad).localeCompare(b.ad, 'tr')
const sonraki = (liste: RecordModel[]) => Math.max(0, ...liste.map((x) => x.sira as number)) + 1
const metinDegeri = (f: FormData, ad: string) => String(f.get(ad) ?? '').trim()
const gecersiz = (kod: string): never => { throw new ServoHata(kod) }

// kaydetme ve silme ortak yolu: hata kodu çeviriden gelir, ardından veri yeniden yüklenir.
// Başarı bildirimi neyin kaydedildiğini söyler ve birkaç saniye sonra kaybolur; hata kalır.
function useIslem(metin: Metinler, yukle: () => Promise<unknown>) {
  const [durum, setDurum] = useState<{ hata?: string; tamam?: string }>({})
  useEffect(() => {
    if (!durum.tamam) return
    const t = setTimeout(() => setDurum({}), 4000)
    return () => clearTimeout(t)
  }, [durum])
  const islem = async (ne: string, is: () => Promise<unknown>) => {
    setDurum({})
    try {
      await is()
      // adsız işlemde (davet) sonuç zaten ekranda görünür
      if (ne) setDurum({ tamam: metin.yonetim.kaydedildi.replace('{ad}', ne) })
    } catch (e) {
      // sunucu dosyayı içeriğinden reddeder (yukleme.js): ör. adı .jpg olan bir HEIC
      const dosya = e instanceof ClientResponseError && (e.response.data?.fotograf || e.response.data?.logo || /dosya_turu/i.test(e.response.message))
      const kod = e instanceof ServoHata ? e.kod : dosya ? 'dosya_turu' : ''
      setDurum({ hata: metin.hata[kod as keyof Metinler['hata']] ?? metin.hata.kaydedilemedi })
    }
    await yukle()
  }
  const bildirim = (
    <p className={durum.hata ? 'bildirim hata' : 'bildirim'} role={durum.hata ? 'alert' : 'status'}>
      {durum.hata ?? durum.tamam}
    </p>
  )
  return { islem, bildirim }
}

// sunucu da denetler (yukleme.js, alan tavanı); burada kayıt yazılmadan önce söylenir
const TURLER = ['image/jpeg', 'image/png', 'image/webp']
const dosyaSec = (f: FormData, ad: string, mb: number) => {
  const dosya = f.get(ad) as File
  if (!dosya.size) return null
  if (!TURLER.includes(dosya.type) || dosya.size > mb * 1024 * 1024) gecersiz(mb > 2 ? 'foto_dosyasi' : 'logo_dosyasi')
  return dosya
}

// tarayıcının kendi düğmesi onun dilinde yazar; görünen düğme çeviri dosyasından gelir
function Dosya({ ad, etiket, metin }: { ad: string; etiket: string; metin: Metinler['yonetim'] }) {
  const [secilen, setSecilen] = useState('')
  return (
    <div className="alan">
      <span>{etiket}</span>
      <label className="dosya">
        <input type="file" name={ad} aria-label={etiket} accept={TURLER.join(',')} onChange={(e) => setSecilen(e.target.files?.[0]?.name ?? '')} />
        <span>{metin.dosyaSec}</span>
      </label>
      <small className="eposta">{secilen || metin.dosyaYok}</small>
    </div>
  )
}

function Form({ etiket, kaydet, dugme, children }: { etiket: string; kaydet: (f: FormData) => void; dugme: string; children: ReactNode }) {
  return (
    <form
      className="duzen"
      aria-label={etiket}
      onSubmit={(e: FormEvent<HTMLFormElement>) => {
        e.preventDefault()
        kaydet(new FormData(e.currentTarget))
      }}
    >
      {children}
      <button type="submit">{dugme}</button>
    </form>
  )
}

const Alan = ({ ad, etiket, deger, ...ek }: { ad: string; etiket: string; deger?: string } & InputHTMLAttributes<HTMLInputElement>) => (
  <label className="alan">
    <span>{etiket}</span>
    <input name={ad} defaultValue={deger} autoComplete="off" {...ek} />
  </label>
)

const Onay = ({ ad, etiket, secili, ...ek }: { ad: string; etiket: string; secili?: boolean } & InputHTMLAttributes<HTMLInputElement>) => (
  <label className="onay">
    <input type="checkbox" name={ad} defaultChecked={secili} {...ek} />
    <span>{etiket}</span>
  </label>
)

export function Yonetim({ bolum, ...p }: Props & { bolum: Bolum }) {
  if (bolum === 'menu') return <MenuDuzen {...p} />
  if (bolum === 'ekip') return <Ekip {...p} />
  if (bolum === 'ozet') return <Ozet {...p} />
  return <Ayarlar {...p} />
}

// --- menü ---

const TABLOLAR = ['kategoriler', 'urunler', 'secenek_gruplari', 'secenekler', 'ceviriler'] as const
type MenuKayitlari = Record<(typeof TABLOLAR)[number], RecordModel[]>

// "45,50", "-10": fiyat farkı eksi olabilir
const farkOku = (s: string) => {
  const k = kurusOku(s.replace(/^-/, ''), dilKodu())
  return k === null ? null : s.startsWith('-') ? -k : k
}
const farkYaz = (k: number) => (k < 0 ? '-' : '') + kurusYaz(Math.abs(k), dilKodu())

function MenuDuzen({ isletme, metin }: Props) {
  const m = metin.yonetim
  const [veri, setVeri] = useState<MenuKayitlari>()
  const yukle = useCallback(async () => {
    const listeler = await Promise.all(TABLOLAR.map((t) => pb.collection(t).getFullList()))
    setVeri(Object.fromEntries(TABLOLAR.map((t, i) => [t, listeler[i].sort(sira)])) as MenuKayitlari)
  }, [])
  useEffect(() => { void yukle() }, [yukle])
  const { islem, bildirim } = useIslem(metin, yukle)
  if (!veri) return <p role="status">{metin.yukleniyor}</p>

  const diller = ((isletme.diller ?? []) as string[]).filter((d) => d !== 'tr')
  const fiyat = fiyatci(dilKodu())
  const ceviri = (kayit: string, dil: string, alan: string) =>
    veri.ceviriler.find((c) => c.kayit === kayit && c.dil === dil && c.alan === alan)
  const ceviriAlanlari = (kayit: string | undefined, alan: 'ad' | 'aciklama', etiket: string, onek = '') =>
    diller.map((d) => (
      <Alan key={`${alan}_${d}`} ad={`${onek}${alan}_${d}`} etiket={`${etiket} (${d.toUpperCase()})`} deger={kayit ? ceviri(kayit, d, alan)?.metin : ''} />
    ))
  const digerDiller = (icerik: ReactNode) =>
    diller.length > 0 && (
      <details>
        <summary>{m.digerDiller}</summary>
        <div className="duzen">{icerik}</div>
      </details>
    )
  // boş çeviri silinir; doluysa güncellenir ya da eklenir
  const cevirileriYaz = async (kayit_turu: string, kayit: string, f: FormData, onek = '') => {
    for (const dil of diller) {
      for (const alan of ['ad', 'aciklama']) {
        if (!f.has(`${onek}${alan}_${dil}`)) continue
        const yeni = metinDegeri(f, `${onek}${alan}_${dil}`)
        const eski = ceviri(kayit, dil, alan)
        if (eski && !yeni) await pb.collection('ceviriler').delete(eski.id)
        else if (eski) await pb.collection('ceviriler').update(eski.id, { metin: yeni })
        else if (yeni) await pb.collection('ceviriler').create({ isletme: isletme.id, kayit_turu, kayit, dil, alan, metin: yeni })
      }
    }
  }
  const yaz = async (tablo: string, id: string | undefined, f: FormData, alanlar: Record<string, unknown>, onek = '') => {
    const r = id
      ? await pb.collection(tablo).update(id, alanlar)
      : await pb.collection(tablo).create({ isletme: isletme.id, ...alanlar })
    await cevirileriYaz(tablo, r.id, f, onek)
  }
  const kaydet = (tablo: string, id: string | undefined, f: FormData, alanlar: Record<string, unknown>) =>
    islem(metinDegeri(f, 'ad'), () => yaz(tablo, id, f, alanlar))
  // grup ve seçenekleri tek formda, tek "Kaydet": önce bütün fiyatlar okunur, sonra yazılır
  const grupKaydet = (g: RecordModel, secenekler: RecordModel[], f: FormData) =>
    islem(g.ad, async () => {
      const satirlar = [...secenekler.map((s) => ({ s, onek: `${s.id}_` })), { s: undefined, onek: 'yeni_' }]
        .filter(({ s, onek }) => s || metinDegeri(f, `${onek}ad`) || metinDegeri(f, `${onek}fark`))
        .map((x) => ({ ...x, fark: farkOku(metinDegeri(f, `${x.onek}fark`) || '0') ?? gecersiz('fiyat') }))
      await yaz('secenek_gruplari', g.id, f, { ad: metinDegeri(f, 'ad'), zorunlu: f.has('zorunlu'), coklu_secim: f.has('coklu') })
      for (const { s, onek, fark } of satirlar) {
        await yaz('secenekler', s?.id, f, { ad: metinDegeri(f, `${onek}ad`), fiyat_farki_kurus: fark, ...(s ? {} : { grup: g.id, sira: sonraki(veri.secenekler) }) }, onek)
      }
    })

  const urunFormu = (kategori: RecordModel, u?: RecordModel) => (
    <Form
      key={u ? JSON.stringify(u) : `yeni-${veri.urunler.length}`}
      etiket={u ? u.ad : m.urunEkle}
      dugme={u ? m.urunKaydet : m.urunEkle}
      kaydet={(f) =>
        void islem(metinDegeri(f, 'ad'), async () => {
          const fiyat_kurus = kurusOku(metinDegeri(f, 'fiyat'), dilKodu())
          if (fiyat_kurus === null) gecersiz('fiyat')
          const foto = dosyaSec(f, 'fotograf', 8)
          const alanlar = {
            ad: metinDegeri(f, 'ad'), aciklama: metinDegeri(f, 'aciklama'), fiyat_kurus,
            kategori: metinDegeri(f, 'kategori') || kategori.id, alerjenler: f.getAll('alerjen'),
          }
          const r = u
            ? await pb.collection('urunler').update(u.id, alanlar)
            : await pb.collection('urunler').create({ isletme: isletme.id, ...alanlar, aktif: true, sira: sonraki(veri.urunler) })
          // fotoğraf ayrı yazılır: dosyayla birlikte boş alerjen listesi gönderilemiyor
          if (foto) await pb.collection('urunler').update(r.id, { fotograf: foto })
          await cevirileriYaz('urunler', r.id, f)
        })
      }
    >
      <Alan ad="ad" etiket={m.ad} deger={u?.ad} required maxLength={100} />
      <Alan ad="fiyat" etiket={m.fiyat} deger={u ? kurusYaz(u.fiyat_kurus, dilKodu()) : ''} required inputMode="decimal" />
      <Alan ad="aciklama" etiket={m.aciklama} deger={u?.aciklama} maxLength={1000} />
      {u && (
        <label className="alan">
          <span>{m.kategori}</span>
          <select name="kategori" defaultValue={u.kategori}>
            {veri.kategoriler.map((k) => <option key={k.id} value={k.id}>{k.ad}</option>)}
          </select>
        </label>
      )}
      {digerDiller(<>{ceviriAlanlari(u?.id, 'ad', m.ad)}{ceviriAlanlari(u?.id, 'aciklama', m.aciklama)}</>)}
      <details>
        <summary>{metin.alerjen} ({(u?.alerjenler ?? []).length})</summary>
        <div className="alerjenler">
          {Object.entries(metin.alerjenler).map(([anahtar, ad]) => (
            <Onay key={anahtar} ad="alerjen" value={anahtar} etiket={ad} secili={(u?.alerjenler ?? []).includes(anahtar)} />
          ))}
        </div>
      </details>
      <Dosya ad="fotograf" etiket={m.fotograf} metin={m} />
    </Form>
  )

  const secenekSatiri = (g: RecordModel, s?: RecordModel) => {
    const onek = s ? `${s.id}_` : 'yeni_'
    return (
      <div key={s?.id ?? 'yeni'} className="secenek" role="group" aria-label={s ? `${g.ad}: ${s.ad}` : `${g.ad}: ${m.yeniSecenek}`}>
        <Alan ad={`${onek}ad`} etiket={s ? m.secenekAdi : m.yeniSecenek} deger={s?.ad} required={!!s} maxLength={80} />
        <Alan ad={`${onek}fark`} etiket={m.fiyatFarki} deger={s ? farkYaz(s.fiyat_farki_kurus) : ''} inputMode="decimal" />
        {digerDiller(ceviriAlanlari(s?.id, 'ad', m.secenekAdi, onek))}
        {s && (
          <button type="button" className="sil" onClick={() => confirm(m.silOnay) && void islem(s.ad, () => pb.collection('secenekler').update(s.id, { kaldirildi: true }))}>
            {m.kaldir}
          </button>
        )}
      </div>
    )
  }

  const grupBolumu = (u: RecordModel) => (
    <>
      {veri.secenek_gruplari.filter((g) => g.urun === u.id && !g.kaldirildi).map((g) => {
        const secenekler = veri.secenekler.filter((s) => s.grup === g.id && !s.kaldirildi)
        return (
          <fieldset key={g.id} className="grup">
            <legend>{g.ad}</legend>
            <Form key={JSON.stringify([g, secenekler])} etiket={g.ad} dugme={m.grupKaydet} kaydet={(f) => void grupKaydet(g, secenekler, f)}>
              <Alan ad="ad" etiket={m.grupAdi} deger={g.ad} required maxLength={80} />
              {digerDiller(ceviriAlanlari(g.id, 'ad', m.grupAdi))}
              <Onay ad="zorunlu" etiket={m.zorunlu} secili={g.zorunlu} />
              <Onay ad="coklu" etiket={m.cokluSecim} secili={g.coklu_secim} />
              {secenekler.map((s) => secenekSatiri(g, s))}
              {secenekSatiri(g)}
            </Form>
            <button type="button" className="hata" onClick={() => confirm(m.grupKaldirOnay) && void islem(g.ad, () => pb.collection('secenek_gruplari').update(g.id, { kaldirildi: true }))}>{m.grupKaldir}</button>
          </fieldset>
        )
      })}
      <Form
        key={`yeni-${veri.secenek_gruplari.length}`}
        etiket={`${u.ad}: ${m.grupEkle}`}
        dugme={m.grupEkle}
        kaydet={(f) => void kaydet('secenek_gruplari', undefined, f, { ad: metinDegeri(f, 'ad'), urun: u.id, sira: sonraki(veri.secenek_gruplari) })}
      >
        <Alan ad="ad" etiket={m.grupAdi} required maxLength={80} />
      </Form>
    </>
  )

  return (
    <section aria-label={m.menu} className="yonetim">
      {bildirim}
      {veri.kategoriler.map((k) => {
        const urunler = veri.urunler.filter((u) => u.kategori === k.id)
        return (
          <section key={k.id} aria-label={k.ad} className="kart">
            <h2>{k.ad}</h2>
            <details>
              <summary>{m.kategoriDuzenle}</summary>
              <Form key={JSON.stringify(k)} etiket={k.ad} dugme={m.kategoriKaydet} kaydet={(f) => void kaydet('kategoriler', k.id, f, { ad: metinDegeri(f, 'ad') })}>
                <Alan ad="ad" etiket={m.kategoriAdi} deger={k.ad} required maxLength={80} />
                {digerDiller(ceviriAlanlari(k.id, 'ad', m.kategoriAdi))}
              </Form>
              <button
                type="button"
                onClick={() => confirm(m.silOnay) && void islem(k.ad, async () => {
                  if (urunler.length) gecersiz('kategori_dolu')
                  await pb.collection('kategoriler').delete(k.id)
                })}
              >
                {m.kategoriSil}
              </button>
            </details>
            {urunler.map((u) => (
              <details key={u.id} className="urun-duzen">
                <summary>{u.ad} · {fiyat(u.fiyat_kurus)}{!u.aktif && ` · ${m.menudeDegil}`}</summary>
                {urunFormu(k, u)}
                {grupBolumu(u)}
                <button type="button" className={u.aktif ? 'hata' : undefined} onClick={() => void islem(u.ad, () => pb.collection('urunler').update(u.id, { aktif: !u.aktif }))}>
                  {u.aktif ? m.menudenKaldir : m.menuyeEkle}
                </button>
              </details>
            ))}
            <details>
              <summary>{m.urunEkle}</summary>
              {urunFormu(k)}
            </details>
          </section>
        )
      })}
      <Form
        key={`yeni-${veri.kategoriler.length}`}
        etiket={m.kategoriEkle}
        dugme={m.kategoriEkle}
        kaydet={(f) => void kaydet('kategoriler', undefined, f, { ad: metinDegeri(f, 'ad'), sira: sonraki(veri.kategoriler) })}
      >
        <Alan ad="ad" etiket={m.kategoriAdi} required maxLength={80} />
        {digerDiller(ceviriAlanlari(undefined, 'ad', m.kategoriAdi))}
      </Form>
    </section>
  )
}

// --- ekip ---

type Uye = { id: string; eposta: string; rol: 'sahip' | 'garson'; durum: 'bekliyor' | 'aktif' | 'pasif' }
const DURUM_SIRASI = { bekliyor: 0, aktif: 1, pasif: 2 }

function Ekip({ metin }: Props) {
  const m = metin.yonetim
  const [ekip, setEkip] = useState<Uye[]>()
  const [baglanti, setBaglanti] = useState('')
  const yukle = useCallback(
    () => servo<{ ekip: Uye[] }>('personel/ekip', { token: pb.authStore.token }, 'GET').then((v) => setEkip(v.ekip)),
    [],
  )
  useEffect(() => {
    void yukle()
    // yeni başvuru açık ekrana düşer
    void pb.collection('personel').subscribe('*', () => void yukle())
    return () => { void pb.collection('personel').unsubscribe('*') }
  }, [yukle])
  const { islem, bildirim } = useIslem(metin, yukle)
  const ayarla = (u: Uye, durum: string) =>
    void islem(u.eposta, () => servo(`personel/uye/${u.id}/durum`, { token: pb.authStore.token, body: { durum } }))
  const davet = () =>
    void islem('', async () => {
      const d = await servo<{ anahtar: string }>('personel/davet', { token: pb.authStore.token })
      setBaglanti(`${window.location.origin}/davet/${d.anahtar}`)
    })
  if (!ekip) return <p role="status">{metin.yukleniyor}</p>

  return (
    <section aria-label={m.ekip} className="yonetim">
      {bildirim}
      <button type="button" className="ana" onClick={davet}>{m.davetOlustur}</button>
      {baglanti && (
        <div className="alan">
          <span>{m.davetBaglantisi}</span>
          <Kopyalanir key={baglanti} deger={baglanti} metin={m} />
          <small>{m.davetAciklama}</small>
        </div>
      )}
      <ul>
        {[...ekip].sort((a, b) => DURUM_SIRASI[a.durum] - DURUM_SIRASI[b.durum] || a.eposta.localeCompare(b.eposta)).map((u) => (
          <li key={u.id} className="kart" aria-label={u.eposta}>
            <b className="eposta">{u.eposta}</b>
            <p>{m.roller[u.rol]} · {m.durumlar[u.durum]}</p>
            {u.rol === 'garson' && (
              <div className="ikili">
                {u.durum === 'bekliyor' && <button type="button" onClick={() => ayarla(u, 'pasif')}>{metin.panel.reddet}</button>}
                {u.durum === 'bekliyor' && <button type="button" className="ana" onClick={() => ayarla(u, 'aktif')}>{metin.panel.onayla}</button>}
                {u.durum === 'aktif' && <button type="button" onClick={() => confirm(m.pasifOnay) && ayarla(u, 'pasif')}>{m.pasifeAl}</button>}
                {u.durum === 'pasif' && <button type="button" onClick={() => ayarla(u, 'aktif')}>{m.geriAc}</button>}
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}

// --- özet ---

type Donem = { toplam: number; siparis: number }
type OzetVerisi = { bugun: Donem; hafta: Donem; cokSatan: { ad: string; adet: number }[] }

function Ozet({ metin }: Props) {
  const m = metin.yonetim
  const [veri, setVeri] = useState<OzetVerisi>()
  useEffect(() => {
    void servo<OzetVerisi>('personel/ozet', { token: pb.authStore.token }, 'GET').then(setVeri)
  }, [])
  if (!veri) return <p role="status">{metin.yukleniyor}</p>
  const fiyat = fiyatci(dilKodu())
  return (
    <section aria-label={m.ozet} className="yonetim">
      <ul>
        {([['bugun', m.bugun], ['hafta', m.sonYediGun]] as const).map(([d, ad]) => (
          <li key={d} className="kart" aria-label={ad}>
            <p>{ad}</p>
            <b className="buyuk">{fiyat(veri[d].toplam)}</b>
            <p>{veri[d].siparis} {m.siparisSayisi}</p>
          </li>
        ))}
      </ul>
      <p>{m.ozetAciklama}</p>
      <h2>{m.cokSatan}</h2>
      {!veri.cokSatan.length && <p>{m.satisYok}</p>}
      <ol>
        {veri.cokSatan.map((u, i) => (
          <li key={i} className="satirlar"><span>{u.ad}</span> <b>{u.adet}</b></li>
        ))}
      </ol>
    </section>
  )
}

// panoya yalnız tıklamayla yazılır; şifresiz yerel adreste pano arayüzü yoktur, seçip kopyalanır
function Kopyalanir({ deger, metin }: { deger: string; metin: Metinler['yonetim'] }) {
  const [kopya, setKopya] = useState('')
  const yazi = useRef<HTMLParagraphElement>(null)
  const kopyala = async () => {
    let oldu = false
    try {
      await navigator.clipboard.writeText(deger)
      oldu = true
    } catch {
      const secim = window.getSelection()
      if (secim && yazi.current) {
        secim.selectAllChildren(yazi.current)
        oldu = document.execCommand('copy')
      }
    }
    setKopya(oldu ? metin.kopyalandi : metin.kopyalanamadi)
  }
  return (
    <>
      <p className="baglanti" ref={yazi}>{deger}</p>
      <button type="button" onClick={() => void kopyala()}>{metin.kopyala}</button>
      <p aria-live="polite">{kopya}</p>
    </>
  )
}

// --- ayarlar ---

// iPhone'da tarayıcının renk seçicisine güvenilmez: hazır kutucuklar ve onaltılık değer
const HAZIR_RENKLER = ['#14303b', '#1f4e3d', '#0f6b6b', '#2f4b8f', '#5b2a6e', '#7a2e2e', '#8a4b12', '#222222']

function Renk({ deger, metin }: { deger: string; metin: Metinler['yonetim'] }) {
  const [renk, setRenk] = useState(deger)
  return (
    <fieldset>
      <legend>{metin.renk}</legend>
      <div className="renkler">
        {HAZIR_RENKLER.map((r) => (
          <button key={r} type="button" aria-label={r} aria-pressed={renk.toLowerCase() === r} style={{ background: r }} onClick={() => setRenk(r)} />
        ))}
      </div>
      <label className="alan">
        <span>{metin.renkKodu}</span>
        <input name="renk" value={renk} onChange={(e) => setRenk(e.target.value)} required pattern="#[0-9a-fA-F]{6}" maxLength={7} autoComplete="off" autoCapitalize="none" spellCheck={false} />
      </label>
      <div className="ornek" style={{ background: renk }} aria-hidden="true" />
    </fieldset>
  )
}

// asistan (yalnız açık ve ayarlı işletmede): bugünkü soru sayısı
function AsistanSayisi({ metin }: { metin: Props['metin'] }) {
  const m = metin.yonetim
  const [bilgi, setBilgi] = useState<{ durum: 'acik' | 'ayar' | 'kapali' | 'menu_buyuk' | 'gunluk'; bugun: number; sinir: number }>()
  useEffect(() => {
    void servo<NonNullable<typeof bilgi>>('personel/asistan', { token: pb.authStore.token }, 'GET').then(setBilgi)
  }, [])
  if (!bilgi || bilgi.durum === 'ayar' || bilgi.durum === 'kapali') return null
  return (
    <section aria-label={m.asistan} className="yonetim">
      <h2>{m.asistan}</h2>
      <p>{m.asistanSayi.replace('{n}', String(bilgi.bugun)).replace('{sinir}', String(bilgi.sinir))}</p>
      {bilgi.durum === 'menu_buyuk' && <p className="hata">{m.asistanMenuBuyuk}</p>}
      {bilgi.durum === 'gunluk' && <p>{m.asistanDoldu}</p>}
    </section>
  )
}

// fiş yazıcısı (yalnız özellik açık işletmede): köprü anahtarı, son görülme, yalnız fişle çalışma
function Yazici({ isletme, metin, yenileIsletme }: Props) {
  const m = metin.yonetim
  const [bilgi, setBilgi] = useState<{ anahtar: boolean; son_gorulme: string }>()
  const [anahtar, setAnahtar] = useState('')
  const yukle = useCallback(
    () => servo<{ anahtar: boolean; son_gorulme: string }>('personel/yazici', { token: pb.authStore.token }, 'GET').then(setBilgi),
    [],
  )
  useEffect(() => {
    void yukle()
    const t = setInterval(yukle, 15_000)
    return () => clearInterval(t)
  }, [yukle])
  const { islem, bildirim } = useIslem(metin, async () => { yenileIsletme(); await yukle() })
  const uret = () => {
    if (bilgi?.anahtar && !confirm(m.yeniAnahtarOnay)) return
    void islem('', async () => {
      const y = await servo<{ anahtar: string }>('personel/yazici/anahtar', { token: pb.authStore.token })
      setAnahtar(y.anahtar)
    })
  }
  const iptal = () => {
    if (!confirm(m.anahtarIptalOnay)) return
    void islem('', async () => {
      await servo('personel/yazici/anahtar/sil', { token: pb.authStore.token })
      setAnahtar('')
    })
  }
  if (!bilgi) return null
  return (
    <section aria-label={m.yazici} className="yonetim">
      <h2>{m.yazici}</h2>
      <label className="onay">
        <input
          key={String(isletme.yalniz_fis)}
          type="checkbox"
          defaultChecked={!!isletme.yalniz_fis}
          onChange={(e) => void islem(m.yalnizFis, () => pb.collection('isletmeler').update(isletme.id, { yalniz_fis: e.target.checked }))}
        />
        <span>{m.yalnizFis}</span>
      </label>
      <small>{m.yalnizFisAciklama}</small>
      <p>
        {!bilgi.anahtar ? m.anahtarYok : bilgi.son_gorulme
          ? `${m.sonGorulme}: ${new Date(bilgi.son_gorulme).toLocaleString(dilKodu(), { dateStyle: 'short', timeStyle: 'short' })}`
          : m.hicGorulmedi}
      </p>
      {anahtar && (
        <div className="alan">
          <span>{m.anahtar}</span>
          <Kopyalanir key={anahtar} deger={anahtar} metin={m} />
          <small>{m.anahtarBirKez}</small>
        </div>
      )}
      <button type="button" onClick={uret}>{bilgi.anahtar ? m.anahtarYenile : m.anahtarUret}</button>
      {bilgi.anahtar && <button type="button" className="hata" onClick={iptal}>{m.anahtarIptal}</button>}
      {bildirim}
    </section>
  )
}

function Ayarlar({ isletme, metin, yenileIsletme }: Props) {
  const m = metin.yonetim
  const { islem, bildirim } = useIslem(metin, async () => yenileIsletme())
  const diller = (isletme.diller ?? []) as string[]
  return (
    <section aria-label={m.ayarlar} className="yonetim">
      {bildirim}
      <Form
        key={JSON.stringify(isletme)}
        etiket={m.ayarlar}
        dugme={m.ayarKaydet}
        kaydet={(f) =>
          void islem(m.ayarlar, async () => {
            const logo = dosyaSec(f, 'logo', 2)
            await pb.collection('isletmeler').update(isletme.id, {
              ad: metinDegeri(f, 'ad'), renk: metinDegeri(f, 'renk'), diller: ['tr', ...f.getAll('dil')],
            })
            if (logo) await pb.collection('isletmeler').update(isletme.id, { logo })
          })
        }
      >
        <Alan ad="ad" etiket={m.isletmeAdi} deger={isletme.ad} required maxLength={100} />
        <Renk deger={isletme.renk || HAZIR_RENKLER[0]} metin={m} />
        <fieldset>
          <legend>{m.diller}</legend>
          {/* Türkçe asıl metindir, kapatılamaz; diğerleri çeviri dosyalarından gelir */}
          <Onay ad="tr" etiket={metinler('tr').dilAdi} secili disabled />
          {ARAYUZ_DILLERI.filter((d) => d !== 'tr').map((d) => (
            <Onay key={d} ad="dil" value={d} etiket={metinler(d).dilAdi} secili={diller.includes(d)} />
          ))}
        </fieldset>
        <Dosya ad="logo" etiket={m.logo} metin={m} />
      </Form>
      <AsistanSayisi metin={metin} />
      {isletme.yazici_acik && <Yazici isletme={isletme} metin={metin} yenileIsletme={yenileIsletme} />}
      <section aria-label={m.sorun} className="yonetim">
        <h2>{m.sorun}</h2>
        <p>{m.sorunAciklama}</p>
        <p><small>Servo {SURUM} · {navigator.userAgent}</small></p>
        <a href={sorunAdresi(navigator.userAgent)} target="_blank" rel="noopener noreferrer">{m.sorunAc}</a>
      </section>
    </section>
  )
}
