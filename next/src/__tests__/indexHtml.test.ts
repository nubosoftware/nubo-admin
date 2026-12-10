import { beforeEach, describe, expect, it } from 'vitest'
import html from '../../index.html?raw'
import customizations from '../../public/customization/load-customizations.js?raw'
import pkgJson from '../../package.json?raw'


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

describe('index.html site customisations', () => {
  it('loads customization/load-customizations.js before the app module', () => {
    const doc = new DOMParser().parseFromString(html, 'text/html')
    const scripts = Array.from(doc.querySelectorAll('script[src]'))
    const iCustom = scripts.findIndex((e) => e.getAttribute('src') === './customization/load-customizations.js')
    const iMain = scripts.findIndex((e) => e.getAttribute('type') === 'module')
    expect(iCustom).toBeGreaterThanOrEqual(0)
    expect(scripts[iCustom].hasAttribute('type')).toBe(false)
    expect(iMain).toBeGreaterThan(iCustom)
  })

  it('ships the customization file and pins MSAL 4.x to match the blank redirect page', () => {
    expect(customizations).toContain('customDisabledMenuItems')
    expect(customizations).toContain('customLocales')
    const pkg = JSON.parse(pkgJson)
    expect(pkg.dependencies['@azure/msal-browser']).toBe('4.28.2')
  })
})
