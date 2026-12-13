import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import type { Component } from 'vue'
import i18n from '@/i18n'
import SessionMonitorPage from '@/pages/sessionMonitor/SessionMonitorPage.vue'
import SessionViewPage from '@/pages/sessionMonitor/SessionViewPage.vue'
import AiUsagePage from '@/pages/aiUsage/AiUsagePage.vue'
import AiRegistryTab from '@/pages/aiUsage/AiRegistryTab.vue'
import AiSettingsTab from '@/pages/aiUsage/AiSettingsTab.vue'
import { useSessionStore } from '@/stores/session'
import { useUiStore } from '@/stores/ui'

enableAutoUnmount(afterEach)
beforeEach(() => {
  setActivePinia(createPinia())
  useSessionStore().productName = 'Nubo'
})

const pages: [string, Component, string, string, string[]][] = [
  ['SessionMonitorPage', SessionMonitorPage, 'session-monitor', 'Session Monitor', ['Nubo', 'Session Monitor']],
  ['SessionViewPage', SessionViewPage, 'session-view', 'Session', ['Nubo', 'Session Monitor', 'Session']],
  ['AiUsagePage', AiUsagePage, 'ai-usage', 'AI Usage Monitor', ['Nubo', 'AI Usage Monitor']],
]

describe('M4 route stubs', () => {
  it.each(pages)('%s: header, breadcrumbs, plugin gate when the plugin is off', (_n, Page, dt, title, crumbs) => {
    const w = mount(Page, { global: { plugins: [i18n] } })
    expect(w.find('h1').text()).toBe(title)
    expect(useUiStore().breadcrumbs.map((b) => b.title)).toEqual(crumbs)
    expect(w.find(`[data-test="${dt}-gate-inactive"]`).text()).toContain('Session monitoring is not enabled on this server')
    expect(w.find(`[data-test="${dt}-coming"]`).exists()).toBe(false)
  })
  it.each(pages)('%s: placeholder when the plugin is on', (_n, Page, dt) => {
    useSessionStore().activePlugins = ['session-monitor']
    const w = mount(Page, { global: { plugins: [i18n] } })
    expect(w.find(`[data-test="${dt}-coming"]`).text()).toContain('Coming soon')
  })
  it('tab stubs mount', () => {
    expect(mount(AiRegistryTab).find('[data-test="ai-usage-registry"]').exists()).toBe(true)
    expect(mount(AiSettingsTab).find('[data-test="ai-usage-settings"]').exists()).toBe(true)
  })
})
