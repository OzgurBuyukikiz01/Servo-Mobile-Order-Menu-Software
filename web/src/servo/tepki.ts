// SPEC "Maskot": hangi olayda hangi ifade, olasılıklar ve sıklık kuralı. Saf; import yok (node testi doğrudan okur).
export type Olay = 'masaAcildi' | 'sepeteEklendi' | 'tukendi' | 'hesapIstendi' | 'dokunuldu' | 'kondu'
export type Ifade = 'sevinc' | 'uzgun' | 'saskin' | 'kikir' | 'somurt'
export type Tepki = { ifade: Ifade; sure: number; hareket?: 'zipla' | 'salla' | 'kon'; soz?: string }
export type Gecmis = { sonEkleme?: number }
export type Sozler = {
  masaAcildi: string[]
  sepeteEklendi: { kikir: string[]; saskin: string[] }
  tukendi: string[]
  hesapIstendi: { uzgun: string[]; somurt: string[] }
}

export const servoOlay = (ad: Olay) => window.dispatchEvent(new CustomEvent('servo', { detail: ad }))

export function tepkiSec(olay: Olay, sozler: Sozler, gecmis: Gecmis, simdi: number, rastgele: () => number): { tepki: Tepki | null; durum: Gecmis } {
  const birini = (havuz: string[]) => havuz[Math.floor(rastgele() * havuz.length)]
  const uzgunMu = () => (rastgele() < 0.5 ? 'uzgun' : 'somurt')
  const ver = (tepki: Tepki, durum = gecmis) => ({ tepki, durum })

  switch (olay) {
    case 'masaAcildi':
      return ver({ ifade: 'sevinc', sure: 2800, hareket: 'zipla', soz: birini(sozler.masaAcildi) })
    case 'sepeteEklendi': {
      // ilk eklemede her zaman; sonra en az 20 sn arayla ve üçte bir olasılıkla
      const { sonEkleme } = gecmis
      if (sonEkleme !== undefined && (simdi - sonEkleme < 20_000 || rastgele() >= 1 / 3)) return { tepki: null, durum: gecmis }
      const ifade = rastgele() < 0.65 ? 'kikir' : 'saskin'
      return ver({ ifade, sure: 1800, hareket: 'zipla', soz: birini(sozler.sepeteEklendi[ifade]) }, { sonEkleme: simdi })
    }
    case 'tukendi':
      return ver({ ifade: uzgunMu(), sure: 2200, soz: birini(sozler.tukendi) })
    case 'hesapIstendi': {
      const ifade = uzgunMu()
      return ver({ ifade, sure: 3000, soz: birini(sozler.hesapIstendi[ifade]) })
    }
    case 'dokunuldu':
      return ver({ ifade: 'kikir', sure: 1300, hareket: 'salla' })
    case 'kondu': // karşılamadan köşeye zıplayıp konunca
      return ver({ ifade: 'sevinc', sure: 1500, hareket: 'kon' })
  }
}
