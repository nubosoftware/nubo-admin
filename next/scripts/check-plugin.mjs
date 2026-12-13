#!/usr/bin/env node
// npm run check:plugin -- <pluginId>
//
// Checks one admin plugin folder (API v2) in isolation, before the full build (ruling C3): `vue-tsc --noEmit` on a
// generated tsconfig covering src/plugins/<id>/ + src/plugin-api/ (+ the env types), then ESLint on the folder (which
// enforces "only @/plugin-api" and "no imports outside the folder"). Prints the errors; exits 0 (clean) or 1.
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
      exclude: [rel('src/plugin-api/__tests__/**')],
    },
    null,
    2,
  ),
)

const bin = (name) => path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? `${name}.cmd` : name)
const run = (cmd, args) => spawnSync(cmd, args, { cwd: root, stdio: 'inherit' }).status

let ok = true
console.log(`check:plugin ${id}: vue-tsc`)
try {
  if (run(bin('vue-tsc'), ['--noEmit', '-p', tsconfig]) !== 0) ok = false
} finally {
  rmSync(tsconfig, { force: true })
}
console.log(`check:plugin ${id}: eslint`)
if (run(bin('eslint'), ['--no-warn-ignored', `src/plugins/${id}`]) !== 0) ok = false

console.log(ok ? `check:plugin ${id}: OK` : `check:plugin ${id}: FAILED`)
process.exit(ok ? 0 : 1)
