import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

// Management copies the admin plugins into src/plugins/, which .gitignore ignores, and Tailwind 4 skips
// gitignored files even under an explicit @source. src/plugins/.ignore (read by Tailwind's scanner, not by git)
// re-includes them: without it, a class used only by a plugin page is missing from the console's CSS.
const root = resolve(__dirname, '../../..')
const read = (p: string) => readFileSync(resolve(root, p), 'utf8')
const lines = (p: string) => read(p).split('\n').map((l) => l.trim())

describe('Tailwind scans the plugin pages in src/plugins', () => {
  it('globals.css names src/plugins as a source after the tailwindcss import', () => {
    const css = lines('src/styles/globals.css')
    const tw = css.indexOf("@import 'tailwindcss';")
    expect(tw).toBeGreaterThanOrEqual(0)
    expect(css.indexOf('@source "../plugins";')).toBeGreaterThan(tw)
  })

  it('src/plugins/.ignore re-includes every plugin copy, and git keeps that file', () => {
    expect(existsSync(resolve(root, 'src/plugins/.ignore'))).toBe(true)
    expect(lines('src/plugins/.ignore')).toContain('!*')
    expect(lines('.gitignore')).toContain('!src/plugins/.ignore')
  })
})
