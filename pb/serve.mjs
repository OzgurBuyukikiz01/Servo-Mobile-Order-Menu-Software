// PocketBase'i depo içindeki migration ve kanca klasörleriyle başlatır.
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { pbOrtami } from './asistan-ayari.mjs'

const dir = fileURLToPath(new URL('.', import.meta.url))
export const bin = dir + (process.platform === 'win32' ? 'pocketbase.exe' : 'pocketbase')
export const flags = (dataDir = dir + 'pb_data') => [
  `--dir=${dataDir}`,
  `--migrationsDir=${dir}pb_migrations`,
  `--hooksDir=${dir}pb_hooks`,
  '--automigrate=false',
  '--dev=false', // geçici klasörden çalışınca kendiliğinden açılır ve parola özetlerini ekrana yazar
]

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  // --http=0.0.0.0:8090 gibi ek bayraklar aynen geçer.
  if (!existsSync(bin)) {
    console.error('PocketBase kurulu değil. Önce: npm run setup')
    process.exit(1)
  }
  // derlenmiş web arayüzü aynı adresten sunulur; geliştirmede `npm run dev` kendi adresini açar
  const web = fileURLToPath(new URL('../web/dist', import.meta.url))
  if (!existsSync(web)) console.log('Web arayüzü derlenmemiş: npm run build (geliştirmede npm run dev).')
  const pb = spawn(bin, ['serve', ...flags(), `--publicDir=${web}`, ...process.argv.slice(2)], { stdio: 'inherit', env: pbOrtami() })
    .on('exit', (code) => process.exit(code ?? 0))
  process.on('SIGTERM', () => pb.kill('SIGTERM')) // docker stop: PocketBase düzgün kapansın
}
