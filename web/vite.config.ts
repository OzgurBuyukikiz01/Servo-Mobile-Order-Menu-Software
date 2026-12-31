import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  cacheDir: process.env.SERVO_API ? '../node_modules/.vite-deneme' : undefined,
  // Geliştirmede API aynı adresten sunulur; ön yüzde adres ya da gizli değer tutulmaz.
  // SERVO_API: aşama sonu denemesi kendi PocketBase'ine yönlendirir
  server: { proxy: { '/api': process.env.SERVO_API ?? 'http://127.0.0.1:8090' } },
})
