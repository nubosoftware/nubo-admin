import path from 'node:path'

/** Plugin folders (API v2): `src/plugins/<id>/` and the loader test fixtures. */
export const PLUGIN_ROOTS = ['src/plugins', 'src/__tests__/fixtures/plugins']

/** `@/…` other than `@/plugin-api` (the same rule as `no-restricted-imports` for static imports). */
const CONSOLE_PRIVATE = /^@\/(?!plugin-api$)/
/** `import.meta.<x>` a plugin may read (`glob` / `globEager` would load console modules). */
const META_ALLOWED = new Set(['env', 'url'])

/**
 * `nubo-plugin/no-escape`: a plugin may reach the console only through `@/plugin-api` and nothing outside its own
 * folder (`<root>/<id>/`):
 * - relative imports must stay inside the folder (static, `export ... from`, dynamic);
 * - root-absolute (`/src/...`, which Vite resolves) and `src/...` sources are refused;
 * - dynamic `import()` takes a plain string only (no template literal with expressions, no variable), and not `@/…`
 *   other than `@/plugin-api`;
 * - `import.meta` only as `import.meta.env` / `import.meta.url` (no `import.meta.glob`).
 */
export const noEscape = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      escape: 'Plugins may not import outside their own folder ("{{src}}"); use @/plugin-api.',
      absolute: 'Plugins may not import by an absolute or src/ path ("{{src}}"); use @/plugin-api or a relative path.',
      private: 'Plugins may import only @/plugin-api from the console ("{{src}}").',
      dynamic: 'Plugins may use import() only with a plain string path.',
      meta: 'Plugins may use import.meta only as import.meta.env or import.meta.url (no import.meta.glob).',
    },
  },
  create(context) {
    const cwd = context.cwd ?? process.cwd()
    const file = path.resolve(cwd, context.filename)
    const rel = path.relative(cwd, file).split(path.sep).join('/')
    const root = PLUGIN_ROOTS.find((r) => rel.startsWith(`${r}/`))
    if (!root) return {}
    const id = rel.slice(root.length + 1).split('/')[0]
    const pluginDir = path.resolve(cwd, root, id)
    const check = (node, src) => {
      if (typeof src !== 'string') return
      if (src.startsWith('/') || src.startsWith('src/')) {
        context.report({ node, messageId: 'absolute', data: { src } })
        return
      }
      if (!src.startsWith('.')) return
      const target = path.resolve(path.dirname(file), src)
      if (target !== pluginDir && !target.startsWith(pluginDir + path.sep)) {
        context.report({ node, messageId: 'escape', data: { src } })
      }
    }
    const fromSource = (node) => node.source && check(node, node.source.value)
    const staticString = (n) =>
      n.type === 'Literal' && typeof n.value === 'string'
        ? n.value
        : n.type === 'TemplateLiteral' && n.expressions.length === 0
          ? n.quasis[0].value.cooked
          : null
    return {
      ImportDeclaration: fromSource,
      ExportNamedDeclaration: fromSource,
      ExportAllDeclaration: fromSource,
      ImportExpression(node) {
        const src = staticString(node.source)
        if (src === null) {
          context.report({ node, messageId: 'dynamic' })
          return
        }
        if (CONSOLE_PRIVATE.test(src)) context.report({ node, messageId: 'private', data: { src } })
        else check(node, src)
      },
      MetaProperty(node) {
        if (node.meta.name !== 'import' || node.property.name !== 'meta') return
        const parent = node.parent
        const prop =
          parent && parent.type === 'MemberExpression' && parent.object === node
            ? parent.computed
              ? parent.property.type === 'Literal' ? String(parent.property.value) : null
              : parent.property.name
            : null
        if (prop === null || !META_ALLOWED.has(prop)) context.report({ node: parent ?? node, messageId: 'meta' })
      },
    }
  },
}
