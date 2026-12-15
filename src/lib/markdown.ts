import MarkdownIt from 'markdown-it'
import DOMPurify from 'dompurify'

/**
 * Chat bot text → safe HTML (Global Constraints, inv §4.7-1): markdown-it with raw HTML off, then DOMPurify with an
 * allow-list. Links only `http(s)`/`mailto`, always `target="_blank" rel="noopener noreferrer"`; images are not rendered
 * (no tracking pixels); fenced code → `<pre><code>` (the chat panel adds the copy button). User text is never passed
 * here: show it as plain text.
 */
const SAFE_URL = /^(?:https?:|mailto:)/i

const md = new MarkdownIt({ html: false, linkify: true, breaks: true, typographer: false })
md.disable(['image'])
// markdown-it's own check allows relative and most schemes; only absolute http(s)/mailto become links.
md.validateLink = (url: string) => SAFE_URL.test(url.trim())
// No `language-<info>` class from the fence info string (the class list is attacker text).
md.renderer.rules.fence = (tokens, idx) => `<pre><code>${md.utils.escapeHtml(tokens[idx]!.content)}</code></pre>\n`

const ALLOWED_TAGS = [
  'p', 'br', 'hr', 'strong', 'em', 's', 'del', 'code', 'pre', 'blockquote', 'ul', 'ol', 'li', 'a',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'table', 'thead', 'tbody', 'tr', 'th', 'td',
]
const PURIFY = {
  ALLOWED_TAGS,
  ALLOWED_ATTR: ['href', 'title', 'start'],
  ALLOWED_URI_REGEXP: SAFE_URL,
  ALLOW_DATA_ATTR: false,
  ALLOW_ARIA_ATTR: false,
}

// A private DOMPurify instance, so the link hook does not affect other users of the library.
let purifier: ReturnType<typeof DOMPurify> | undefined
function getPurifier() {
  if (purifier) return purifier
  purifier = DOMPurify(window)
  purifier.addHook('afterSanitizeAttributes', (node) => {
    if (node.tagName !== 'A') return
    const href = node.getAttribute('href')
    if (!href || !SAFE_URL.test(href)) {
      node.removeAttribute('href')
      return
    }
    node.setAttribute('target', '_blank')
    node.setAttribute('rel', 'noopener noreferrer')
  })
  return purifier
}

export function renderMarkdown(text: string): string {
  if (typeof text !== 'string' || !text) return ''
  // target/rel are added by the hook after the attribute filter, so they survive ALLOWED_ATTR.
  return getPurifier().sanitize(md.render(text), PURIFY) as string
}
