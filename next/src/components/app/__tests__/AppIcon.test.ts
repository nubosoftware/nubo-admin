import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import AppIcon from '@/components/app/AppIcon.vue'

describe('AppIcon', () => {
  it('renders the image at the given size', () => {
    const w = mount(AppIcon, { props: { src: '/appstore/x.png', size: 64, alt: 'X' }, attrs: { 'data-test': 'ic' } })
    const img = w.find('img')
    expect(img.attributes('src')).toBe('/appstore/x.png')
    expect(img.attributes('width')).toBe('64')
    expect(img.attributes('alt')).toBe('X')
    expect(w.attributes('data-test')).toBe('ic')
  })
  it('an image load error swaps to the placeholder tile', async () => {
    const w = mount(AppIcon, { props: { src: '/appstore/missing.png' }, attrs: { 'data-test': 'ic' } })
    await w.find('img').trigger('error')
    expect(w.find('img').exists()).toBe(false)
    const tile = w.find('[data-test="ic"]')
    expect(tile.attributes('data-fallback')).toBe('true')
    expect(tile.attributes('style')).toContain('width: 40px')
    expect(tile.find('svg').exists()).toBe(true)
  })
  it('empty src shows the placeholder; a new src tries the image again', async () => {
    const w = mount(AppIcon, { props: { src: '' } })
    expect(w.find('img').exists()).toBe(false)
    expect(w.attributes('data-fallback')).toBe('true')
    await w.setProps({ src: '/a.png' })
    expect(w.find('img').exists()).toBe(true)
  })
})
