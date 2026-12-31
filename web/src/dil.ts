// SPEC 10: elle seçim, yoksa telefonun dil sırası; yalnızca işletmenin sunduğu ve arayüzü çevrilmiş diller.
export function dilSec(arayuz: string[], isletme: string[] | undefined, telefon: readonly string[], secim?: string | null) {
  const ortak = arayuz.filter((d) => !isletme?.length || isletme.includes(d))
  const secenekler = ortak.length ? ortak : ['tr']
  const dil = [secim, ...telefon.map((l) => l.slice(0, 2).toLowerCase()), 'en', 'tr'].find((d) => d && secenekler.includes(d))
  return { dil: dil ?? secenekler[0], secenekler }
}
