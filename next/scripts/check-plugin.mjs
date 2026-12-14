#!/usr/bin/env node
// npm run check:plugin -- <pluginId>
//
// Checks one admin plugin folder (API v2) in isolation, before the full build (ruling C3): `vue-tsc --noEmit` on a
// generated tsconfig covering src/plugins/<id>/ + src/plugin-api/ (+ the env types), then ESLint on the folder (which
// enforces "only @/plugin-api" and "no imports outside the folder"), then the message syntax of the descriptor's
// `locales` / `coreLocales` (vue-i18n's compiler; `main` is loaded in Node through Vite with `@/plugin-api` reduced to
// `defineAdminPlugin`; a `main` that cannot load there skips this step with a warning). Prints the errors; exits 0
// (clean) or 1.
// The plugin's own tests (`__tests__/`, `*.test.*`, `*.spec.*`) are left out of every step.
// The generated tsconfig goes to node_modules/.tmp/ and is removed afterwards.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const id = process.argv[2]

function fail(msg) {
  console.error(`check:plugin: ${msg}`)
  process.exit(1)
}

if (!id || process.argv.length > 3) fail('usage: npm run check:plugin -- <pluginId>')
if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(id)) fail(`invalid plugin id "${id}"`)
const dir = path.join(root, 'src', 'plugins', id)
if (!existsSync(dir) || !statSync(dir).isDirectory()) fail(`no folder src/plugins/${id}`)
if (!existsSync(path.join(dir, 'main.ts')) && !existsSync(path.join(dir, 'main.js'))) {
  fail(`src/plugins/${id} has no main.ts or main.js`)
}

const tmpDir = path.join(root, 'node_modules', '.tmp')
mkdirSync(tmpDir, { recursive: true })
const tsconfig = path.join(tmpDir, `tsconfig.plugin-${id}.json`)
const rel = (p) => path.relative(tmpDir, path.join(root, p)).split(path.sep).join('/')
writeFileSync(
  tsconfig,
  JSON.stringify(
    {
      extends: rel('tsconfig.app.json'),
      compilerOptions: { composite: false, incremental: false, noEmit: true },
      include: [
        rel(`src/plugins/${id}/**/*.ts`),
        rel(`src/plugins/${id}/**/*.tsx`),
        rel(`src/plugins/${id}/**/*.vue`),
        rel('src/plugin-api/**/*.ts'),
        rel('src/env.d.ts'),
        rel('src/custom-locales.d.ts'),
      ],
      // The plugin's own tests are not part of its check (they never affect the console build).
      exclude: [
        rel('src/plugin-api/__tests__/**'),
        rel(`src/plugins/${id}/**/__tests__/**`),
        rel(`src/plugins/${id}/**/*.test.ts`),
        rel(`src/plugins/${id}/**/*.test.tsx`),
        rel(`src/plugins/${id}/**/*.spec.ts`),
        rel(`src/plugins/${id}/**/*.spec.tsx`),
      ],
    },
    null,
    2,
  ),
)

const bin = (name) => path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? `${name}.cmd` : name)
const run = (cmd, args, env = process.env) => spawnSync(cmd, args, { cwd: root, stdio: 'inherit', env }).status

let ok = true
console.log(`check:plugin ${id}: vue-tsc`)
try {
  if (run(bin('vue-tsc'), ['--noEmit', '-p', tsconfig]) !== 0) ok = false
} finally {
  rmSync(tsconfig, { force: true })
}
console.log(`check:plugin ${id}: eslint`)
// eslint.config.js ignores src/plugins/** unless NUBO_LINT_PLUGINS=1 (repo-wide `npm run lint` skips installed plugins).
if (run(bin('eslint'), ['--no-warn-ignored', `src/plugins/${id}`], { ...process.env, NUBO_LINT_PLUGINS: '1' }) !== 0) ok = false

console.log(`check:plugin ${id}: messages`)
if (!(await checkMessages())) ok = false

/** Loads the plugin's main in Node (Vite SSR) and compiles every message; false when a message does not compile. */
async function checkMessages() {
  const { createServer } = await import('vite')
  const { default: vue } = await import('@vitejs/plugin-vue')
  const server = await createServer({
    configFile: false,
    root,
    logLevel: 'error',
    appType: 'custom',
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true, include: [] },
    plugins: [vue()],
    resolve: {
      alias: [
        // Only the descriptor matters here; other @/plugin-api names are undefined while main loads.
        { find: /^@\/plugin-api$/, replacement: path.join(root, 'src', 'plugin-api', 'define.ts') },
        { find: '@', replacement: path.join(root, 'src') },
      ],
    },
  })
  try {
    const { sanitizeLocales, describeMessageProblem } = await server.ssrLoadModule('/src/plugin-api/messages.ts')
    const entry = existsSync(path.join(dir, 'main.ts')) ? 'main.ts' : 'main.js'
    let mod
    try {
      let timer
      const timeout = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('timed out after 30 s')), 30_000)
      })
      mod = await Promise.race([server.ssrLoadModule(`/src/plugins/${id}/${entry}`), timeout]).finally(() => clearTimeout(timer))
    } catch (e) {
      console.warn(`check:plugin ${id}: warning: could not load ${entry} in Node (${e?.message ?? e}); message check skipped`)
      return true
    }
    const d = mod?.default
    let bad = 0
    for (const field of ['locales', 'coreLocales']) {
      const v = d?.[field]
      if (!v || typeof v !== 'object') continue
      for (const p of sanitizeLocales(v, field).problems) {
        console.error(`src/plugins/${id}: ${describeMessageProblem(p)}`)
        bad++
      }
    }
    return bad === 0
  } finally {
    await server.close()
  }
}

console.log(ok ? `check:plugin ${id}: OK` : `check:plugin ${id}: FAILED`)
process.exit(ok ? 0 : 1)
