// Servo'nun hareketi (SPEC "Maskot"): zamana bağlı yaylar, dilim dilim bükülen kuyruk, ifade ve balon.
// Kare başına React çizimi olmasın diye doğrudan DOM'a yazar.
import kuyrukSag from './kuyruk-sag.webp'
import kuyrukSol from './kuyruk-sol.webp'
import { tepkiSec, type Gecmis, type Olay, type Sozler } from './tepki'

const W = 373, H = 249, PAY = 37, DILIM = 3
const DURUS = { z: -2, y: -6, x: -4 } // menüye bakış
const sinir = (v: number, m: number) => Math.max(-m, Math.min(m, v))

export function servoKur(kok: HTMLElement, sozler: () => Sozler) {
  const sakin = matchMedia('(prefers-reduced-motion: reduce)').matches
  const bul = <T extends HTMLElement>(s: string) => kok.querySelector<T>(s)!
  const dugme = bul('.servo-dugme'), egim = bul('.egim'), salla = bul('.salla'), isaret = bul('.isaret'), balon = bul('.balon')
  const goz = bul('[data-y="goz"]')
  const yuzler = [...kok.querySelectorAll<HTMLElement>('[data-y]')]

  const zamanlar = new Set<number>()
  const sonra = (ms: number, is: () => void) => {
    const id = window.setTimeout(() => { zamanlar.delete(id); is() }, ms)
    zamanlar.add(id)
    return id
  }
  const iptal = (id: number) => { clearTimeout(id); zamanlar.delete(id) }

  // --- kuyruk: py dönme noktası; a kök, b uç açısı ---
  const kuyruklar = [...kok.querySelectorAll('canvas')].map((tuval, i) => {
    const t = { x: tuval.getContext('2d')!, resim: new Image(), py: [55, 52][i], a: 0, v: 0, b: 0, w: 0 }
    t.resim.onload = () => ciz(t)
    t.resim.src = [kuyrukSol, kuyrukSag][i]
    return t
  })
  function ciz(t: (typeof kuyruklar)[number]) {
    if (!t.resim.complete) return
    const x = t.x
    x.clearRect(0, 0, 448, H)
    x.drawImage(t.resim, 0, 0, W, t.py, PAY, 0, W, t.py)
    for (let y = t.py; y < H; y += DILIM) {
      const k = (y - t.py) / (H - t.py), aci = ((t.a + (t.b - t.a) * k) * Math.PI) / 180
      x.drawImage(t.resim, 0, y, W, DILIM, PAY - (y - t.py) * Math.tan(aci), y, W, DILIM + 0.6)
    }
  }

  // --- kafa yayı; her şey durunca döngü de durur ---
  const hedef = { ...DURUS }, kafa = { ...DURUS }, hiz = { z: 0, y: 0, x: 0 }
  let yavas = DURUS.z + DURUS.y * 0.5, son = 0, kare = 0
  function uyan() {
    if (sakin || kare || document.hidden) return
    son = performance.now()
    kare = requestAnimationFrame(adim)
  }
  function adim(simdi: number) {
    const dt = Math.min(0.034, Math.max(0, simdi - son) / 1000)
    son = simdi
    let canli = false
    for (const k of ['z', 'y', 'x'] as const) {
      hiz[k] += (-70 * (kafa[k] - hedef[k]) - 15 * hiz[k]) * dt
      kafa[k] += hiz[k] * dt
      if (Math.abs(kafa[k] - hedef[k]) > 0.01 || Math.abs(hiz[k]) > 0.05) canli = true
    }
    egim.style.transform = `perspective(520px) rotateZ(${kafa.z.toFixed(2)}deg) rotateY(${kafa.y.toFixed(2)}deg) rotateX(${kafa.x.toFixed(2)}deg)`
    const yon = kafa.z + kafa.y * 0.5
    yavas += (yon - yavas) * Math.min(1, dt / 0.3)
    if (Math.abs(yon - yavas) > 0.02) canli = true
    for (const t of kuyruklar) {
      const th = -(yon - yavas) * 1.1
      t.v += (-49 * (t.a - th) - 3.9 * t.v) * dt
      t.a = sinir(t.a + t.v * dt, 7)
      t.w += (-30 * (t.b - t.a) - 3.4 * t.w) * dt
      t.b = sinir(t.b + t.w * dt, 10)
      ciz(t)
      if (Math.abs(t.v) > 0.05 || Math.abs(t.w) > 0.05 || Math.abs(t.a - th) > 0.02 || Math.abs(t.b - t.a) > 0.02) canli = true
    }
    kare = canli ? requestAnimationFrame(adim) : 0
  }
  function it(sol: number, sag = sol) { // derece/sn
    if (sakin) return
    kuyruklar[0].v += sol
    kuyruklar[1].v += sag
    uyan()
  }

  // --- ifade, balon, göz kırpma ---
  let ifadeSimdi = '', ifadeSonu = 0, balonSonu = 0
  function ifade(ad: string) {
    ifadeSimdi = ad
    for (const y of yuzler) y.classList.toggle('on', y.dataset.y === ad)
  }
  function oynat(sinif: 'zipla' | 'salla' | 'kon') {
    salla.classList.remove('zipla', 'kikir', 'kon')
    void salla.offsetWidth // animasyon baştan başlasın
    if (sinif === 'kon') {
      salla.classList.add('kon')
      it(-55, -45) // kuyruklar ileri savrulur
    } else if (sinif === 'zipla') {
      salla.classList.add('zipla')
      it(30, -30)
    } else {
      salla.classList.add('kikir')
      it(24)
      sonra(230, () => it(-34))
      sonra(480, () => it(20))
    }
  }
  function tepkiVer(olay: Olay) {
    // sıklık hafızası sayfaya değil masa oturumuna bağlıdır: yenilemede sıfırlanmaz
    const anahtar = `servo_tepki:${document.documentElement.dataset.oturum ?? ''}`
    let gecmis: Gecmis = {}
    try { gecmis = JSON.parse(localStorage.getItem(anahtar) ?? '{}') } catch { /* depolama kapalı */ }
    const sonuc = tepkiSec(olay, sozler(), gecmis, Date.now(), Math.random)
    try { localStorage.setItem(anahtar, JSON.stringify(sonuc.durum)) } catch { /* depolama kapalı */ }
    const tepki = sonuc.tepki
    if (!tepki) return
    ifade(tepki.ifade)
    iptal(ifadeSonu)
    ifadeSonu = sonra(tepki.sure, () => ifade(''))
    if (!sakin) {
      isaret.dataset.ifade = tepki.ifade
      isaret.classList.remove('cik')
      void isaret.offsetWidth
      isaret.classList.add('cik')
      if (tepki.hareket) oynat(tepki.hareket)
    }
    iptal(balonSonu)
    balon.classList.toggle('ac', !!tepki.soz)
    if (tepki.soz) {
      balon.textContent = tepki.soz
      balonSonu = sonra(Math.max(tepki.sure, 2600), () => { balon.classList.remove('ac'); balon.textContent = '' })
    } else balon.textContent = ''
  }
  let kirpmaSonu = 0
  function kirp() {
    iptal(kirpmaSonu)
    if (sakin || document.hidden) return
    kirpmaSonu = sonra(3000 + Math.random() * 3000, () => {
      if (!ifadeSimdi) {
        goz.classList.add('kirp', 'on')
        sonra(130, () => {
          if (ifadeSimdi !== 'goz') goz.classList.remove('on')
          sonra(120, () => goz.classList.remove('kirp'))
        })
      }
      kirp()
    })
  }

  // --- imlece ya da parmağa bakış ---
  let donusSonu = 0
  function don() {
    Object.assign(hedef, DURUS)
    uyan()
  }
  function bak(x: number, y: number, fare: boolean) {
    const r = dugme.getBoundingClientRect()
    const nx = sinir((x - (r.left + r.width / 2)) / (innerWidth * 0.5), 1)
    const ny = sinir((y - (r.top + r.height * 0.45)) / (innerHeight * 0.6), 1)
    Object.assign(hedef, { z: nx * 5, y: nx * 14, x: -ny * 12 })
    uyan()
    iptal(donusSonu)
    if (!fare) donusSonu = sonra(1600, don)
  }

  const dinle = new AbortController()
  const secenek = { signal: dinle.signal, passive: true }
  addEventListener('servo', (e) => tepkiVer((e as CustomEvent<Olay>).detail), secenek)
  if (!sakin) {
    const isaretci = (e: PointerEvent) => bak(e.clientX, e.clientY, e.pointerType === 'mouse')
    addEventListener('pointerdown', isaretci, secenek)
    addEventListener('pointermove', isaretci, secenek)
    addEventListener('touchmove', (e) => bak(e.touches[0].clientX, e.touches[0].clientY, false), secenek)
    document.documentElement.addEventListener('pointerleave', don, secenek)
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        cancelAnimationFrame(kare)
        kare = 0
        iptal(kirpmaSonu)
      } else {
        uyan()
        kirp()
      }
    }, secenek)
  }
  kirp()

  return () => {
    dinle.abort()
    cancelAnimationFrame(kare)
    zamanlar.forEach(clearTimeout)
  }
}
