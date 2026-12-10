import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  base: process.env.NUBO_ADMIN_BASE ?? '/html/admin-next/',
  plugins: [vue(), tailwindcss()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  build: {
    target: ['chrome111', 'edge111', 'safari16.4', 'firefox128'],
  },
  test: {
    environment: 'jsdom',
    globals: false,
  },
})
