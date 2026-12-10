import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { router } from './router'
import '@fontsource-variable/inter'
import './styles/globals.css'
import App from './App.vue'
import i18n from './i18n'

createApp(App).use(createPinia()).use(router).use(i18n).mount('#app')
