// /api/servo rotaları. Hata kodu çeviri dosyasındaki "hata" anahtarıdır.
export class ServoHata extends Error {
  kod: string
  constructor(kod: string) {
    super(kod)
    this.kod = kod
  }
}

type Secenek = { body?: unknown; qr?: string; misafir?: string | null; cihaz?: string; token?: string; sepet?: string }

export async function servo<T = unknown>(yol: string, { body, qr, misafir, cihaz, token, sepet }: Secenek = {}, method = 'POST'): Promise<T> {
  const headers: Record<string, string> = {}
  if (qr) headers['X-QR'] = qr
  if (misafir) headers['X-Misafir'] = misafir
  if (cihaz) headers['X-Cihaz'] = cihaz
  if (sepet) headers['X-Sepet-Oturum'] = sepet
  if (token) headers.Authorization = token
  const res = await fetch(`/api/servo/${yol}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
  const veri = await res.json().catch(() => null)
  // PocketBase iletiyi büyük harfle başlatıp nokta ekler
  if (!res.ok) throw new ServoHata(String(veri?.message ?? '').replace(/\.$/, '').toLowerCase())
  return veri as T
}
