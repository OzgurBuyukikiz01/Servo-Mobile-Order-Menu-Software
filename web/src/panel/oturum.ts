// Personel oturumu: müşteri sayfasından ayrı saklanır.
import PocketBase, { LocalAuthStore } from 'pocketbase'

export const pb = new PocketBase(window.location.origin, new LocalAuthStore('servo_personel'))
pb.autoCancellation(false)

// SDK her 401'de oturumu siler; parola değişirken eski anahtarla yolda olan isteğin geç gelen 401'i
// yeni oturumu da silerdi. Silme burada yapılır ve emekli edilen anahtarın 401'i sayılmaz.
let emekli = ''
export const emekliEt = (anahtar: string) => { emekli = anahtar }
pb.autoClearAuthStore(false)
pb.afterSend = (cevap, veri, secenek?: { headers?: Record<string, string> }) => {
  if (cevap.status === 401 && !(emekli && secenek?.headers?.Authorization === emekli)) pb.authStore.clear()
  return veri
}
