/// <reference path="../pb_data/types.d.ts" />
// SPEC bölüm 6'daki 17 tablo. Kurallar burada kilitli (yalnızca superuser); açanlar sonraki migration'da.
// Para alanları kuruş cinsinden tam sayıdır (onlyInt).
migrate((app) => {
  const text = (name, extra) => ({ name, type: 'text', ...extra })
  const bool = (name) => ({ name, type: 'bool' })
  const int = (name, extra) => ({ name, type: 'number', onlyInt: true, ...extra })
  const date = (name) => ({ name, type: 'date' })
  const created = { name: 'olusturma', type: 'autodate', onCreate: true }
  const json = (name) => ({ name, type: 'json', maxSize: 100000 })
  const file = (name, maxSize, mimeTypes) => ({ name, type: 'file', maxSelect: 1, maxSize, mimeTypes })
  const select = (name, values, extra) => ({ name, type: 'select', maxSelect: 1, values, required: true, ...extra })
  // gizli anahtar: boş bırakılırsa sunucu üretir, API yanıtlarında dönmez
  const key = (name) => text(name, {
    required: true, hidden: true, min: 20, max: 64, autogeneratePattern: '[a-z0-9]{32}',
  })
  const rel = (name, target, extra) => ({
    name, type: 'relation', maxSelect: 1, required: true,
    collectionId: app.findCollectionByNameOrId(target).id, ...extra,
  })

  const create = (name, fields, indexes = []) => {
    const all = name === 'isletmeler' ? fields : [rel('isletme', 'isletmeler'), ...fields]
    app.save(new Collection({ type: 'base', name, fields: all, indexes }))
  }
  const unique = (table, cols, where = '') =>
    `CREATE UNIQUE INDEX idx_${table}_${cols.replace(/\W+/g, '_')} ON ${table} (${cols}) ${where}`

  const images = ['image/jpeg', 'image/png', 'image/webp']

  create('isletmeler', [
    text('ad', { required: true, max: 100 }),
    text('kisa_ad', { required: true, max: 60, pattern: '^[a-z0-9-]+$' }),
    file('logo', 2 * 1024 * 1024, images),
    text('renk', { max: 7, pattern: '^#[0-9a-fA-F]{6}$' }),
    json('diller'),
    bool('ar_acik'),
    bool('aktif'),
  ], [unique('isletmeler', 'kisa_ad')])

  create('personel', [
    rel('kullanici', 'users', { cascadeDelete: true }),
    select('rol', ['garson', 'sahip']),
    select('durum', ['bekliyor', 'aktif', 'pasif']),
  ], [unique('personel', 'kullanici')]) // bilinen sınırlama: bir kullanıcı tek işletme

  create('personel_davetleri', [
    key('anahtar'),
    rel('olusturan', 'personel'),
    date('son_gecerlilik'),
  ], [unique('personel_davetleri', 'anahtar')])

  create('masalar', [
    text('ad', { required: true, max: 40 }),
    key('qr_anahtari'),
  ], [unique('masalar', 'qr_anahtari')])

  create('kategoriler', [text('ad', { required: true, max: 80 }), int('sira')])

  create('urunler', [
    rel('kategori', 'kategoriler'),
    text('ad', { required: true, max: 100 }),
    text('aciklama', { max: 1000 }),
    int('fiyat_kurus', { min: 0 }),
    json('alerjenler'),
    file('fotograf', 5 * 1024 * 1024, images),
    file('model_glb', 5 * 1024 * 1024),
    file('model_usdz', 5 * 1024 * 1024),
    bool('tukendi'),
    bool('aktif'),
  ])

  create('secenek_gruplari', [
    rel('urun', 'urunler', { cascadeDelete: true }),
    text('ad', { required: true, max: 80 }),
    bool('zorunlu'),
    bool('coklu_secim'),
  ])

  create('secenekler', [
    rel('grup', 'secenek_gruplari', { cascadeDelete: true }),
    text('ad', { required: true, max: 80 }),
    int('fiyat_farki_kurus'),
  ])

  create('ceviriler', [
    select('kayit_turu', ['kategoriler', 'urunler', 'secenek_gruplari', 'secenekler']),
    text('kayit', { required: true, max: 15 }),
    text('dil', { required: true, max: 8 }),
    select('alan', ['ad', 'aciklama']),
    text('metin', { required: true, max: 1000 }),
  ], [unique('ceviriler', 'kayit, dil, alan')])

  create('masa_oturumlari', [
    rel('masa', 'masalar'),
    date('acilis'),
    date('kapanis'),
    rel('acan_personel', 'personel', { required: false }),
    select('durum', ['acik', 'kapali']),
    int('kisi_sayisi', { min: 0 }),
  ], [unique('masa_oturumlari', 'masa', "WHERE durum = 'acik'")])

  create('misafirler', [
    rel('oturum', 'masa_oturumlari'),
    text('takma_ad', { required: true, max: 30 }),
    key('misafir_anahtari'),
  ], [unique('misafirler', 'misafir_anahtari')])

  create('siparisler', [
    rel('oturum', 'masa_oturumlari'),
    rel('misafir', 'misafirler'),
    select('durum', ['yeni', 'hazirlaniyor', 'hazir', 'teslim', 'iptal']),
    created,
    json('degisiklik_istegi'),
  ])

  create('siparis_kalemleri', [
    rel('siparis', 'siparisler', { cascadeDelete: true }),
    rel('urun', 'urunler'),
    int('adet', { required: true, min: 1, max: 50 }),
    int('birim_fiyat_kurus', { min: 0 }),
    text('not', { max: 200 }),
    rel('paylasanlar', 'misafirler', { required: false, maxSelect: 20 }),
  ])

  create('kalem_secenekleri', [
    rel('siparis_kalemi', 'siparis_kalemleri', { cascadeDelete: true }),
    rel('secenek', 'secenekler'),
    int('fiyat_farki_kurus'),
  ], [unique('kalem_secenekleri', 'siparis_kalemi, secenek')])

  create('cagrilar', [
    rel('masa', 'masalar'),
    rel('oturum', 'masa_oturumlari', { required: false }),
    select('tur', ['masa_ac', 'garson', 'hesap']),
    select('durum', ['bekliyor', 'onaylandi', 'reddedildi', 'dustu']),
    created,
  ])

  create('odeme_isaretleri', [
    rel('oturum', 'masa_oturumlari'),
    rel('misafir', 'misafirler', { required: false }),
    int('tutar_kurus', { required: true, min: 1 }),
    rel('isaretleyen', 'personel'),
  ])

  create('asistan_kayitlari', [
    rel('oturum', 'masa_oturumlari', { required: false }),
    text('soru', { max: 2000 }),
    text('cevap', { max: 2000 }),
    json('arac_cagrilari'),
    int('sure_ms', { min: 0 }),
    text('model', { max: 100 }),
  ])

  // Varsayılan users koleksiyonu herkese kayıt açıktır. Hesaplar davetle açılacak (aşama 4).
  const users = app.findCollectionByNameOrId('users')
  users.createRule = null
  users.deleteRule = null
  app.save(users)
}, (app) => {
  for (const name of [
    'asistan_kayitlari', 'odeme_isaretleri', 'cagrilar', 'kalem_secenekleri', 'siparis_kalemleri',
    'siparisler', 'misafirler', 'masa_oturumlari', 'ceviriler', 'secenekler', 'secenek_gruplari',
    'urunler', 'kategoriler', 'masalar', 'personel_davetleri', 'personel', 'isletmeler',
  ]) app.delete(app.findCollectionByNameOrId(name))
})
