import { fileURLToPath, URL } from 'node:url'
import { configDefaults, defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'
import tailwindcss from '@tailwindcss/vite'

// A plugin's own tests (src/plugins/<id>/) never run with the console's tests: `vitest run` excludes src/plugins/.
// NUBO_PLUGIN_TESTS=<id> runs only that plugin's tests instead (a plugin repo's check-admin script).
const pluginTests = process.env.NUBO_PLUGIN_TESTS
if (pluginTests !== undefined && !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(pluginTests)) {
  throw new Error(`NUBO_PLUGIN_TESTS: invalid plugin id "${pluginTests}"`)
}

export default defineConfig({
  base: process.env.NUBO_ADMIN_BASE ?? '/html/admin/',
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
    include: pluginTests ? [`src/plugins/${pluginTests}/**/*.{test,spec}.?(c|m)[jt]s?(x)`] : configDefaults.include,
    exclude: pluginTests ? [...configDefaults.exclude, 'next/**'] : [...configDefaults.exclude, 'next/**', 'src/plugins/**'],
  },
})
