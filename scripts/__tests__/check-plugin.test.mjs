// @vitest-environment node
// Smoke test of `npm run check:plugin` (review #1, #5): a clean plugin passes; the ESLint isolation bypasses and a
// message that vue-i18n cannot compile fail it; a plugin's own tests are left out of check:plugin, vue-tsc -b, the
// console's vitest run and `npm run lint` (review M5 #2, #13). Plugin folders are written to src/plugins/<unique id>/
// and removed.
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

  describe("a plugin's own tests never affect the console", () => {
    // A type error, an import outside the folder and a failing assertion, in every test-file shape.
    const broken =
      "import { it, expect } from 'vitest'\nimport { useSessionStore } from '../../../stores/session'\n" +
      "const n: number = 'not a number'\nit('fails', () => expect(n).toBe(useSessionStore))\n"
    const tests = { '__tests__/broken.test.ts': broken, 'sub/x.spec.ts': broken, 'y.test.ts': broken }
    let id
    const files = (out) => out.split('\n').filter((l) => l.includes(`src/plugins/${id}/`))
    const bin = (name) => path.join(root, 'node_modules', '.bin', name)
    const sh = (cmd, args, env = {}) =>
      spawnSync(bin(cmd), args, { cwd: root, encoding: 'utf8', env: { ...process.env, ...env } })

    it('check:plugin passes', () => {
      id = plugin('owntests', tests)
      const r = check(id)
      expect(r.out).toContain('OK')
      expect(r.status).toBe(0)
    })

    it("the app's vue-tsc -b project (tsconfig.app.json) leaves them out but keeps the plugin", () => {
      const r = sh('vue-tsc', ['-p', 'tsconfig.app.json', '--listFilesOnly'])
      expect(r.status).toBe(0)
      expect(files(r.stdout).map((f) => path.relative(path.join(root, 'src', 'plugins', id), f)).sort()).toEqual(['GoodPage.vue', 'main.ts'])
    })

    it("the console's vitest run leaves them out; NUBO_PLUGIN_TESTS=<id> runs only them", () => {
      const all = sh('vitest', ['list', '--filesOnly'])
      expect(all.status).toBe(0)
      expect(all.stdout).toContain('scripts/__tests__/check-plugin.test.mjs')
      expect(all.stdout).not.toContain('src/plugins/')
      const own = sh('vitest', ['list', '--filesOnly'], { NUBO_PLUGIN_TESTS: id })
      expect(own.stdout.trim().split('\n').sort()).toEqual(
        Object.keys(tests).map((f) => `src/plugins/${id}/${f}`).sort(),
      )
    })

    it('npm run lint skips installed plugins (check:plugin lints them)', () => {
      // The broken test files are lint errors when linted; without NUBO_LINT_PLUGINS=1 every file is ignored.
      const args = ['--no-warn-ignored', ...['main.ts', ...Object.keys(tests)].map((f) => `src/plugins/${id}/${f}`)]
      const r = sh('eslint', args)
      expect(r.stdout + r.stderr).toBe('')
      expect(r.status).toBe(0)
      expect(sh('eslint', args, { NUBO_LINT_PLUGINS: '1' }).stdout).not.toContain('broken')
    })
  })
})
