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
    rolldownOptions: {
      output: {
        // stable name for the lazily loaded MSAL chunk (Microsoft sign-in), so tests can tell when it is downloaded
        chunkFileNames: (chunk) =>
          chunk.moduleIds.some((id) => id.includes('/@azure/msal-browser/'))
            ? 'assets/msal-[hash].js'
            : 'assets/[name]-[hash].js',
      },
    },
  },
  test: {
    environment: 'jsdom',
    globals: false,
  },
})
