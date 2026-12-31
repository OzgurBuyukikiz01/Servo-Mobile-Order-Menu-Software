// Asistanın saf kuralları (SPEC 8): alerji/sağlık tanıma, cevap kalıbı, çok satanlar. Tek kopya:
// rota, testler ve ölçüm betiği bunu kullanır. Eşleştirme Türkçe harfleri sadeleştirilmiş metinde yapılır
// (goja'da yerel küçük harf ve ASCII dışı \b güvenilmez).
const YUZLER = ['notr', 'acikmis', 'dusunuyor', 'uzgun']
const METIN_SINIRI = 300
const EN_COK_KART = 5
const SADE = { ı: 'i', ş: 's', ğ: 'g', ç: 'c', ö: 'o', ü: 'u', â: 'a', î: 'i', û: 'u', '’': "'" }
const sade = (s) => String(s).replace(/[İI]/g, 'i').toLowerCase().replace(/[ışğçöüâîû’]/g, (h) => SADE[h])

const SAGLIK = new RegExp([
  'alerj', 'allerg', 'intoleran', 'colyak', 'c(o)?eliac', 'gluten', 'laktoz', 'lactose', 'diyabet', 'diabet', 'seker hasta',
  'hamile', 'pregnan', 'tansiyon', 'blood pressure', 'saglik', 'health', 'kalp (hasta|rahatsiz)', 'heart (condition|disease)',
  'ilac kullan', 'medication', 'kolesterol', 'cholesterol', 'fistik', 'findik', 'peanut', '(^|[^a-z])nuts?($|[^a-z])',
  '(sut|yumurta|susam|soya)suz', '(yumurta|susam|soya)siz', '(dairy|milk|egg|soy|sesame)[- ]free',
  'dokunuyor', 'yiyemi', 'yiyemem', 'icemi', 'icemem', "(can'?t|cannot) (eat|have|drink)",
  'icinde .*(var|yok)', 'iceri(r|yor)', 'icermez', 'contain',
].join('|'))
const saglikMi = (metin) => SAGLIK.test(sade(metin))

// anahtar (SPEC 6) -> soruda arananlar; yer fıstığı sert kabukludan önce
const ALERJENLER = [
  ['gluten', 'gluten|bugday|wheat|colyak|c(o)?eliac'], ['kabuklular', 'kabuklu deniz|crustacean|karides|shrimp'],
  ['yumurta', 'yumurta|egg'], ['balik', 'balik|fish'], ['yerfistigi', 'yer ?fistig|peanut'], ['soya', 'soya|soy'],
  ['sut', 'sut|laktoz|lactose|dairy|milk'], ['sert_kabuklu', 'findik|fistik|ceviz|badem|kaju|nut|almond|cashew'],
  ['kereviz', 'kereviz|celery'], ['hardal', 'hardal|mustard'], ['susam', 'susam|sesame'], ['sulfit', 'sulfit|sul(f|ph)ite'],
  ['aci_bakla', 'aci bakla|lupin'], ['yumusakca', 'yumusakca|mollus|midye'],
]

const kacir = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const HARF = 'a-z0-9\\u00c0-\\u1fff'
const tamSozcuk = (sozcuk) => new RegExp(`(^|[^${HARF}])${kacir(sade(sozcuk))}(?=$|[^${HARF}])`, 'g')
const kelimeVar = (metin, sozcuk) => tamSozcuk(sozcuk).test(sade(metin))

// menu: [{ id, ad, adlar: [asıl ad, çeviri], fiyat_tl, aciklama, tukendi, cok_satan, alerjenler }]
const adiGeciyor = (metin, ad) => {
  const a = sade(ad)
  // ekler sona gelir ("lattede"): yalnız baştaki sınır aranır
  return a.length >= 2 && new RegExp(`(^|[^a-z0-9])${kacir(a)}`).test(metin)
}

// alerji sorusuna modelsiz yanıt: adı geçen ürünler; yoksa adı geçen alerjeni içerdiği kayıtlı olanlar
const alerjiListesi = (soru, menu) => {
  const s = sade(soru)
  const adli = menu.filter((u) => u.adlar.some((ad) => adiGeciyor(s, ad)))
  if (adli.length) return { urunler: adli.map((u) => u.id), alerjen: null }
  const bulunan = ALERJENLER.find(([, desen]) => new RegExp(desen).test(s))
  const alerjen = bulunan ? bulunan[0] : null
  return { urunler: alerjen ? menu.filter((u) => !u.tukendi && u.alerjenler.includes(alerjen)).map((u) => u.id) : [], alerjen }
}

// modele giden menü: gerçek kimlik yerine 1'den başlayan sıra numarası; dogrula aynı diziyle geri çevirir
const modelMenusu = (menu) => menu.map((u, i) => ({
  no: i + 1, ad: u.ad, fiyat_tl: u.fiyat_tl, aciklama: u.aciklama, alerjenler: u.alerjenler, tukendi: u.tukendi, cok_satan: u.cok_satan,
}))
const numaradan = (no, menu) => (typeof no === 'number' || (typeof no === 'string' && /^[0-9]+$/.test(no)) ? menu[Number(no) - 1] : undefined)

// para birimi yalnız bir sayının (rakam ya da yazıyla) yanında: "you can try" fiyat değildir.
// "one" listede yok: "give this one try" gibi sözler takılmasın; "one hundred lira" yine yakalanır.
const SAYI = `([0-9]|bir|iki|uc|dort|bes|alti|yedi|sekiz|dokuz|on|yirmi|otuz|kirk|elli|altmis|yetmis|seksen|doksan|yuz|bin|bucuk|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|[a-z]+teen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|half)`
const PARA = new RegExp([
  `${SAYI}[ -]*(turk(ish)? )?([₺$€£]|lira|kurus|dolar|dollar|euro|pound|(tl|usd|eur)($|[^a-z]))`,
  `(^|[^a-z])${SAYI} *try($|[^a-z])`, '[₺$€£] *' + SAYI, '(^|[^a-z])(tl|try|usd|eur) *[0-9]',
].join('|'))
const paraMi = (metin) => PARA.test(sade(metin))

const BAGLANTI = /https?:|www\.|\.com($|[^a-z])/
const IDDIA = /en cok (satan|tercih)|cok (satan|sevilen)|en sevilen|populer|popular|best[- ]?sell|favou?rite/

// metinde tam adı geçen ürünler; her öğe o adı taşıyan ürünlerin listesi. Uzun ad önce aranır ve
// çıkarılır: "Matcha latte" ayrıca "Latte" sayılmaz.
const adiGecenler = (metin, menu) => {
  const adlar = new Map()
  for (const u of menu) for (const ad of u.adlar.map(sade)) {
    if (ad.length < 2) continue
    if (!adlar.has(ad)) adlar.set(ad, [])
    if (!adlar.get(ad).includes(u)) adlar.get(ad).push(u)
  }
  let kalan = sade(metin)
  const bulunan = []
  for (const ad of [...adlar.keys()].sort((a, b) => b.length - a.length)) {
    const yeni = kalan.replace(tamSozcuk(ad), '$1 ')
    if (yeni !== kalan) bulunan.push(adlar.get(ad))
    kalan = yeni
  }
  return bulunan
}

// Dil: sorunun ve cevabın Türkçe mi İngilizce mi olduğu sık sözcüklerden (sade yazılmış) ve Türkçe harflerden
// anlaşılır. shortcut: yalnız tr ve en ayırt edilir, yeni bir cevap dili eklenince sözlüğü de eklenir.
const SOZLUK = {
  tr: new RegExp(`^(${[
    'bir', 've', 'veya', 'ya', 'da', 'de', 'ile', 'icin', 'ne', 'neler', 'nasil', 'hangi', 'hangisi', 'var', 'yok', 'bu', 'su', 'cok', 'daha', 'ama', 'gibi', 'olarak',
    'bana', 'beni', 'sana', 'size', 'sizin', 'biz', 'ben', 'sey', 'seyler', 'seker', 'kahve', 'kahvenin', 'cay', 'su', 'sut', 'buz', 'tatli', 'tuzlu', 'soguk', 'sicak', 'sade', 'hafif', 'taze', 'buzlu', 'sutlu',
    'iyi', 'guzel', 'lezzetli', 'harika', 'yanina', 'yaninda', 'yanindaki', 'gider', 'olur', 'olsun', 'olan', 'degil', 'lazim', 'lutfen', 'hafiftir', 'icecek', 'yiyecek', 'istiyorum', 'isterim', 'oner', 'yaz', 'soyle', 'anlat',
    'mi', 'mu', 'misin', 'misiniz', 'musunuz', 'ideal', 'secenek', 'secim', 'tercih', 'eslik', 'en',
  ].join('|')}|[a-z]+(iyor|uyor|abilir|ebilir|ayabilir|eyebilir|erim|arim|iniz|unuz|irsin|ersin|arsin|dir|lari|leri|yorum)[a-z]*|[a-z]+(mek|mak))$`),
  en: new RegExp(`^(${[
    'the', 'a', 'an', 'and', 'or', 'of', 'to', 'for', 'with', 'without', 'from', 'on', 'if', 'but', 'is', 'are', 'be', 'it', 'its', 'this', 'that', 'there', 'these', 'as', 'at', 'by',
    'i', 'you', 'your', 'we', 'our', 'me', 'my', 'they', 'do', 'does', 'not', 'no', 'have', 'has', 'can', 'could', 'would', 'should', 'will', 'might', 'may', 'like', 'want', 'need', 'try', 'recommend', 'suggest', 'enjoy', 'looking',
    'what', 'which', 'how', 'who', 'where', 'when', 'tell', 'show', 'give', 'about', 'some', 'something', 'any', 'anything', 'one', 'please', 'more', 'most', 'very', 'great', 'good', 'best', 'perfect', 'perfectly', 'delicious', 'refreshing',
    'hot', 'cold', 'iced', 'warm', 'sweet', 'milky', 'strong', 'light', 'fresh', 'rich', 'smooth', 'coffee', 'tea', 'milk', 'drink', 'drinks', 'dessert', 'snack', 'treat', 'choice', 'breakfast', 'food', 'goes', 'well', 'pairs', 'pair',
  ].join('|')})$`),
}
const TURKCE_HARF = /[ışğçöüİ]/

// ürün adları (ekleriyle birlikte) çıkarılmış sözcükler; harfler özgün hâlinde kalır
const adsizSozcukler = (metin, menu) => {
  const ham = String(metin)
  const harfler = ham.split('')
  const adlar = menu.reduce((t, u) => t.concat(u.adlar.map(sade)), []).filter((a) => a.length >= 2).sort((a, b) => b.length - a.length)
  let kalan = sade(ham)
  for (const ad of adlar) {
    kalan = kalan.replace(new RegExp(`(^|[^${HARF}])(${kacir(ad)}[${HARF}']*)`, 'g'), (t, on, _ad, yer) => {
      for (let i = yer + on.length; i < yer + t.length; i++) harfler[i] = ' '
      return on + ' '.repeat(t.length - on.length)
    })
  }
  return harfler.join('').split(new RegExp(`[^${HARF}A-Z]+`)).filter((x) => x)
}
const sozcuktenDil = (sozcukler) => {
  const puan = { tr: 0, en: 0 }
  for (const x of sozcukler) {
    const s = sade(x)
    if (TURKCE_HARF.test(x) || SOZLUK.tr.test(s)) puan.tr++
    else if (SOZLUK.en.test(s)) puan.en++
  }
  return puan.tr === puan.en ? null : puan.tr > puan.en ? 'tr' : 'en'
}

// cevap dili: sorunun dili; tek sözcüklü ya da belirsiz soruda menü dili
const soruDili = (soru, menu, menuDili) => {
  if (String(soru).trim().split(/\s+/).length < 2) return menuDili
  return sozcuktenDil(adsizSozcukler(soru, menu)) || menuDili
}

const cumleler = (metin) => (metin.match(/[\s\S]+?(?:[.!?…]+(?=\s|$)|$)/g) || []).map((c) => c.trim()).filter((c) => c)

// metin istenen dilde mi: bütünü o dilde olmalı, hiçbir cümlesi öteki dilde olmamalı
const dilUygun = (metin, menu, dil) => {
  if (!SOZLUK[dil]) return true
  const s = adsizSozcukler(metin, menu)
  const bulunan = sozcuktenDil(s)
  if (bulunan ? bulunan !== dil : s.length > 1) return false
  return cumleler(metin).every((c) => [null, dil].includes(sozcuktenDil(adsizSozcukler(c, menu))))
}

// null: gösterilmez. "guvenli\": metin geçmedi ya da yanlış dilde ama ürünler geçerli; ekran hazır cümleyle kartları gösterir.
const dogrula = (ham, menu, dil) => {
  if (!ham || typeof ham !== 'object' || Array.isArray(ham)) return null
  const { metin, yuz, urunler } = ham
  if (!YUZLER.includes(yuz) || !Array.isArray(urunler)) return null
  if (typeof metin === 'string' && sade(metin).includes('kapsam_disi')) return { tur: 'kapsam_disi', yuz: 'uzgun', urunler: [] }

  const kartlar = []
  const ekle = (u) => { if (u && !u.tukendi && !kartlar.includes(u) && kartlar.length < EN_COK_KART) kartlar.push(u) }
  urunler.forEach((no) => ekle(numaradan(no, menu)))
  if (urunler.length && !kartlar.length) return null // metin olmayan ürünü övüyor
  const sonuc = (ek) => ({ ...ek, yuz, urunler: kartlar.map((u) => u.id), cok_satan: kartlar.filter((u) => u.cok_satan).map((u) => u.id) })
  const guvenli = () => (kartlar.length ? sonuc({ tur: 'guvenli' }) : null)

  if (typeof metin !== 'string' || metin.length > METIN_SINIRI) return guvenli()
  // ürün adındaki rakam ve sözcükler (7 bitkili çay, Fıstıklı baklava) sayılmaz
  const adlar = menu.reduce((t, u) => t.concat(u.adlar.map(sade)), []).filter((a) => a.length >= 2).sort((a, b) => b.length - a.length)
  const adsiz = (s) => adlar.reduce((t, ad) => t.split(ad).join(' '), sade(s))
  const m = adsiz(metin)
  if (/[0-9]/.test(m) || PARA.test(m) || BAGLANTI.test(m) || SAGLIK.test(m)) return guvenli()

  // "çok satan" sözü: cümlede adı geçen her ürün (ad yoksa her kart) çok satan değilse o cümle düşer
  const dayanakli = (cumle) => {
    const gecen = adiGecenler(cumle, menu).reduce((t, x) => t.concat(x), [])
    const konu = gecen.length ? gecen : kartlar
    return konu.length > 0 && konu.every((u) => u.cok_satan)
  }
  const kalan = cumleler(metin).filter((c) => (!IDDIA.test(adsiz(c)) || dayanakli(c))).join(' ')
  if (!kalan) return guvenli()

  // adı geçen ama kartı olmayan ürün; aynı adı taşıyan birden çok ürün varsa belirsizdir, eklenmez
  for (const u of adiGecenler(kalan, menu)) if (u.length === 1) ekle(u[0])
  if (!dilUygun(kalan, menu, dil)) return guvenli()
  return sonuc({ tur: 'cevap', metin: kalan })
}

// kalemler: [{ urun, adet }] (iptaller verilmez); eşiği geçen en çok 5 ürün
const cokSatanlar = (kalemler, esik) => {
  const toplam = {}
  for (const k of kalemler) toplam[k.urun] = (toplam[k.urun] || 0) + k.adet
  return Object.keys(toplam).filter((u) => toplam[u] >= esik).sort((a, b) => toplam[b] - toplam[a]).slice(0, 5)
}

module.exports = { saglikMi, alerjiListesi, modelMenusu, paraMi, kelimeVar, soruDili, dilUygun, dogrula, cokSatanlar, METIN_SINIRI }
