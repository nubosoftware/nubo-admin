import path from 'node:path'
import js from '@eslint/js'
import pluginVue from 'eslint-plugin-vue'
import tseslint from 'typescript-eslint'
import globals from 'globals'

/** Plugin folders (API v2): `src/plugins/<id>/` and the loader test fixtures. */
const PLUGIN_ROOTS = ['src/plugins', 'src/__tests__/fixtures/plugins']

/**
 * `nubo-plugin/no-escape`: a relative import in a plugin folder must stay inside `<root>/<id>/` (the console's own
 * modules are reached through `@/plugin-api` only).
 */
const noEscape = {
  meta: { type: 'problem', schema: [], messages: { escape: 'Plugins may not import outside their own folder ("{{src}}"); use @/plugin-api.' } },
  create(context) {
    const cwd = context.cwd ?? process.cwd()
    const file = path.resolve(cwd, context.filename)
    const rel = path.relative(cwd, file).split(path.sep).join('/')
    const root = PLUGIN_ROOTS.find((r) => rel.startsWith(`${r}/`))
    if (!root) return {}
    const id = rel.slice(root.length + 1).split('/')[0]
    const pluginDir = path.resolve(cwd, root, id)
    const check = (node, src) => {
      if (typeof src !== 'string' || !src.startsWith('.')) return
      const target = path.resolve(path.dirname(file), src)
      if (target !== pluginDir && !target.startsWith(pluginDir + path.sep)) {
        context.report({ node, messageId: 'escape', data: { src } })
      }
    }
    const fromSource = (node) => node.source && check(node, node.source.value)
    return {
      ImportDeclaration: fromSource,
      ExportNamedDeclaration: fromSource,
      ExportAllDeclaration: fromSource,
      ImportExpression: (node) => node.source.type === 'Literal' && check(node, node.source.value),
    }
  },
}

export default tseslint.config(
  { ignores: ['dist', 'node_modules', 'src/components/ui/**', 'public/customization/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  ...pluginVue.configs['flat/recommended'],
  {
    files: ['**/*.vue'],
    languageOptions: { parserOptions: { parser: tseslint.parser } },
  },
  {
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    rules: { 'vue/multi-word-component-names': 'off' },
  },
  {
    // Admin plugins (API v2): only `@/plugin-api` from the console, nothing outside the plugin's folder.
    files: PLUGIN_ROOTS.map((r) => `${r}/**`),
    plugins: { 'nubo-plugin': { rules: { 'no-escape': noEscape } } },
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: '^@/(?!plugin-api$)',
              message: 'Plugins may import only @/plugin-api from the console.',
            },
          ],
        },
      ],
      'nubo-plugin/no-escape': 'error',
    },
  },
)
