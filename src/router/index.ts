import { createRouter, createWebHashHistory, type RouterHistory } from 'vue-router'
import { routes } from './routes'
import { useSessionStore } from '@/stores/session'
import { useUiStore } from '@/stores/ui'

/** Pages open without a session: the Login page and the public result page management redirects to. */
export const NO_LOGIN_ROUTES = ['Login', 'Message']

export function createAppRouter(history: RouterHistory = createWebHashHistory()) {
  const router = createRouter({ history, routes })
  router.beforeEach((to) => {
    const session = useSessionStore()
    if (!session.isAuthenticated && !NO_LOGIN_ROUTES.includes(String(to.name))) {
      return { name: 'Login' }
    }
  })
  // Pages set breadcrumbs after load; clear them so the next page starts from route meta.
  // Only when the route record changes: same-route navigation (query/hash/param) reuses the page,
  // whose setup does not run again, so its crumbs must stay.
  router.afterEach((to, from) => {
    if (to.name !== from.name) useUiStore().setBreadcrumbs([])
  })
  return router
}

export const router = createAppRouter()
export default router
