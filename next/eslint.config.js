import js from '@eslint/js'
import pluginVue from 'eslint-plugin-vue'
import tseslint from 'typescript-eslint'
import globals from 'globals'
import { noEscape, PLUGIN_ROOTS } from './eslint-rules/no-escape.js'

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
