import { defineStore } from 'pinia'
import { ref } from 'vue'

export interface Breadcrumb {
  title: string
  to?: string
}

export const useUiStore = defineStore('ui', () => {
  const networkError = ref(false)
  const sessionExpired = ref(false)
  const breadcrumbs = ref<Breadcrumb[]>([])
  function setBreadcrumbs(items: Breadcrumb[]) {
    breadcrumbs.value = items
  }
  return { networkError, sessionExpired, breadcrumbs, setBreadcrumbs }
})
