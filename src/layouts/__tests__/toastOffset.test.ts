import { describe, expect, it } from 'vitest'
import { TOAST_EDGE, toastOffset } from '@/layouts/toastOffset'

describe('toastOffset', () => {
  it('no docked chat: the default offset', () => {
    expect(toastOffset(0, false)).toBeUndefined()
  })
  it('chat docked on the right (LTR): toasts move left of the panel', () => {
    expect(toastOffset(420, false)).toEqual({ right: 420 + TOAST_EDGE })
  })
  it('RTL: the panel docks on the left, toasts stay put', () => {
    expect(toastOffset(420, true)).toBeUndefined()
  })
})
