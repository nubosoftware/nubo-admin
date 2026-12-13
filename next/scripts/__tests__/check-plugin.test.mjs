// @vitest-environment node
// Smoke test of `npm run check:plugin` (review #1, #5): a clean plugin passes; the ESLint isolation bypasses and a
// message that vue-i18n cannot compile fail it. Plugin folders are written to src/plugins/<unique id>/ and removed.
import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, describe, expect, it } from 'vitest'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const made = []

/** A copy of the `good` fixture plugin as src/plugins/<id>/, plus `files` (relative path → content). */
function plugin(name, files = {}, edit = (s) => s) {
  const id = `zz-check-${name}-${process.pid}`
  const dir = path.join(root, 'src', 'plugins', id)
  made.push(dir)
  cpSync(path.join(root, 'src', '__tests__', 'fixtures', 'plugins', 'good'), dir, { recursive: true })
  const main = path.join(dir, 'main.ts')
  writeFileSync(main, edit(readFileSync(main, 'utf8').replace("id: 'good'", `id: '${id}'`)))
  for (const [f, content] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(dir, f)), { recursive: true })
    writeFileSync(path.join(dir, f), content)
  }
  return id
}

function check(id) {
  const r = spawnSync(process.execPath, ['scripts/check-plugin.mjs', id], { cwd: root, encoding: 'utf8' })
  return { status: r.status, out: `${r.stdout}\n${r.stderr}` }
}

afterAll(() => {
  for (const d of made) rmSync(d, { recursive: true, force: true })
})

describe('check:plugin', { timeout: 120_000 }, () => {
  it('a clean plugin passes', () => {
    const r = check(plugin('clean'))
    expect(r.out).toContain('OK')
    expect(r.status).toBe(0)
  })

  it('every ESLint isolation bypass fails the check, each reported in its file', () => {
    const bypasses = {
      'dyn-private.ts': "export const load = () => import('@/stores/session')\n",
      'glob.ts': "export const all = import.meta.glob('/src/stores/*.ts', { eager: true })\n",
      'absolute.ts': "export * from '/src/stores/session'\n",
      'template.ts': 'export const load = (n: string) => import(`../../stores/${n}`)\n',
      'escape.ts': "export * from '../../stores/session'\n",
    }
    const id = plugin('bypass', bypasses)
    const r = check(id)
    expect(r.status).toBe(1)
    expect(r.out).toContain('FAILED')
    for (const f of Object.keys(bypasses)) {
      // ESLint prints the file path, then its problems with the rule id.
      const block = r.out.split(/\n(?=\/)/).find((b) => b.startsWith(path.join(root, 'src', 'plugins', id, f)))
      expect(block, f).toMatch(/nubo-plugin\/no-escape/)
    }
  })

  it('a message vue-i18n cannot compile fails the check', () => {
    const id = plugin('msg', {}, (s) => s.replace("title: 'Good plugin'", "title: 'Support (help@corp.com)'"))
    const r = check(id)
    expect(r.status).toBe(1)
    expect(r.out).toMatch(/locales\.en "title": Invalid linked format/)
  })
})
