import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { nextTick, ref, type Ref } from 'vue'

// Entity results are driven by the test: they arrive after the last keystroke, like the debounced server search.
const h = vi.hoisted(() => ({ query: undefined as unknown as Ref<string> }))
const profiles = ref<{ email: string; firstName?: string; lastName?: string }[]>([])
const groups = ref<{ groupName: string; adDomain?: string }[]>([])
const apps = ref<{ appName?: string; packageName: string }[]>([])
const platforms = ref<{ platID: string | number; params?: { platname?: string } }[]>([])
const orgs = ref<{ maindomain: string; orgname?: string }[]>([])
vi.mock('@/composables/useEntitySearch', () => ({
  useEntitySearch: (q: Ref<string>) => {
    h.query = q
    return { profiles, groups, orgs, apps, platforms, loading: ref(false) }
  },
}))
const push = vi.fn()
vi.mock('vue-router', () => ({ useRouter: () => ({ push }) }))

import CommandPalette from '@/layouts/CommandPalette.vue'
import i18n from '@/i18n'

const q = (sel: string) => document.body.querySelector<HTMLElement>(sel)
const visible = (el: HTMLElement | null) => !!el && !el.closest('[hidden]')

beforeEach(() => {
  document.body.innerHTML = ''
  profiles.value = []
  groups.value = []
  orgs.value = []
  apps.value = []
  platforms.value = []
  push.mockReset()
  Element.prototype.scrollIntoView = vi.fn()
})

async function openPalette() {
  const w = mount(CommandPalette, {
    attachTo: document.body,
    props: { groups: [], open: true, 'onUpdate:open': (v: boolean) => w.setProps({ open: v }) },
    global: { plugins: [i18n] },
  })
  await flushPromises()
  return w
}

async function type(value: string) {
  const input = q('[data-test="cmdk-input"]') as HTMLInputElement
  input.value = value
  input.dispatchEvent(new Event('input'))
  await flushPromises()
}

describe('CommandPalette', () => {
  it('shows entity results that arrive after the last keystroke', async () => {
    const w = await openPalette()
    await type('sd-m1')
    expect(h.query.value).toBe('sd-m1')
    expect(q('[data-test="cmdk-profile"]')).toBeNull()
    profiles.value = [{ email: 'sd-m1-x@nubo0.com', firstName: 'Sd', lastName: 'M1' }]
    groups.value = [{ groupName: 'sd-m1-group' }]
    await flushPromises()
    await nextTick()
    expect(visible(q('[data-test="cmdk-profile"]'))).toBe(true)
    expect(visible(q('[data-test="cmdk-group"]'))).toBe(true)
    expect(document.body.textContent).not.toContain('No results found')
    w.unmount()
  })

  it('a same-size swap of results is re-filtered', async () => {
    const w = await openPalette()
    await type('sd-m1')
    profiles.value = [{ email: 'other@nubo0.com' }] // not a match for the typed text
    await flushPromises()
    profiles.value = [{ email: 'sd-m1-y@nubo0.com' }]
    await flushPromises()
    expect(visible(q('[data-test="cmdk-profile"]'))).toBe(true)
    w.unmount()
  })

  it('resets the entity query when the palette closes', async () => {
    const w = await openPalette()
    await type('sd-m1')
    expect(h.query.value).toBe('sd-m1')
    await w.setProps({ open: false })
    await flushPromises()
    expect(h.query.value).toBe('')
    w.unmount()
  })
  it('navigates to an app with an encoded package name', async () => {
    const w = await openPalette()
    await type('com')
    apps.value = [{ appName: 'Chrome', packageName: 'com.a/b' }]
    await flushPromises(); await nextTick()
    q('[data-test="cmdk-app"]')!.click(); await flushPromises()
    expect(push).toHaveBeenCalledWith('/App/com.a%2Fb')
    w.unmount()
  })
  it('navigates to a platform with an encoded id', async () => {
    const w = await openPalette()
    await type('x')
    platforms.value = [{ platID: 'x y', params: { platname: 'Alpha' } }]
    await flushPromises(); await nextTick()
    expect(q('[data-test="cmdk-platform-name"]')!.textContent).toBe('Alpha')
    q('[data-test="cmdk-platform"]')!.click(); await flushPromises()
    expect(push).toHaveBeenCalledWith('/Platform/x%20y')
    w.unmount()
  })
})
