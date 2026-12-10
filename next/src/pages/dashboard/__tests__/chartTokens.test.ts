/// <reference types="node" />
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const src = (p: string) => readFileSync(resolve(__dirname, '../../..', p), 'utf8')
const css = src('styles/globals.css')
const dashboard = src('pages/dashboard/DashboardPage.vue')

// jsdom does not resolve CSS variables, so check the source: every chart token the dashboard uses is defined in both
// themes and exposed to Tailwind (a missing one renders an invisible bar).
describe('chart tokens', () => {
  const used = [...new Set([...dashboard.matchAll(/--chart-(\d+)/g)].map((m) => m[1]!))]
  const block = (sel: RegExp) => css.match(sel)?.[1] ?? ''
  const light = block(/:root\s*\{([^}]*)\}/)
  const dark = block(/\.dark\s*\{([^}]*)\}/)

  it('the dashboard uses chart tokens', () => {
    expect(used.length).toBeGreaterThan(0)
  })
  it.each(['1', '2', '3', '4', '5'])('--chart-%s is defined in light, dark and @theme', (n) => {
    expect(light).toMatch(new RegExp(`--chart-${n}:\\s*#`))
    expect(dark).toMatch(new RegExp(`--chart-${n}:\\s*#`))
    expect(css).toContain(`--color-chart-${n}: var(--chart-${n})`)
  })
  it('every token the dashboard uses exists', () => {
    for (const n of used) expect(light).toContain(`--chart-${n}:`)
  })
})
