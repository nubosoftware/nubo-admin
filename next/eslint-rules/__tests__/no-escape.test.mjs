// @vitest-environment node
// RuleTester cases for `nubo-plugin/no-escape` (review #5: import(), /src/ paths, template literals, import.meta.glob).
import path from 'node:path'
import { describe, it } from 'vitest'
import { RuleTester } from 'eslint'
import tseslint from 'typescript-eslint'
import { noEscape } from '../no-escape.js'

RuleTester.describe = describe
RuleTester.it = it
RuleTester.itOnly = it.only

const tester = new RuleTester({ languageOptions: { parser: tseslint.parser, ecmaVersion: 2022, sourceType: 'module' } })
const inPlugin = path.join(process.cwd(), 'src/plugins/myplugin/pages/Page.ts')
const inFixture = path.join(process.cwd(), 'src/__tests__/fixtures/plugins/good/main.ts')
const core = path.join(process.cwd(), 'src/pages/x/Page.ts')
const v = (code, filename = inPlugin) => ({ code, filename })
const e = (code, ...messageIds) => ({ code, filename: inPlugin, errors: messageIds.map((messageId) => ({ messageId })) })

tester.run('nubo-plugin/no-escape', noEscape, {
  valid: [
    v("import { PageHeader } from '@/plugin-api'"),
    v("import x from './local'"),
    v("import x from '../main'"),
    v("import { Bot } from 'lucide-vue-next'"),
    v("const P = () => import('./Other.vue')"),
    v('const P = () => import(`./Other.vue`)'),
    v("const P = () => import('@/plugin-api')"),
    v("export * from './types'"),
    v('const dev = import.meta.env.DEV'),
    v("const u = new URL('./x.png', import.meta.url)"),
    v("import x from './local'", inFixture),
    // Core files are not plugin folders: the rule does nothing there.
    v("import s from '/src/stores/session'; import.meta.glob('/src/*.ts'); import(name)", core),
  ],
  invalid: [
    e("import s from '../../stores/session'", 'escape'),
    e("import s from '../../other/x'", 'escape'),
    e("export * from '../../../stores/session'", 'escape'),
    e("import s from '/src/stores/session'", 'absolute'),
    e("export { x } from '/src/stores/session'", 'absolute'),
    e("import s from 'src/stores/session'", 'absolute'),
    e("const s = await import('@/stores/session')", 'private'),
    e("const s = await import('@/plugin-api/../stores/session')", 'private'),
    e("const s = await import('/src/stores/session')", 'absolute'),
    e("const s = await import('../../../stores/session')", 'escape'),
    e('const s = await import(`../../stores/${n}`)', 'dynamic'),
    e('const s = await import(name)', 'dynamic'),
    e("const m = import.meta.glob('/src/stores/*.ts', { eager: true })", 'meta'),
    e("const m = import.meta.globEager('/src/stores/*.ts')", 'meta'),
    e("const m = import.meta['glob']('/src/stores/*.ts')", 'meta'),
    e('const meta = import.meta; meta.glob("/src/*.ts")', 'meta'),
  ],
})
