import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import i18n from '@/i18n'
import { createAppRouter } from '@/router'
import App from '@/App.vue'
import { cn } from '@/lib/utils'

describe('smoke', () => {
  it('mounts App (Login route, bare) without throwing', async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    const router = createAppRouter(createMemoryHistory())
    await router.push('/Login')
    await router.isReady()
    const wrapper = mount(App, {
      global: {
        plugins: [pinia, router, i18n],
        stubs: { RouterView: true },
      },
    })
    expect(wrapper.exists()).toBe(true)
  })

  it('cn() merges tailwind classes', () => {
    expect(cn('p-2', 'p-4', undefined)).toBe('p-4')
  })
})
