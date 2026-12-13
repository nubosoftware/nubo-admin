import { defineAdminPlugin } from '@/plugin-api'

const Page = { render: () => null }

/** Fixture: routes colliding with core routes and with the `good` fixture; one route is fine. */
export default defineAdminPlugin({
  id: 'route-collide',
  routes: [
    { path: '/profiles', name: 'MyProfiles', component: Page },
    { path: '/collide/apps', name: 'Apps', component: Page },
    { path: '/collide/home', name: 'GoodHome', component: Page },
    { path: 'relative', name: 'Relative', component: Page },
    { path: '/collide', name: 'CollideOk', component: Page, meta: { titleKey: 'Collide' } },
  ],
})
