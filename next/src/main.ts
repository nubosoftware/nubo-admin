import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { router } from './router'
import '@fontsource-variable/inter'
import './styles/globals.css'
import App from './App.vue'
import i18n, { setLocale } from './i18n'
import { useSessionStore } from './stores/session'
import { VueQueryPlugin } from '@tanstack/vue-query'
import { queryClient } from './lib/query'
import { useLoginWatch } from './composables/useLoginWatch'

const pinia = createPinia()
const app = createApp(App).use(pinia)

// The session store does not load itself: do it before anything reads it (router guard, shell).
const session = useSessionStore()
session.load()
setLocale(i18n.global.locale.value)
if (session.isAuthenticated && session.adminLoginToken) useLoginWatch().start(session.adminLoginToken)

app.use(router).use(i18n).use(VueQueryPlugin, { queryClient }).mount('#app')
