import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'

const listRecordings = vi.fn()
const prepareRecording = vi.fn()
const downloadRecording = vi.fn()
const listRecordingProfiles = vi.fn()
const addRecordingProfiles = vi.fn()
const removeRecordingProfiles = vi.fn()
const getRecordingVideoUrl = vi.fn()
vi.mock('@/api/recordings', () => ({
  listRecordings: (...a: unknown[]) => listRecordings(...a),
  prepareRecording: (...a: unknown[]) => prepareRecording(...a),
  downloadRecording: (...a: unknown[]) => downloadRecording(...a),
  listRecordingProfiles: (...a: unknown[]) => listRecordingProfiles(...a),
  addRecordingProfiles: (...a: unknown[]) => addRecordingProfiles(...a),
  removeRecordingProfiles: (...a: unknown[]) => removeRecordingProfiles(...a),
  getRecordingVideoUrl: (...a: unknown[]) => getRecordingVideoUrl(...a),
}))
const getLongOperation = vi.fn()
vi.mock('@/api/longOperations', () => ({ getLongOperation: (...a: unknown[]) => getLongOperation(...a) }))
const getOrg = vi.fn()
const saveOrg = vi.fn()
vi.mock('@/api/orgs', () => ({ getOrg: (...a: unknown[]) => getOrg(...a), saveOrg: (...a: unknown[]) => saveOrg(...a) }))
const listProfiles = vi.fn()
vi.mock('@/api/profiles', () => ({ listProfiles: (...a: unknown[]) => listProfiles(...a) }))
const toastError = vi.fn()
const toastSuccess = vi.fn()
vi.mock('vue-sonner', () => ({
  toast: Object.assign(vi.fn(), { error: (...a: unknown[]) => toastError(...a), success: (...a: unknown[]) => toastSuccess(...a) }),
}))
interface Inst { option: Record<string, any>; destroy: ReturnType<typeof vi.fn>; video: HTMLVideoElement } // eslint-disable-line @typescript-eslint/no-explicit-any
const players: Inst[] = []
vi.mock('artplayer', () => ({
  default: class {
    option: Inst['option']
    destroy = vi.fn()
    currentTime = 0
    video: HTMLVideoElement
    template: { $video: HTMLVideoElement }
    constructor(o: Inst['option']) {
      this.option = o
      // A real <video> in the container, as artplayer renders it: media events reach the page through capture.
      this.video = document.createElement('video')
      this.video.setAttribute('src', o.url)
      ;(o.container as HTMLElement).appendChild(this.video)
      this.template = { $video: this.video }
      players.push(this as unknown as Inst)
    }
    on() {}
  },
}))
// code 4 (MEDIA_ERR_SRC_NOT_SUPPORTED) is what a refused (403) link gives; 3 = decode error
const mediaError = async (p: Inst, at: number, code = 4) => {
  Object.defineProperty(p.video, 'currentTime', { value: at, writable: true, configurable: true })
  Object.defineProperty(p.video, 'error', { value: { code }, writable: true, configurable: true })
  p.video.dispatchEvent(new Event('error')) // media events do not bubble
  await flushPromises()
}

import RecordingsPage from '@/pages/recordings/RecordingsPage.vue'
import i18n from '@/i18n'
import { useSessionStore } from '@/stores/session'
import { computeRange } from '@/lib/dateRanges'

const REC = {
  session_id: 'S1', start_time: '2026-01-02T10:00:00.000Z', end_time: '2026-01-02T10:05:00.000Z', active_seconds: 300,
  session_history: { email: 'a@nubo0.com', device_id: 'D1', devicename: 'Pixel', user: { firstname: 'Ann', lastname: 'Lee' } },
}

async function mountPage() {
  const pinia = createPinia()
  setActivePinia(pinia)
  const s = useSessionStore()
  s.isAuthenticated = true
  s.mainDomain = 'nubo0.com'
  s.adminLoginToken = 'TOK'
  const w = mount(RecordingsPage, { attachTo: document.body, global: { plugins: [pinia, i18n] } })
  await flushPromises()
  return w
}
const $ = (sel: string) => document.body.querySelector(sel) as HTMLElement | null
const click = async (sel: string) => { $(sel)!.click(); await flushPromises() }

beforeEach(() => {
  localStorage.clear()
  document.body.innerHTML = ''
  players.length = 0
  for (const m of [listRecordings, prepareRecording, downloadRecording, listRecordingProfiles, addRecordingProfiles, removeRecordingProfiles,
    getLongOperation, getOrg, saveOrg, listProfiles, toastError, toastSuccess, getRecordingVideoUrl]) m.mockReset()
  let n = 0
  getRecordingVideoUrl.mockImplementation(async () => ({ url: `/api/recordingVideo/SIG${++n}`, expiresAt: Date.now() + 3600_000 }))
  listRecordings.mockResolvedValue({ status: 1, results: [REC], count: 1 })
  prepareRecording.mockResolvedValue({ status: 1 })
  listRecordingProfiles.mockResolvedValue({ status: 1, results: [{ email: 'p@nubo0.com', firstname: 'Pat', lastname: 'Kim' }] })
  getOrg.mockResolvedValue({ status: 1, orgs: [{ maindomain: 'nubo0.com', orgname: 'N', recordingall: 0, recordingretentiondays: 30 }] })
  saveOrg.mockResolvedValue({ status: 1 })
  addRecordingProfiles.mockResolvedValue({ status: 1 })
  removeRecordingProfiles.mockResolvedValue({ status: 1 })
  listProfiles.mockResolvedValue({ status: 1, profiles: [{ email: 'n@nubo0.com', firstName: 'N', lastName: 'M' }], totalItems: 1 })
})
afterEach(() => vi.useRealTimers())

describe('Recordings tab', () => {
  it('opens on Recordings; loads Last month (rolling), 10 per page, no sort, and renders rows', async () => {
    await mountPage()
    const r = computeRange('lastMonth')
    expect(listRecordings).toHaveBeenCalledTimes(1)
    expect(listRecordings).toHaveBeenCalledWith({ from: r.from, to: r.to, offset: 0, limit: 10, sortBy: [], sortDesc: [], search: '' })
    const row = $('[data-test="recordings-row"]')!
    expect(row.textContent).toContain('a@nubo0.com')
    expect(row.textContent).toContain('300')
    expect(row.textContent).toContain('Pixel')
    expect(row.textContent).toContain('Ann')
  })

  it('sorts with the dotted key, and unsortable name columns have no sort control', async () => {
    await mountPage()
    expect($('[data-test="recordings-sort-session_history.user.firstname"]')).toBeNull()
    await click('[data-test="recordings-sort-session_history.email"]')
    expect(listRecordings).toHaveBeenLastCalledWith(expect.objectContaining({ sortBy: ['session_history.email'], sortDesc: [false] }))
  })

  it('changing the period reloads with the new bounds', async () => {
    await mountPage()
    // Drive the model directly: the select is a portal widget; the preset logic itself is tested in the kit.
    localStorage.setItem('page_data_Recordings', JSON.stringify({ selectedDateRange: 'custom', fromDate: '2026-02-01', toDate: '2026-02-03', tab: 1 }))
    document.body.innerHTML = ''
    listRecordings.mockClear()
    await mountPage()
    expect(listRecordings).toHaveBeenCalledWith(expect.objectContaining({ from: '2026-02-01', to: '2026-02-03' }))
  })

  it('restores the saved tab (0 = Settings)', async () => {
    localStorage.setItem('page_data_Recordings', JSON.stringify({ tab: 0 }))
    await mountPage()
    expect($('[data-test="rec-settings"]')).not.toBeNull()
    expect(listRecordings).not.toHaveBeenCalled()
  })

  it('searches only for 0 or 2+ characters (debounced)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    await mountPage()
    const input = $('[data-test="recordings-search"]') as HTMLInputElement
    input.value = 'a'
    input.dispatchEvent(new Event('input'))
    await vi.advanceTimersByTimeAsync(500)
    expect(listRecordings).toHaveBeenCalledTimes(1)
    input.value = 'ab'
    input.dispatchEvent(new Event('input'))
    await vi.advanceTimersByTimeAsync(500)
    await flushPromises()
    expect(listRecordings).toHaveBeenLastCalledWith(expect.objectContaining({ search: 'ab', offset: 0 }))
  })
})

describe('Playback', () => {
  it('ready recording: prepare with the raw ISO start, then the player gets the signed video URL (no admin token)', async () => {
    await mountPage()
    await click('[data-test="recordings-play"]')
    expect(prepareRecording).toHaveBeenCalledWith('S1', REC.start_time)
    expect(getRecordingVideoUrl).toHaveBeenCalledWith('S1', REC.start_time)
    expect(prepareRecording.mock.invocationCallOrder[0]).toBeLessThan(getRecordingVideoUrl.mock.invocationCallOrder[0]!)
    expect(players).toHaveLength(1)
    expect(players[0].option.url).toBe('/api/recordingVideo/SIG1')
    expect(players[0].option.url).not.toContain('adminLoginToken')
    expect(players[0].option.url).not.toContain('TOK')
  })

  it('a refused video URL (null or network) is an error: no player', async () => {
    getRecordingVideoUrl.mockResolvedValueOnce(null)
    await mountPage()
    await click('[data-test="recordings-play"]')
    expect(toastError).toHaveBeenCalledTimes(1)
    expect(players).toHaveLength(0)
    expect($('[data-test="recordings-preparing"]')).toBeNull()
    getRecordingVideoUrl.mockRejectedValueOnce(new Error('net'))
    await click('[data-test="recordings-play"]')
    expect(toastError).toHaveBeenCalledTimes(2)
    expect(players).toHaveLength(0)
  })

  it('converting: the video URL is requested only after the long operation reports ready', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    prepareRecording.mockResolvedValue({ status: 2, notifToken: 'NT' })
    getLongOperation.mockResolvedValueOnce({ status: 50 }).mockResolvedValue({ status: 1 })
    await mountPage()
    await click('[data-test="recordings-play"]')
    await vi.advanceTimersByTimeAsync(1100)
    expect(getRecordingVideoUrl).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1100)
    await flushPromises()
    expect(getRecordingVideoUrl).toHaveBeenCalledTimes(1)
    expect(players[0]!.option.url).toBe('/api/recordingVideo/SIG1')
  })

  it('a media error (expired link) asks for a fresh URL once and resumes at the current time', async () => {
    await mountPage()
    await click('[data-test="recordings-play"]')
    await mediaError(players[0]!, 42.5)
    expect(getRecordingVideoUrl).toHaveBeenCalledTimes(2)
    expect(players[0]!.destroy).toHaveBeenCalledTimes(1)
    expect(players).toHaveLength(2)
    expect(players[1]!.option.url).toBe('/api/recordingVideo/SIG2')
    players[1]!.video.dispatchEvent(new Event('loadedmetadata'))
    expect(players[1]!.video.currentTime).toBe(42.5)
  })

  it('a decode error (corrupt file) never asks for a new link (no rebuild loop)', async () => {
    await mountPage()
    await click('[data-test="recordings-play"]')
    await mediaError(players[0]!, 10, 3)
    expect(getRecordingVideoUrl).toHaveBeenCalledTimes(1)
    expect(players).toHaveLength(1)
  })

  it('a fresh link that fails before it loads is not refreshed again; the player keeps its own error state', async () => {
    await mountPage()
    await click('[data-test="recordings-play"]')
    await mediaError(players[0]!, 10)
    expect(getRecordingVideoUrl).toHaveBeenCalledTimes(2)
    await mediaError(players[1]!, 10)
    expect(getRecordingVideoUrl).toHaveBeenCalledTimes(2)
    expect(players).toHaveLength(2)
    expect($('[data-test="mediaplayer"]')).not.toBeNull()
  })

  it('once the fresh link has loaded, a later expiry (long viewing) refreshes again', async () => {
    await mountPage()
    await click('[data-test="recordings-play"]')
    await mediaError(players[0]!, 10)
    players[1]!.video.dispatchEvent(new Event('loadedmetadata'))
    await mediaError(players[1]!, 3700)
    expect(getRecordingVideoUrl).toHaveBeenCalledTimes(3)
    expect(players).toHaveLength(3)
    expect(players[2]!.option.url).toBe('/api/recordingVideo/SIG3')
    players[2]!.video.dispatchEvent(new Event('loadedmetadata'))
    expect(players[2]!.video.currentTime).toBe(3700)
  })

  it('errors repeated while the fresh URL is being fetched ask once; a failed refresh leaves the player', async () => {
    let resolve!: (v: unknown) => void
    await mountPage()
    await click('[data-test="recordings-play"]')
    getRecordingVideoUrl.mockImplementationOnce(() => new Promise((r) => { resolve = r }))
    await mediaError(players[0]!, 5)
    await mediaError(players[0]!, 5)
    expect(getRecordingVideoUrl).toHaveBeenCalledTimes(2)
    resolve(null)
    await flushPromises()
    expect(players).toHaveLength(1)
    expect(players[0]!.destroy).not.toHaveBeenCalled()
  })

  it('converting: polls longOperations (50 and 2 keep polling) until 1, then plays; no player before', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    prepareRecording.mockResolvedValue({ status: 2, notifToken: 'NT' })
    getLongOperation.mockResolvedValueOnce({ status: 50 }).mockResolvedValueOnce({ status: 2 }).mockResolvedValue({ status: 1 })
    await mountPage()
    await click('[data-test="recordings-play"]')
    expect($('[data-test="recordings-preparing"]')).not.toBeNull()
    expect(players).toHaveLength(0)
    await vi.advanceTimersByTimeAsync(1100)
    await vi.advanceTimersByTimeAsync(1100)
    expect(players).toHaveLength(0)
    await vi.advanceTimersByTimeAsync(1100)
    await flushPromises()
    expect(getLongOperation).toHaveBeenCalledTimes(3)
    expect(getLongOperation).toHaveBeenCalledWith('NT')
    expect(players).toHaveLength(1)
    expect($('[data-test="recordings-preparing"]')).toBeNull()
    await vi.advanceTimersByTimeAsync(3000)
    expect(getLongOperation).toHaveBeenCalledTimes(3) // polling stopped
  })

  it('a failed conversion shows an error and no player', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    prepareRecording.mockResolvedValue({ status: 2, notifToken: 'NT' })
    getLongOperation.mockResolvedValue({ status: 3 })
    await mountPage()
    await click('[data-test="recordings-play"]')
    await vi.advanceTimersByTimeAsync(1100)
    await flushPromises()
    expect(toastError).toHaveBeenCalled()
    expect(players).toHaveLength(0)
    expect($('[data-test="recordings-preparing"]')).toBeNull()
  })

  it('prepare status other than 1/2 is an error', async () => {
    prepareRecording.mockResolvedValue({ status: 0 })
    await mountPage()
    await click('[data-test="recordings-play"]')
    expect(toastError).toHaveBeenCalled()
    expect(players).toHaveLength(0)
    expect($('[data-test="recordings-preparing"]')).toBeNull()
  })

  it('cancelling the preparation stops polling', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    prepareRecording.mockResolvedValue({ status: 2, notifToken: 'NT' })
    getLongOperation.mockResolvedValue({ status: 50 })
    await mountPage()
    await click('[data-test="recordings-play"]')
    await vi.advanceTimersByTimeAsync(1100)
    const n = getLongOperation.mock.calls.length
    await click('[data-test="recordings-preparing-cancel"]')
    await vi.advanceTimersByTimeAsync(5000)
    expect(getLongOperation.mock.calls.length).toBe(n)
    expect(players).toHaveLength(0)
  })

  it('closing the player dialog destroys the player', async () => {
    await mountPage()
    await click('[data-test="recordings-play"]')
    expect(players[0].destroy).not.toHaveBeenCalled()
    await click('[data-test="recordings-player-close"]')
    expect(players[0].destroy).toHaveBeenCalledTimes(1)
    expect($('[data-test="mediaplayer"]')).toBeNull()
  })

  it('unmounting the page destroys an open player', async () => {
    const w = await mountPage()
    await click('[data-test="recordings-play"]')
    w.unmount()
    expect(players[0].destroy).toHaveBeenCalledTimes(1)
  })

  it('the download control fetches the blob and saves recording_<email>_<start>.mp4; failure toasts', async () => {
    const create = vi.fn(() => 'blob:x')
    const revoke = vi.fn()
    Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke })
    downloadRecording.mockResolvedValue(new Blob(['x']))
    const clicked: string[] = []
    const orig = HTMLAnchorElement.prototype.click
    HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) { clicked.push(this.download) }
    try {
      await mountPage()
      await click('[data-test="recordings-play"]')
      players[0].option.controls[0].click()
      await flushPromises()
      expect(downloadRecording).toHaveBeenCalledWith('S1', REC.start_time)
      expect(clicked).toEqual([`recording_a@nubo0.com_${REC.start_time}.mp4`])
      expect(revoke).not.toHaveBeenCalled()
      await vi.waitFor(() => expect(revoke).toHaveBeenCalledWith('blob:x'), { timeout: 2000 })
      downloadRecording.mockRejectedValue(new Error('x'))
      players[0].option.controls[0].click()
      await flushPromises()
      expect(toastError).toHaveBeenCalled()
    } finally {
      HTMLAnchorElement.prototype.click = orig
    }
  })
})

describe('Settings tab', () => {
  async function settings() {
    localStorage.setItem('page_data_Recordings', JSON.stringify({ tab: 0 }))
    return mountPage()
  }

  it('loads org + recording profiles and shows retention and the profile table when not recording all', async () => {
    await settings()
    expect(getOrg).toHaveBeenCalledWith('nubo0.com')
    expect(($('[data-test="rec-retention"]') as HTMLInputElement).value).toBe('30')
    expect($('[data-test="rec-profiles"]')!.textContent).toContain('p@nubo0.com')
  })

  it('hides the profile table when "Record all users" is on', async () => {
    getOrg.mockResolvedValue({ status: 1, orgs: [{ maindomain: 'nubo0.com', recordingall: 1, recordingretentiondays: 30 }] })
    await settings()
    expect($('[data-test="rec-profiles"]')).toBeNull()
  })

  it('save posts the whole org with recordingall as "0"/"1" and the retention text, then reloads', async () => {
    await settings()
    const input = $('[data-test="rec-retention"]') as HTMLInputElement
    input.value = '45'
    input.dispatchEvent(new Event('input'))
    await click('[data-test="rec-all"]')
    await click('[data-test="rec-save"]')
    expect(saveOrg).toHaveBeenCalledWith('nubo0.com', { maindomain: 'nubo0.com', orgname: 'N', recordingall: '1', recordingretentiondays: '45' })
    expect(toastSuccess).toHaveBeenCalled()
    expect(getOrg).toHaveBeenCalledTimes(2)
  })

  it('a non-numeric retention blocks the save with a message; empty is allowed', async () => {
    await settings()
    const input = $('[data-test="rec-retention"]') as HTMLInputElement
    input.value = 'abc'
    input.dispatchEvent(new Event('input'))
    await flushPromises()
    await click('[data-test="rec-save"]')
    expect(saveOrg).not.toHaveBeenCalled()
    expect($('[data-test="rec-retention-error"]')!.textContent).toContain('valid number')
    input.value = ''
    input.dispatchEvent(new Event('input'))
    await flushPromises()
    await click('[data-test="rec-save"]')
    expect(saveOrg).toHaveBeenCalledTimes(1)
  })

  it('save is off until the org loaded (never posts a blank org)', async () => {
    getOrg.mockResolvedValue({ status: 0 })
    await settings()
    expect($('[data-test="rec-save"]')!.hasAttribute('disabled')).toBe(true)
    await click('[data-test="rec-save"]')
    expect(saveOrg).not.toHaveBeenCalled()
  })

  it('recordingall "0" (string) is not record-all', async () => {
    getOrg.mockResolvedValue({ status: 1, orgs: [{ maindomain: 'nubo0.com', recordingall: '0' }] })
    await settings()
    expect($('[data-test="rec-profiles"]')).not.toBeNull()
  })

  it('a save error toasts Error', async () => {
    saveOrg.mockResolvedValue({ status: 0 })
    await settings()
    await click('[data-test="rec-save"]')
    expect(toastError).toHaveBeenCalled()
  })

  it('removes one profile (body emails [email]) and reloads', async () => {
    await settings()
    await click('[data-test="rec-profile-remove"]')
    expect(removeRecordingProfiles).toHaveBeenCalledWith(['p@nubo0.com'])
    expect(listRecordingProfiles).toHaveBeenCalledTimes(2)
  })

  it('adds profiles through the picker (PUT emails), excluding already-recorded ones', async () => {
    await settings()
    await click('[data-test="rec-profile-add"]')
    expect($('[data-test="addprofiles-dialog"]')).not.toBeNull()
    ;($('[data-test="addprofiles-table-select"]') as HTMLElement).click()
    await flushPromises()
    await click('[data-test="addprofiles-assign"]')
    expect(addRecordingProfiles).toHaveBeenCalledWith(['n@nubo0.com'])
    expect(listRecordingProfiles).toHaveBeenCalledTimes(2)
  })
})
