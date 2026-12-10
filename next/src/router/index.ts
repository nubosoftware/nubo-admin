import { createRouter, createWebHashHistory, type RouterHistory } from 'vue-router'
import { routes } from './routes'
import { useSessionStore } from '@/stores/session'

const NO_LOGIN_ROUTES = ['Login', 'About', 'Message']

export function createAppRouter(history: RouterHistory = createWebHashHistory()) {
  const router = createRouter({ history, routes })
  router.beforeEach((to) => {
    const session = useSessionStore()
    if (!session.isAuthenticated && !NO_LOGIN_ROUTES.includes(String(to.name))) {
      return { name: 'Login' }
    }
  })
  return router
}

export const router = createAppRouter()
export default router
