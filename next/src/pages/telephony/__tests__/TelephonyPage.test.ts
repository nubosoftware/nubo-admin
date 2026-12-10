import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'

const listDevices = vi.fn()
const telephonyAction = vi.fn()
const getAvailableNumbers = vi.fn()
const subscribeToNumber = vi.fn()
vi.mock('@/api/telephony', () => ({
  listDevices: (...a: unknown[]) => listDevices(...a),
  telephonyAction: (...a: unknown[]) => telephonyAction(...a),
  getAvailableNumbers: (...a: unknown[]) => getAvailableNumbers(...a),
  subscribeToNumber: (...a: unknown[]) => subscribeToNumber(...a),
}))
const push = vi.fn()
vi.mock('vue-router', () => ({ useRouter: () => ({ push }) }))
const toastError = vi.fn()
const toastSuccess = vi.fn()
vi.mock('vue-sonner', () => ({
  toast: Object.assign(vi.fn(), {
    error: (...a: unknown[]) => toastError(...a),
    success: (...a: unknown[]) => toastSuccess(...a),
  }),
}))
const confirm = vi.fn()
vi.mock('@/composables/useConfirm', () => ({ useConfirm: () => confirm }))

import TelephonyPage from '@/pages/telephony/TelephonyPage.vue'
import i18n from '@/i18n'
import { useSessionStore } from '@/stores/session'

const dev = (i: number, extra: Record<string, unknown> = {}) => ({
  email: `u${i}+x@nubo0.com`, imei: `IM EI${i}`, devicename: `Pixel${i}`, last_login: '2026-01-02T10:00:00Z',
  local_extension: null, assigned_phone_number: null, user: { firstname: `F${i}`, lastname: `L${i}` }, ...extra,
})

async function mountPage(opts: { edition?: string; perms?: Record<string, string> } = {}) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const s = useSessionStore()
  s.isAuthenticated = true
  s.edition = opts.edition ?? 'enterprise'
  s.permissions = opts.perms ?? { '/profiles': 'rw', '@/': 'rw' }
  const w = mount(TelephonyPage, { attachTo: document.body, global: { plugins: [pinia, i18n] } })
  await flushPromises()
  return w
}
const sel = async (w: Awaited<ReturnType<typeof mountPage>>, ...idx: number[]) => {
  const boxes = w.findAll('[data-test="telephony-select"]')
  for (const i of idx) await boxes[i]!.trigger('click')
}

beforeEach(() => {
  localStorage.clear()
  document.body.innerHTML = ''
  for (const m of [listDevices, telephonyAction, getAvailableNumbers, subscribeToNumber, push, toastError, toastSuccess, confirm]) m.mockReset()
  listDevices.mockResolvedValue({ status: 1, devices: [dev(0), dev(1), dev(2, { assigned_phone_number: '+1555' })], count: 3 })
  confirm.mockResolvedValue(true)
})

describe('Telephony page', () => {
  it('non-enterprise edition shows the EmptyState and never calls the API', async () => {
    const w = await mountPage({ edition: 'community' })
    expect(w.text()).toContain('Available in the Enterprise edition')
    expect(listDevices).not.toHaveBeenCalled()
    expect(w.find('[data-test="telephony-row"]').exists()).toBe(false)
  })

  it('loads with array sort params, default last_login desc, and shows rows', async () => {
    const w = await mountPage()
    expect(listDevices).toHaveBeenCalledWith({ offset: 0, limit: 10, sortBy: ['last_login'], sortDesc: [true], search: '' })
    expect(w.findAll('[data-test="telephony-row"]')).toHaveLength(3)
    expect(w.text()).toContain('Pixel0')
  })

  it('keeps dotted sort keys when sorting by last name', async () => {
    const w = await mountPage()
    await w.find('[data-test="telephony-sort-user.lastname"]').trigger('click')
    await flushPromises()
    expect(listDevices).toHaveBeenLastCalledWith(expect.objectContaining({ sortBy: ['user.lastname'], sortDesc: [false] }))
  })

  it('row click navigates to the encoded profile path', async () => {
    const w = await mountPage()
    await w.findAll('[data-test="telephony-row"]')[0]!.trigger('click')
    expect(push).toHaveBeenCalledWith('/Profile/u0%2Bx%40nubo0.com')
  })

  it('search of one character is ignored, two characters search', async () => {
    vi.useFakeTimers()
    const w = await mountPage()
    const input = w.find('[data-test="telephony-search"]')
    await input.setValue('a')
    await vi.advanceTimersByTimeAsync(1000)
    expect(listDevices).toHaveBeenCalledTimes(1)
    await input.setValue('ab')
    await vi.advanceTimersByTimeAsync(1000)
    expect(listDevices).toHaveBeenLastCalledWith(expect.objectContaining({ search: 'ab', offset: 0 }))
    vi.useRealTimers()
  })

  it('buttons follow selection and permissions', async () => {
    const w = await mountPage()
    expect(w.find('[data-test="telephony-add-ext"]').exists()).toBe(false)
    await sel(w, 0)
    expect(w.find('[data-test="telephony-add-ext"]').exists()).toBe(true)
    expect(w.find('[data-test="telephony-add-number"]').exists()).toBe(true)
    expect(w.find('[data-test="telephony-remove-number"]').exists()).toBe(false)
    await sel(w, 1)
    expect(w.find('[data-test="telephony-add-number"]').exists()).toBe(false)
    expect(w.find('[data-test="telephony-remove-number"]').exists()).toBe(false)
    await sel(w, 0, 1, 2)
    expect(w.find('[data-test="telephony-remove-number"]').exists()).toBe(true)
    const ro = await mountPage({ perms: { '/profiles': 'r' } })
    await sel(ro, 0)
    expect(ro.find('[data-test="telephony-add-ext"]').exists()).toBe(false)
  })

  it('adds extensions sequentially, summarises per device, clears selection and refreshes once', async () => {
    let release!: (v: unknown) => void
    telephonyAction.mockImplementationOnce(() => new Promise((r) => { release = r }))
    telephonyAction.mockResolvedValueOnce({ status: 0 })
    const w = await mountPage()
    await sel(w, 0, 1)
    await w.find('[data-test="telephony-add-ext"]').trigger('click')
    await flushPromises()
    expect(telephonyAction).toHaveBeenCalledTimes(1)
    expect(telephonyAction).toHaveBeenCalledWith('u0+x@nubo0.com', 'IM EI0', 'assignLocalExtension')
    release({ status: 1 })
    await flushPromises()
    expect(telephonyAction).toHaveBeenCalledTimes(2)
    expect(toastError).toHaveBeenCalledTimes(1)
    expect(toastError.mock.calls[0]![0]).toContain('1')
    expect(toastError.mock.calls[0]![0]).toContain('2')
    expect(listDevices).toHaveBeenCalledTimes(2)
    expect(w.find('[data-test="telephony-add-ext"]').exists()).toBe(false)
  })

  it('all-success shows one Saved toast', async () => {
    telephonyAction.mockResolvedValue({ status: '1' })
    const w = await mountPage()
    await sel(w, 0, 1)
    await w.find('[data-test="telephony-add-ext"]').trigger('click')
    await flushPromises()
    expect(toastSuccess).toHaveBeenCalledTimes(1)
    expect(toastError).not.toHaveBeenCalled()
  })

  it('a thrown request counts as a failure and the rest still run', async () => {
    telephonyAction.mockRejectedValueOnce(new Error('403'))
    telephonyAction.mockResolvedValueOnce({ status: 1 })
    const w = await mountPage()
    await sel(w, 0, 1)
    await w.find('[data-test="telephony-add-ext"]').trigger('click')
    await flushPromises()
    expect(telephonyAction).toHaveBeenCalledTimes(2)
    expect(toastError).toHaveBeenCalledTimes(1)
  })

  it('remove local extensions asks first; cancel does nothing', async () => {
    confirm.mockResolvedValueOnce(false)
    const w = await mountPage()
    await sel(w, 1)
    await w.find('[data-test="telephony-remove-ext"]').trigger('click')
    await flushPromises()
    expect(confirm).toHaveBeenCalled()
    expect(telephonyAction).not.toHaveBeenCalled()
    confirm.mockResolvedValueOnce(true)
    telephonyAction.mockResolvedValue({ status: 1 })
    await w.find('[data-test="telephony-remove-ext"]').trigger('click')
    await flushPromises()
    expect(telephonyAction).toHaveBeenCalledWith('u1+x@nubo0.com', 'IM EI1', 'removeLocalExtension')
  })

  it('remove external number confirms, then removes and refreshes', async () => {
    telephonyAction.mockResolvedValue({ status: 1 })
    const w = await mountPage()
    await sel(w, 2)
    await w.find('[data-test="telephony-remove-number"]').trigger('click')
    await flushPromises()
    expect(telephonyAction).toHaveBeenCalledWith('u2+x@nubo0.com', 'IM EI2', 'removeNumber')
    expect(toastSuccess).toHaveBeenCalledWith('Number Removed', expect.anything())
    expect(listDevices).toHaveBeenCalledTimes(2)
  })

  it('add external number: lists numbers, picking one subscribes, clears selection, refreshes', async () => {
    getAvailableNumbers.mockResolvedValue({ status: 1, availablePhoneNumbers: [{ phoneNumber: '+15551' }, { phoneNumber: '+15552' }] })
    subscribeToNumber.mockResolvedValue({ status: 1 })
    const w = await mountPage()
    await sel(w, 0)
    await w.find('[data-test="telephony-add-number"]').trigger('click')
    await flushPromises()
    expect(getAvailableNumbers).toHaveBeenCalledWith('u0+x@nubo0.com', 'IM EI0')
    const n = document.body.querySelector('[data-test="telephony-number-+15552"]') as HTMLElement
    expect(n).toBeTruthy()
    n.click()
    await flushPromises()
    expect(subscribeToNumber).toHaveBeenCalledWith('u0+x@nubo0.com', 'IM EI0', '+15552')
    expect(toastSuccess).toHaveBeenCalledWith('Number Added', expect.anything())
    expect(document.body.querySelector('[data-test="telephony-numbers-dialog"]')).toBeNull()
    expect(listDevices).toHaveBeenCalledTimes(2)
    expect(w.find('[data-test="telephony-add-number"]').exists()).toBe(false)
  })

  it('failed number fetch clears the spinner: dialog closes with an Error toast', async () => {
    getAvailableNumbers.mockResolvedValue({ status: 0 })
    const w = await mountPage()
    await sel(w, 0)
    await w.find('[data-test="telephony-add-number"]').trigger('click')
    await flushPromises()
    expect(toastError).toHaveBeenCalledWith('Error', expect.anything())
    expect(document.body.querySelector('[data-test="telephony-numbers-loading"]')).toBeNull()
    expect(document.body.querySelector('[data-test="telephony-numbers-dialog"]')).toBeNull()
  })

  it('thrown number fetch also closes the dialog', async () => {
    getAvailableNumbers.mockRejectedValue(new Error('403'))
    const w = await mountPage()
    await sel(w, 0)
    await w.find('[data-test="telephony-add-number"]').trigger('click')
    await flushPromises()
    expect(toastError).toHaveBeenCalled()
    expect(document.body.querySelector('[data-test="telephony-numbers-dialog"]')).toBeNull()
  })

  it('selection is cleared whenever the list is re-fetched (page change)', async () => {
    listDevices.mockResolvedValue({ status: 1, devices: [dev(0), dev(1), dev(2)], count: 30 })
    const w = await mountPage()
    await sel(w, 0)
    expect(w.find('[data-test="telephony-add-ext"]').exists()).toBe(true)
    await w.find('[data-test="telephony-next"]').trigger('click')
    await flushPromises()
    expect(w.find('[data-test="telephony-add-ext"]').exists()).toBe(false)
  })
})
