// Yüklenen görsel (SPEC 7, Dosyalar): tür içeriğin ilk baytlarından anlaşılır, ad sunucuda üretilir.
// Kullanıcının dosya adı saklanmaz. Boyut tavanı alan tanımında (migration).
const IMZALAR = [
  ['jpg', (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff],
  ['png', (b) => [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((x, i) => b[i] === x)],
  ['webp', (b) => [...'RIFF'].every((c, i) => b[i] === c.charCodeAt(0)) && [...'WEBP'].every((c, i) => b[8 + i] === c.charCodeAt(0))],
]

module.exports = (record, alan) => {
  for (const dosya of record.getUnsavedFiles(alan)) {
    const okuyucu = dosya.reader.open()
    let bas
    try { bas = toBytes(okuyucu, 12) } finally { okuyucu.close() }
    const tur = IMZALAR.find(([, uyar]) => uyar(bas))
    if (!tur) throw new BadRequestError('dosya_turu')
    dosya.name = `${$security.randomString(32)}.${tur[0]}`
  }
}
