import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'

const post = vi.fn()
vi.mock('@/api/client', () => ({ api: { post: (...a: unknown[]) => post(...a) } }))
const push = vi.fn()
vi.mock('vue-router', () => ({ useRouter: () => ({ push }) }))

import LoginPage from '@/pages/LoginPage.vue'
import i18n from '@/i18n'
import { resetLoginMemory } from '@/composables/useLogin'

async function mountPage(config: object) {
  post.mockImplementation(async (url: string) => {
    if (url === 'api/auth/config') return config
    if (url === 'api/auth/salt') return { status: 1, salt: 's' }
    if (url === 'api/auth') return { status: 3 }
    throw new Error(url)
  })
  const pinia = createPinia()
  setActivePinia(pinia)
  const w = mount(LoginPage, { attachTo: document.body, global: { plugins: [pinia, i18n] } })
  await flushPromises()
  return w
}

beforeEach(() => {
  post.mockReset()
  resetLoginMemory()
  document.body.innerHTML = ''
})

describe('LoginPage', () => {
  it('labels, button and link; no Microsoft block when off', async () => {
    const w = await mountPage({ status: 1, microsoftLogin: false })
    expect(w.find('label[for="login-email"]').text()).toBe('Enter your email address')
    expect(w.find('label[for="login-password"]').text()).toBe('Enter your password')
    expect(w.find('[data-test="login-submit"]').text()).toMatch(/^log in$/i)
    expect(w.find('[data-test="login-forgot"]').text()).toContain('Forgot Password')
    expect(w.find('[data-test="ms-login"]').exists()).toBe(false)
    expect(w.find('[data-test="login-info"]').text()).toContain('Log in to the Admin Control Panel')
    w.unmount()
  })

  it('shows the Microsoft block when on, and the error alert after a bad login', async () => {
    const w = await mountPage({ status: 1, microsoftLogin: true, clientId: 'c', authority: 'https://login.example.test/t' })
    expect(w.find('[data-test="ms-login-btn"]').text()).toContain('Sign in with Microsoft')
    await w.find('#login-email').setValue('sd-nonexistent@nubo0.com')
    await w.find('#login-password').setValue('not-a-real-password')
    await w.find('form').trigger('submit')
    await flushPromises()
    expect(w.find('[data-test="login-error"]').text()).toContain('Incorrect email address or password')
    expect((w.find('#login-password').element as HTMLInputElement).value).toBe('')
    w.unmount()
  })

  it('Forgot Password switches to the reset form', async () => {
    const w = await mountPage({ status: 1, microsoftLogin: true, clientId: 'c', authority: 'https://login.example.test/t' })
    await w.find('[data-test="login-forgot"]').trigger('click')
    expect(w.find('#login-password').exists()).toBe(false)
    expect(w.find('[data-test="login-reset-submit"]').text()).toBe('Reset Password')
    expect(w.find('[data-test="ms-login"]').exists()).toBe(false)
    w.unmount()
  })
})
