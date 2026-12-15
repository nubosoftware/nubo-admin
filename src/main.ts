import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { router } from './router'
import { routes } from './router/routes'
import '@fontsource-variable/inter'
import './styles/globals.css'
import App from './App.vue'
import i18n, { applyPluginMessages, browserLocale, setLocale } from './i18n'
import { useSessionStore } from './stores/session'
import { usePluginsStore } from './stores/plugins'
import { VueQueryPlugin } from '@tanstack/vue-query'
import { queryClient } from './lib/query'
import { useLoginWatch } from './composables/useLoginWatch'
import { loadPlugins, pluginModules } from './plugin-api/loader'

async function boot() {
  const pinia = createPinia()
  const app = createApp(App).use(pinia)

  // The session store does not load itself: do it before anything reads it (router guard, shell).
  const session = useSessionStore()
  session.load()

  // Admin plugins (API v2): their routes, messages and extensions are in place before the router's first navigation
  // (`app.use(router)`) and the first render. A failing plugin is recorded in the plugins store and skipped. Imports
  // run in parallel with a per-plugin timeout (IMPORT_TIMEOUT_MS), so a hanging plugin cannot keep the console blank.
  try {
    const result = await loadPlugins(pluginModules, {
      coreRoutes: routes,
      addRoute: (r) => router.addRoute(r),
      removeRoute: (name) => router.removeRoute(name),
    })
    applyPluginMessages(i18n, result.messages)
    usePluginsStore().install(result)
  } catch (e) {
    console.error('admin plugin loader failed', e)
  }

  // The browser's language when we have messages for it (site customLocales and plugin locales included), else English;
  // `dir` follows (rtl for iw).
  setLocale(browserLocale(i18n.global.availableLocales))
  if (session.isAuthenticated && session.adminLoginToken) useLoginWatch().start(session.adminLoginToken)

  app.use(router).use(i18n).use(VueQueryPlugin, { queryClient }).mount('#app')
}

void boot()
