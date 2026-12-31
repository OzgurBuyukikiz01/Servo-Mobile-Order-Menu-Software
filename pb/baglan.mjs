// Komutların ortak girişi: eksik ayarı açık bir iletiyle söyler ve superuser olarak bağlanır.
import PocketBase from 'pocketbase'

const dur = (ileti) => { console.error(ileti); process.exit(1) }

export function gerekli(...adlar) {
  const eksik = adlar.filter((ad) => !process.env[ad])
  if (eksik.length) dur(`.env içinde eksik ayar: ${eksik.join(', ')}\n.env.example dosyasını .env adıyla kopyalayıp doldurun (açıklamalar dosyanın içinde).`)
}

export async function baglan() {
  gerekli('PB_SUPERUSER_EMAIL', 'PB_SUPERUSER_PASSWORD')
  const adres = process.env.PB_URL || 'http://127.0.0.1:8090'
  const pb = new PocketBase(adres)
  pb.autoCancellation(false)
  try {
    await pb.collection('_superusers').authWithPassword(process.env.PB_SUPERUSER_EMAIL, process.env.PB_SUPERUSER_PASSWORD)
  } catch (e) {
    dur(e.status === 0
      ? `Servo'ya ulaşılamadı: ${adres}. Önce başlatın: npm run pb`
      : 'Yönetici girişi olmadı. .env içindeki PB_SUPERUSER_* değiştiyse: npm run setup')
  }
  return pb
}
