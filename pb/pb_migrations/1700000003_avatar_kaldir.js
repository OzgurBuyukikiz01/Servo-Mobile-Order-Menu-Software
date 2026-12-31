/// <reference path="../pb_data/types.d.ts" />
// Dosya adresleri girişsiz açılır; kişisel görsel yüklenebilecek hazır users.avatar alanı kaldırılır (SPEC 7).
migrate((app) => {
  const users = app.findCollectionByNameOrId('users')
  users.fields.removeByName('avatar')
  app.save(users)
}, (app) => {
  const users = app.findCollectionByNameOrId('users')
  users.fields.add(new FileField({ name: 'avatar', maxSelect: 1, mimeTypes: ['image/jpeg', 'image/png', 'image/webp'] }))
  app.save(users)
})
