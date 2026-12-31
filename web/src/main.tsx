import PocketBase, { BaseAuthStore, ClientResponseError, type RecordModel } from 'pocketbase'
import { lazy, StrictMode, Suspense, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { dilSec } from './dil'
import { ARAYUZ_DILLERI, metinler, type Metinler } from './i18n'
import { Karsilama, karsilanacak } from './Karsilama'
import type { MenuVerisi } from './Menu'
import { Siparis } from './Siparis'
import { TEMA } from './renk'
import './fonts/onest.css'
import './stil.css'

for (const [ad, deger] of Object.entries(TEMA)) document.documentElement.style.setProperty(`--${ad}`, deger)

// Müşteri sayfası oturum saklamaz: aynı telefonda açılmış personel oturumu buraya taşınmasın.
const pb = new PocketBase(window.location.origin, new BaseAuthStore())

// SPEC 3.1: /m/<işletme>/<masa anahtarı>
const [, kisaAd, qr] = window.location.pathname.match(/^\/m\/([a-z0-9-]+)\/([a-z0-9-]+)\/?$/) ?? []

type Hata = 'gecersizAdres' | 'hizmetDisi' | 'baglantiHatasi'
type Durum = MenuVerisi | { hata: Hata } | null

// İşletme kaydı menüden önce gelirse karşılama ekranı hemen başlar; menü arkada yüklenir.
async function yukle(isletmeGeldi: (isletme: RecordModel) => void): Promise<MenuVerisi> {
  const secenek = { headers: { 'X-QR': qr }, requestKey: null }
  // QR anahtarı yalnızca kendi masasını gösterir
  const liste = (tablo: string, sort = '') => pb.collection(tablo).getFullList({ ...secenek, sort })
  const [isletme, masa, kategoriler, urunler, gruplar, secenekler, ceviriler] = await Promise.all([
    pb.collection('isletmeler').getFirstListItem(pb.filter('kisa_ad = {:kisaAd}', { kisaAd }), secenek).then((i) => {
      isletmeGeldi(i)
      return i
    }),
    pb.collection('masalar').getFirstListItem('', secenek),
    liste('kategoriler', 'sira,ad'),
    liste('urunler'),
    liste('secenek_gruplari').then(kalanlar),
    liste('secenekler').then(kalanlar),
    liste('ceviriler'),
  ])
  return { isletme, masa, kategoriler, urunler, gruplar, secenekler, ceviriler }
}

// sahibin menüden kaldırdığı seçenek ve gruplar
const kalanlar = (kayitlar: RecordModel[]) => kayitlar.filter((x) => !x.kaldirildi)

const bulunamadi = (e: unknown) => e instanceof ClientResponseError && e.status === 404

// İşletme okunamadıysa: kapalı mı, adres mi yanlış, bağlantı mı yok?
async function nedeni(e: unknown): Promise<Hata> {
  if (!bulunamadi(e)) return 'baglantiHatasi'
  try {
    const { hizmette } = await pb.send('/api/servo/masa', { headers: { 'X-QR': qr }, requestKey: null })
    return hizmette ? 'gecersizAdres' : 'hizmetDisi'
  } catch (e2) {
    return bulunamadi(e2) ? 'gecersizAdres' : 'baglantiHatasi'
  }
}

// Gizli sekmede depolama kapalı olabilir; dil seçimi o zaman yalnızca bu açılışta geçerli.
const kayitliDil = () => {
  try { return localStorage.getItem('servo_dil') } catch { return null }
}

function Sayfa() {
  const [durum, setDurum] = useState<Durum>(qr ? null : { hata: 'gecersizAdres' })
  const [secim, setSecim] = useState(kayitliDil)
  const [isletme, setIsletme] = useState<RecordModel>()
  const [karsilama, setKarsilama] = useState(() => karsilanacak(kisaAd))
  const menu = durum && 'isletme' in durum ? durum : undefined
  const { dil, secenekler } = dilSec(ARAYUZ_DILLERI, isletme?.diller, navigator.languages, secim)
  const metin: Metinler = metinler(dil)

  useEffect(() => {
    document.documentElement.lang = dil
    document.documentElement.dir = metin.dir
  }, [dil, metin])

  useEffect(() => {
    if (!qr) return
    yukle(setIsletme)
      .then(setDurum)
      .catch(async (e) => setDurum({ hata: await nedeni(e) }))
  }, [])

  // hata sayfasında ön boyama kalmasın
  useEffect(() => {
    if (!durum || !('hata' in durum)) return
    document.documentElement.style.background = ''
    document.documentElement.style.removeProperty('--onboyama-yazi')
  }, [durum])

  // tükendi işareti açık menüye de yansır
  const urunleriYenile = async () => {
    try {
      const urunler = await pb.collection('urunler').getFullList({ headers: { 'X-QR': qr }, requestKey: null })
      setDurum((d) => (d && 'isletme' in d ? { ...d, urunler } : d))
    } catch { /* bağlantı yok: sonraki haberde */ }
  }

  const dilDegistir = (yeni: string) => {
    setSecim(yeni)
    try { localStorage.setItem('servo_dil', yeni) } catch { /* depolama kapalı */ }
  }

  return (
    <>
      {menu ? (
        <Siparis qr={qr} urunleriYenile={() => void urunleriYenile()} veri={menu} pb={pb} dil={dil} metin={metin} diller={secenekler} dilDegistir={dilDegistir} />
      ) : (
        <main>
          {/* hızlı bağlantıda hiç görünmez: yazı 1 sn sonra çıkar */}
          {durum === null && <p className="yukleniyor" role="status">{metin.yukleniyor}</p>}
          {durum && 'hata' in durum && <p role="alert">{metin[durum.hata]}</p>}
        </main>
      )}
      {karsilama && isletme && <Karsilama isletme={isletme} pb={pb} metin={metin} hazir={durum !== null} bitti={() => setKarsilama(false)} />}
    </>
  )
}

// personel paneli müşteri sayfasıyla birlikte inmez
const Panel = lazy(() => import('./panel/Panel'))
const Davet = lazy(() => import('./panel/Davet'))

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/^\/(panel|mutfak)\/?$/.test(window.location.pathname) ? (
      <Suspense>
        <Panel mutfak={window.location.pathname.startsWith('/mutfak')} />
      </Suspense>
    ) : window.location.pathname.startsWith('/davet/') ? (
      <Suspense>
        <Davet />
      </Suspense>
    ) : (
      <Sayfa />
    )}
  </StrictMode>,
)
