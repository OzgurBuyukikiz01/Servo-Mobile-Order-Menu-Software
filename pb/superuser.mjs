// .env içindeki yöneticiyi (superuser) oluşturur ya da parolasını günceller. Varsayılan parola yoktur.
import { execFileSync } from 'node:child_process'
import { gerekli } from './baglan.mjs'
import { bin, flags } from './serve.mjs'

gerekli('PB_SUPERUSER_EMAIL', 'PB_SUPERUSER_PASSWORD')
const { PB_SUPERUSER_EMAIL: email, PB_SUPERUSER_PASSWORD: password } = process.env
if (password.length < 10) {
  console.error('PB_SUPERUSER_PASSWORD en az 10 karakter olmalı.')
  process.exit(1)
}
// "--": tireyle başlayan parola seçenek sanılmasın
execFileSync(bin, ['superuser', 'upsert', ...flags(), '--', email, password], { stdio: 'inherit' })
