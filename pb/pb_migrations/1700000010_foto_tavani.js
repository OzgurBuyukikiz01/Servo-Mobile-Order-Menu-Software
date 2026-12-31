/// <reference path="../pb_data/types.d.ts" />
// SPEC 7: ürün fotoğrafı tavanı 5 MB'tan 8 MB'a (telefon fotoğrafı küçültülmeden yüklenebilsin). Logo 2 MB kalır.
const tavan = (app, mb) => {
  const urunler = app.findCollectionByNameOrId('urunler')
  urunler.fields.getByName('fotograf').maxSize = mb * 1024 * 1024
  app.save(urunler)
}
migrate((app) => tavan(app, 8), (app) => tavan(app, 5))
