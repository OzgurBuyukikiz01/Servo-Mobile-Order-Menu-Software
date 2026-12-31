// assistant/.env'den PocketBase'e geçen ayarlar. Model anahtarı PocketBase'e verilmez.
import { existsSync, readFileSync } from 'node:fs'
import { parseEnv } from 'node:util'

const DOSYA = new URL('../assistant/.env', import.meta.url)

export function pbOrtami(cevre = process.env, dosya = existsSync(DOSYA) ? parseEnv(readFileSync(DOSYA, 'utf8')) : {}) {
  const env = { ...dosya, ...cevre }
  env.ASISTAN_SERVIS ||= 'http://127.0.0.1:8095'
  env.ASISTAN_ACIK = env.ASISTAN_ADRES && env.ASISTAN_MODEL && env.ASISTAN_GIZLI ? '1' : ''
  delete env.ASISTAN_ANAHTAR
  return env
}
