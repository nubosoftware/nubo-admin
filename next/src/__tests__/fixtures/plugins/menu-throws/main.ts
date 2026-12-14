import { Bug } from 'lucide-vue-next'
import { defineAdminPlugin } from '@/plugin-api'

/** Fixture: `menu(ctx)` throws; its route stays. */
export default defineAdminPlugin({
  id: 'menu-throws',
  routes: [{ path: '/menu-throws', name: 'MenuThrows', component: { render: () => null }, meta: { titleKey: 'x' } }],
  menu: (ctx) => {
    if (ctx.siteAdmin) throw new Error('menu boom')
    return [{ key: 'MenuThrows', titleKey: 'x', icon: Bug, to: '/menu-throws' }]
  },
})
