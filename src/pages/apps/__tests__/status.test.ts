import { describe, expect, it } from 'vitest'
import { apkStage, webAppStage } from '../status'

describe('apkStage (inv 1.2 checkUploadStatus)', () => {
  it('maps 1 to processing, other positives to installing', () => {
    expect(apkStage(1)).toMatchObject({ kind: 'progress', key: 'Processing apk..' })
    expect(apkStage(2)).toMatchObject({ kind: 'progress', key: 'Installing app..' })
    expect(apkStage(5)).toMatchObject({ kind: 'progress', key: 'Installing app..' })
  })
  it('maps 0 to success and negatives (incl. not found) to error', () => {
    expect(apkStage(0).kind).toBe('success')
    expect(apkStage(-1).kind).toBe('error')
    expect(apkStage(-7).kind).toBe('error')
  })
  it('treats a missing status as an error', () => {
    expect(apkStage(undefined).kind).toBe('error')
  })
  it('progress never goes backwards: processing < installing', () => {
    const a = apkStage(1) as { pct: number }
    const b = apkStage(2) as { pct: number }
    expect(a.pct).toBeLessThan(b.pct)
  })
})

describe('webAppStage (inv 1.2 webapp status)', () => {
  it('1 success, 2 building, 4 installing, 3 build error, 5 install error', () => {
    expect(webAppStage(1).kind).toBe('success')
    expect(webAppStage(2)).toMatchObject({ kind: 'progress', key: 'Building web app...' })
    expect(webAppStage(4)).toMatchObject({ kind: 'progress', key: 'Installing web app...' })
    expect(webAppStage(3)).toMatchObject({ kind: 'error', key: 'Build error' })
    expect(webAppStage(5)).toMatchObject({ kind: 'error', key: 'Install error' })
  })
  it('anything else is an error carrying the raw status', () => {
    expect(webAppStage(9)).toMatchObject({ kind: 'error', key: 'Unknown status', detail: '9' })
    expect(webAppStage(undefined)).toMatchObject({ kind: 'error', key: 'Unknown status' })
  })
})
