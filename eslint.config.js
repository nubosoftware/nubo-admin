import js from '@eslint/js'
import pluginVue from 'eslint-plugin-vue'
import tseslint from 'typescript-eslint'
import globals from 'globals'
import { noEscape, PLUGIN_ROOTS } from './eslint-rules/no-escape.js'

export default tseslint.config(
  {
    ignores: [
      'dist',
      'node_modules',
      // leftover of the pre-M6 layout on an upgraded tree (not tracked)
      'next/**',
      'src/components/ui/**',
      'public/customization/**',
      // Installed plugins are linted by `npm run check:plugin -- <id>` (which sets NUBO_LINT_PLUGINS=1), not by
      // `npm run lint`; a plugin's own tests are never linted with the console.
      ...(process.env.NUBO_LINT_PLUGINS === '1' ? [] : ['src/plugins/**']),
      'src/plugins/*/**/__tests__/**',
      'src/plugins/*/**/*.{test,spec}.{ts,tsx,js,mjs}',
    ],
  },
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
    // Admin plugins (API v2): only `@/plugin-api` from the console, nothing outside the plugin's folder
    // (eslint-rules/no-escape.js also covers import(), absolute /src/ paths and import.meta.glob).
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
