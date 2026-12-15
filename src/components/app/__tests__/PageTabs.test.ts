import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { ref } from 'vue'
import PageTabs from '@/components/app/PageTabs.vue'

const tabs = [
  { value: 'details', label: 'Details' },
  { value: 'apps', label: 'Apps', count: 12 },
  { value: 'groups', label: 'Groups', count: 0 },
]
function mnt(initial = 'details') {
  const v = ref(initial)
  const w = mount(PageTabs, {
    attachTo: document.body,
    props: { tabs, dataTest: 'p', modelValue: v.value, 'onUpdate:modelValue': (x: string) => { v.value = x; void w.setProps({ modelValue: x }) } },
  })
  return { w, v }
}

describe('PageTabs', () => {
  it('renders a tablist with tabs, selection and counts', () => {
    const { w } = mnt()
    expect(w.find('[role="tablist"]').exists()).toBe(true)
    const t = w.findAll('[role="tab"]')
    expect(t.map((x) => x.attributes('data-test'))).toEqual(['p-details', 'p-apps', 'p-groups'])
    expect(t[0]!.attributes('aria-selected')).toBe('true')
    expect(t[0]!.attributes('tabindex')).toBe('0')
    expect(t[1]!.attributes('tabindex')).toBe('-1')
    expect(w.find('[data-test="p-apps-count"]').text()).toBe('12')
    expect(w.find('[data-test="p-groups-count"]').text()).toBe('0')
    expect(w.find('[data-test="p-details-count"]').exists()).toBe(false)
    w.unmount()
  })

  it('click selects (v-model)', async () => {
    const { w, v } = mnt()
    await w.find('[data-test="p-apps"]').trigger('click')
    expect(v.value).toBe('apps')
    expect(w.find('[data-test="p-apps"]').attributes('aria-selected')).toBe('true')
    w.unmount()
  })

  it('arrow keys move and wrap; Home/End jump', async () => {
    const { w, v } = mnt()
    await w.find('[data-test="p-details"]').trigger('keydown', { key: 'ArrowRight' })
    expect(v.value).toBe('apps')
    await w.find('[data-test="p-apps"]').trigger('keydown', { key: 'ArrowLeft' })
    expect(v.value).toBe('details')
    await w.find('[data-test="p-details"]').trigger('keydown', { key: 'ArrowLeft' })
    expect(v.value).toBe('groups')
    await w.find('[data-test="p-groups"]').trigger('keydown', { key: 'Home' })
    expect(v.value).toBe('details')
    await w.find('[data-test="p-details"]').trigger('keydown', { key: 'End' })
    expect(v.value).toBe('groups')
    w.unmount()
  })
})
