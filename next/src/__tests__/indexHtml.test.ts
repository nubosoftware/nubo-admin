import { beforeEach, describe, expect, it } from 'vitest'
import html from '../../index.html?raw'


function headScript(): string {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const s = Array.from(doc.head.querySelectorAll('script')).find((e) => !e.src && !e.hasAttribute('src'))
  if (!s) throw new Error('no inline head script')
  return s.textContent ?? ''
}

function run() {
  new Function(headScript())()
}

beforeEach(() => {
  localStorage.clear()
  document.documentElement.className = ''
})

describe('index.html head script', () => {
  it('applies dark before mount', () => {
    localStorage.setItem('nubo-admin-theme', 'dark')
    run()
    expect(document.documentElement.classList.contains('dark')).toBe(true)
  })

  it('stays light when storage is empty or light', () => {
    run()
    expect(document.documentElement.classList.contains('dark')).toBe(false)
    localStorage.setItem('nubo-admin-theme', 'light')
    run()
    expect(document.documentElement.classList.contains('dark')).toBe(false)
  })

  it('does not throw when localStorage is unavailable', () => {
    const orig = Object.getOwnPropertyDescriptor(window, 'localStorage')!
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get() {
        throw new Error('denied')
      },
    })
    try {
      expect(() => run()).not.toThrow()
    } finally {
      Object.defineProperty(window, 'localStorage', orig)
    }
  })
})
