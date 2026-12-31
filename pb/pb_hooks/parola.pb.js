/// <reference path="../pb_data/types.d.ts" />
// SPEC 3.3: parolayı kullanıcı PocketBase'in kendi güncellemesiyle değiştirir (eski parola sorulur, başkasınınki
// değiştirilemez, eski oturumlar düşer). Burada yalnız komutla verilen ilk parolanın değiştirilme zorunluluğu var.

// zorunluluk sürerken giriş, kendi parolasını yazma ve kendi personel kaydını okuma dışında her istek kapalı
routerUse((e) => {
  const a = e.auth
  if (!a || a.collection().name !== 'users') return e.next()
  const bekleyen = e.app.findRecordsByFilter('personel', 'kullanici = {:k} && parola_zorunlu = true', '', 1, 0, { k: a.id })
  if (!bekleyen.length) return e.next()
  const yol = String(e.request.url.path)
  const yontem = e.request.method
  const serbest = yol.startsWith('/api/collections/users/auth-') ||
    (yontem === 'PATCH' && yol === `/api/collections/users/records/${a.id}`) ||
    (yontem === 'GET' && yol === '/api/collections/personel/records')
  if (!serbest) throw new ForbiddenError('parola_degismeli')
  return e.next()
})

onRecordUpdateRequest((e) => {
  const { password, oldPassword } = e.requestInfo().body
  const kendisi = e.auth && e.auth.id === e.record.id && !!password
  if (kendisi && password === oldPassword) throw new BadRequestError('parola_ayni')
  e.next()
  if (!kendisi) return
  for (const p of e.app.findRecordsByFilter('personel', 'kullanici = {:k} && parola_zorunlu = true', '', 0, 0, { k: e.record.id })) {
    p.set('parola_zorunlu', false)
    e.app.save(p)
  }
}, 'users')
