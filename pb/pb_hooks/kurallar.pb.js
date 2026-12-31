/// <reference path="../pb_data/types.d.ts" />
// Her kanca ayrı bir bağlamda çalışır; ortak kod require ile içeride yüklenir.

onRecordValidate((e) => {
  require(`${__hooks}/isletme.js`)(e.app, e.record)
  e.next()
},
  'personel', 'personel_davetleri', 'masalar', 'kategoriler', 'urunler', 'secenek_gruplari', 'secenekler',
  'ceviriler', 'masa_oturumlari', 'misafirler', 'siparisler', 'siparis_kalemleri', 'kalem_secenekleri',
  'cagrilar', 'odeme_isaretleri', 'asistan_kayitlari', 'masa_beklemeleri', 'yazicilar', 'fis_isleri',
)

// SPEC 7.6: sipariş anındaki fiyat sunucuda üründen ve seçenekten alınır; istemcinin değeri yok sayılır.
onRecordCreate((e) => {
  e.record.set('birim_fiyat_kurus', e.app.findRecordById('urunler', e.record.get('urun')).get('fiyat_kurus'))
  e.next()
}, 'siparis_kalemleri')

onRecordCreate((e) => {
  e.record.set('fiyat_farki_kurus', e.app.findRecordById('secenekler', e.record.get('secenek')).get('fiyat_farki_kurus'))
  e.next()
}, 'kalem_secenekleri')

// Sahip bu alanı doğrudan yazar (SPEC 4.4): biçimi burada denetlenir.
// Türkçe asıl metindir: sunulan diller arasında her zaman bulunur.
onRecordValidate((e) => {
  const v = JSON.parse(e.record.getString('diller') || 'null')
  if (v !== null && !(Array.isArray(v) && v.includes('tr') && v.every((x) => /^[a-z]{2}$/.test(x)))) throw new BadRequestError('diller')
  e.next()
}, 'isletmeler')

onRecordValidate((e) => {
  require(`${__hooks}/yukleme.js`)(e.record, e.record.collection().name === 'urunler' ? 'fotograf' : 'logo')
  e.next()
}, 'urunler', 'isletmeler')
