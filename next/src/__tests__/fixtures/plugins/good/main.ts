import { Puzzle, Star } from 'lucide-vue-next'
import { defineAdminPlugin } from '@/plugin-api'
import GoodPage from './GoodPage.vue'

/** Fixture: a complete v2 plugin (route, menu, locales, coreLocales, disabledMenu, profile.fields, chat meta). */
export default defineAdminPlugin({
  id: 'good',
  routes: [
    {
      path: '/good',
      name: 'GoodHome',
      component: () => import('./GoodPage.vue'),
      meta: { titleKey: 'title', permission: ['/apps', 'r'], chat: { description: 'The good plugin page' } },
    },
    {
      path: '/good/item/:id',
      name: 'GoodItem',
      component: GoodPage,
      props: true,
      meta: {
        titleKey: 'Plain title',
        siteAdmin: true,
        group: 'workspace',
        chat: { description: 'One good item', params: [{ name: 'id', description: 'The item id' }] },
      },
    },
  ],
  menu: [
    { key: 'GoodMenu', titleKey: 'title', icon: Puzzle, to: '/good', permission: ['/apps', 'r'] },
    { key: 'GoodAdmin', titleKey: 'nested.admin', icon: Star, to: '/good/item/1', group: 'workspace', siteAdmin: true },
  ],
  locales: {
    en: { title: 'Good plugin', hello: 'Hello {name}', nested: { admin: 'Good admin' } },
    iw: { title: 'תוסף טוב', hello: 'שלום {name}', nested: { admin: 'ניהול' } },
  },
  coreLocales: { en: { Dashboard: 'Home base' } },
  disabledMenu: ['Telephony'],
  extensions: { 'profile.fields': [{ key: 'orguser', labelKey: 'Organization User Name', type: 'text' }] },
})
