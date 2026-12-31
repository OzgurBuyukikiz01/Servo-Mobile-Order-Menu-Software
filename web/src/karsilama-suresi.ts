// Karşılama, işletme başına 3 saatte bir çıkar. index.html'deki ön boyama betiği aynı kuralı kullanır.
export const PENCERE = 3 * 60 * 60 * 1000

export function karsilamaGerekli(kayit: string | null, simdi: number) {
  try {
    const yas = simdi - JSON.parse(kayit ?? '').an
    return !(yas >= 0 && yas < PENCERE)
  } catch {
    return true
  }
}
