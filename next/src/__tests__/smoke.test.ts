import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import App from '@/App.vue'
import { cn } from '@/lib/utils'

describe('smoke', () => {
  it('mounts App with router/pinia stubs without throwing', () => {
    const wrapper = mount(App, {
      global: {
        plugins: [createPinia()],
        stubs: { RouterView: true },
      },
    })
    expect(wrapper.exists()).toBe(true)
  })

  it('cn() merges tailwind classes', () => {
    expect(cn('p-2', 'p-4', undefined)).toBe('p-4')
  })
})
