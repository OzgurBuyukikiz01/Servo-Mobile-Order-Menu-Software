// Kendi parolasını değiştirme (SPEC 3.3). PocketBase eski parolayı ister ve eski oturumları düşürür;
// bu yüzden ardından yeni parolayla yeniden giriş yapılır.
import { ClientResponseError } from 'pocketbase'
import { useState, type FormEvent } from 'react'
import type { Metinler } from '../i18n'
import { emekliEt, pb } from './oturum'

export function Parola({ metin, bitti }: { metin: Metinler; bitti?: () => void }) {
  const m = metin.panel
  const [durum, setDurum] = useState<{ hata?: string; tamam?: boolean }>({})
  const degistir = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const form = e.currentTarget
    const f = new FormData(form)
    const parola = String(f.get('yeni'))
    setDurum({})
    const kayit = pb.authStore.record!
    emekliEt(pb.authStore.token) // bu andan sonra bu anahtarın reddedilmesi beklenir
    try {
      await pb.collection('users').update(kayit.id, { oldPassword: f.get('eski'), password: parola, passwordConfirm: parola })
    } catch (x) {
      emekliEt('')
      const yanit = x instanceof ClientResponseError ? x.response : null
      setDurum({ hata: yanit?.data?.oldPassword ? m.eskiYanlis : /parola_ayni/i.test(yanit?.message ?? '') ? m.parolaAyni : metin.hata.kaydedilemedi })
      return
    }
    try {
      // eski (artık geçersiz) anahtar gönderilirse giriş reddedilir
      await pb.collection('users').authWithPassword(kayit.email, parola, { headers: { Authorization: '' } })
    } catch {
      pb.authStore.clear() // parola değişti, eski oturum öldü: yeni parolayla giriş ekranından girilir
      return
    }
    form.reset()
    setDurum({ tamam: true })
    bitti?.()
  }
  return (
    <form className="parola" onSubmit={(e) => void degistir(e)}>
      <label className="alan">
        <span>{m.eskiParola}</span>
        <input name="eski" type="password" required autoComplete="current-password" />
      </label>
      <label className="alan">
        <span>{m.yeniParola}</span>
        <input name="yeni" type="password" required minLength={8} maxLength={70} autoComplete="new-password" />
      </label>
      {durum.hata && <p className="hata" role="alert">{durum.hata}</p>}
      {durum.tamam && <p role="status">{m.parolaDegisti}</p>}
      <button type="submit" className="ana">{m.parolaDegistir}</button>
    </form>
  )
}
