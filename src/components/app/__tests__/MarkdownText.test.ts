import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import MarkdownText from '@/components/app/MarkdownText.vue'
import * as pluginApi from '@/plugin-api'

const html = (text: string) => mount(MarkdownText, { props: { text } })

describe('MarkdownText', () => {
  it('renders bold as <strong>', () => {
    expect(html('**0.2.0**').find('strong').text()).toBe('0.2.0')
  })
  it('drops script elements', () => {
    const w = html('<script>alert(1)</script>')
    expect(w.find('script').exists()).toBe(false)
    expect(w.html()).not.toContain('<script')
  })
  it('javascript: links have no href', () => {
    const w = html('[x](javascript:alert(1))')
    expect(w.find('a[href]').exists()).toBe(false)
  })
  it('links open in a new tab with noopener', () => {
    const a = html('[x](https://example.com)').find('a')
    expect(a.attributes('href')).toBe('https://example.com')
    expect(a.attributes('target')).toBe('_blank')
    expect(a.attributes('rel')).toContain('noopener')
  })
  it('images are not rendered', () => {
    expect(html('![i](https://e/x.png)').find('img').exists()).toBe(false)
  })
  it('is exported from the plugin api', () => {
    expect((pluginApi as Record<string, unknown>).MarkdownText).toBeDefined()
  })
})

describe('MarkdownText root', () => {
  it('is a single element root (attrs fall through)', () => {
    const w = mount(MarkdownText, { props: { text: 'a' }, attrs: { 'data-test': 'md' } })
    expect(w.attributes('data-test')).toBe('md')
    expect(w.classes()).toContain('ab-md')
  })
})
