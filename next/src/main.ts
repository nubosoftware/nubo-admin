import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { createRouter, createWebHistory } from 'vue-router'
import '@fontsource-variable/inter'
import './styles/globals.css'
import App from './App.vue'
import i18n from './i18n'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [],
})

createApp(App).use(createPinia()).use(router).use(i18n).mount('#app')
