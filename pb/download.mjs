// Sabitlenen PocketBase sürümünü projenin resmi adresinden (ganigeorgiev.com) indirir ve sağlama toplamını doğrular.
// Arşiv ve checksums.txt pb/indirme/ altında kalır; oraya konan kopyadan internetsiz de kurulur.
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

export const VERSION = '0.43.1'
// Arşiv ve checksums.txt aynı sunucudan geldiği için beklenen değerler burada da sabit.
// Sürüm yükseltirken güncellenir.
const SHA256 = {
  windows_amd64: '79083543857919f18bb53a946f1635393ddfa48d0d0d1914c43e6f611dc0e91f',
  linux_amd64: '1e36956cd0bffa047fc62974cb42d190964eb33658952c9dbf9bd3aa3d5b3d2f',
  linux_arm64: '40ca5775a17bd2d8d92e5caac839e8e3a7e560043648dcb00f00bf6dc3ae80a0',
  darwin_amd64: '6b918e5beedde27153be01a2682b5a1c945cdf9a4c2e8cbe06e0bf6b97c77126',
  darwin_arm64: '4b6da7b3a030d21e730654c57acf3eae40111ebccd86f16472b8b6d4fbc660d0',
}
const dir = fileURLToPath(new URL('.', import.meta.url))
const win = process.platform === 'win32'
const bin = dir + (win ? 'pocketbase.exe' : 'pocketbase')

if (existsSync(bin) && execFileSync(bin, ['--version']).toString().includes(VERSION)) {
  console.log(`PocketBase ${VERSION} zaten kurulu.`)
  process.exit(0)
}

const os = { win32: 'windows', linux: 'linux', darwin: 'darwin' }[process.platform]
const arch = { x64: 'amd64', arm64: 'arm64' }[process.arch]
if (!os || !arch) throw new Error(`Desteklenmeyen platform: ${process.platform} ${process.arch}`)
const name = `pocketbase_${VERSION}_${os}_${arch}.zip`
const base = `https://ganigeorgiev.com/meta/pocketbase/pocketbase/download/v${VERSION}/`
const cache = `${dir}indirme/v${VERSION}/`
mkdirSync(cache, { recursive: true })

async function get(file) {
  if (existsSync(cache + file)) return readFileSync(cache + file)
  const res = await fetch(base + file)
  if (!res.ok) throw new Error(`${file}: HTTP ${res.status}`)
  return Buffer.from(await res.arrayBuffer())
}

const [zip, sums] = await Promise.all([get(name), get('checksums.txt')])
const expected = sums.toString().split('\n').map((l) => l.trim().split(/\s+/)).find((p) => p[1] === name)?.[0]
const actual = createHash('sha256').update(zip).digest('hex')
const pinned = SHA256[`${os}_${arch}`]
if (!pinned) throw new Error(`${os}_${arch} için sabitlenmiş sağlama toplamı yok; download.mjs içine ekleyin`)
if (actual !== expected || actual !== pinned) {
  throw new Error(`Sağlama toplamı uyuşmuyor: sabit ${pinned}, yayımlanan ${expected}, gelen ${actual}`)
}

// yalnızca doğrulanan dosyalar saklanır
const archive = cache + name
writeFileSync(archive, zip)
writeFileSync(cache + 'checksums.txt', sums)
const exe = win ? 'pocketbase.exe' : 'pocketbase'
if (win) {
  // Windows'un kendi tar'ı zip açar; PATH'teki GNU tar açamaz.
  execFileSync(`${process.env.SystemRoot}\\System32\\tar.exe`, ['-xf', archive, '-C', dir, exe])
} else {
  execFileSync('unzip', ['-o', archive, exe, '-d', dir])
}
console.log(`PocketBase ${VERSION} kuruldu (sha256 doğrulandı).`)
