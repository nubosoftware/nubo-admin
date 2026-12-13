import { describe, expect, it } from 'vitest'
import { renderMarkdown } from '@/lib/markdown'

const dom = (html: string) => {
  const d = document.createElement('div')
  d.innerHTML = html
  return d
}
/** Nothing in the tree can run script: no script/iframe/object/embed/svg, no on* attribute, no js/data/vbscript URL. */
function assertInert(html: string) {
  const d = dom(html)
  expect(d.querySelector('script, iframe, object, embed, svg, math, style, form, input, img, video, audio, link, meta, base')).toBeNull()
  for (const el of Array.from(d.querySelectorAll('*'))) {
    for (const a of Array.from(el.attributes)) {
      expect(a.name.startsWith('on')).toBe(false)
      if (['href', 'src', 'xlink:href', 'action', 'formaction'].includes(a.name)) expect(a.value).toMatch(/^(https?:|mailto:)/i)
      expect(a.name).not.toBe('style')
    }
  }
}

describe('renderMarkdown', () => {
  it('renders basic markdown: emphasis, lists, line breaks', () => {
    const d = dom(renderMarkdown('**bold** and *it*\n\n- one\n- two\n\n1. a\n2. b\n\nline1\nline2'))
    expect(d.querySelector('strong')?.textContent).toBe('bold')
    expect(d.querySelector('em')?.textContent).toBe('it')
    expect(d.querySelectorAll('ul li')).toHaveLength(2)
    expect(d.querySelectorAll('ol li')).toHaveLength(2)
    expect(d.querySelector('br')).not.toBeNull()
  })
  it('renders fenced code as pre>code with the text escaped', () => {
    const d = dom(renderMarkdown('```js\nconst a = "<b>x</b>"\n```'))
    const code = d.querySelector('pre > code')
    expect(code).not.toBeNull()
    expect(code!.textContent).toBe('const a = "<b>x</b>"\n')
    expect(d.querySelector('b')).toBeNull()
  })
  it('renders inline code', () => {
    expect(dom(renderMarkdown('use `npm ci`')).querySelector('code')?.textContent).toBe('npm ci')
  })
  it('opens http(s) and mailto links in a new tab with noopener noreferrer', () => {
    const d = dom(renderMarkdown('[docs](https://nubosoftware.com/x) [mail](mailto:a@b.c) http://plain.example.com'))
    const links = Array.from(d.querySelectorAll('a'))
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['https://nubosoftware.com/x', 'mailto:a@b.c', 'http://plain.example.com'])
    for (const a of links) {
      expect(a.getAttribute('target')).toBe('_blank')
      expect(a.getAttribute('rel')).toBe('noopener noreferrer')
    }
  })
  it('does not link relative, ftp or data URLs', () => {
    const d = dom(renderMarkdown('[rel](/admin) [ftp](ftp://x.com/a) [data](data:text/html,hi)'))
    expect(d.querySelectorAll('a')).toHaveLength(0)
  })
  it.each([
    ['img onerror', '<img src=x onerror="alert(1)">'],
    ['script tag', '<script>alert(1)</script>'],
    ['inline html link', '<a href="javascript:alert(1)">x</a>'],
    ['markdown js link', '[click](javascript:alert(1))'],
    ['markdown js link, entity-encoded', '[click](jav&#x61;script:alert(1))'],
    ['markdown js link, mixed case + spaces', '[click]( JaVaScRiPt:alert(1) )'],
    ['markdown vbscript link', '[x](vbscript:msgbox(1))'],
    ['markdown data link', '[x](data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==)'],
    ['markdown image with onerror', '![a" onerror="alert(1)](https://x/y.png)'],
    ['markdown image js', '![a](javascript:alert(1))'],
    ['autolink js', '<javascript:alert(1)>'],
    ['svg', '<svg onload=alert(1)><circle /></svg>'],
    ['iframe', '<iframe src="https://evil"></iframe>'],
    ['style attr', '<p style="background:url(javascript:alert(1))">x</p>'],
    ['link title breakout', '[x](https://a.com "t\\" onmouseover=\\"alert(1)")'],
    ['html entities', '&lt;script&gt;alert(1)&lt;/script&gt; &#60;img src=x onerror=alert(1)&#62;'],
    ['code fence lang injection', '```"><img src=x onerror=alert(1)>\ncode\n```'],
  ])('neutralises %s', (_name, src) => {
    const html = renderMarkdown(src)
    assertInert(html)
    expect(html).not.toMatch(/<script/i)
  })
  it('shows escaped HTML as text', () => {
    const d = dom(renderMarkdown('<b>hi</b> &lt;i&gt;'))
    expect(d.querySelector('b')).toBeNull()
    expect(d.textContent).toContain('<b>hi</b>')
    expect(d.textContent).toContain('<i>')
  })
  it('returns an empty string for empty or non-string input', () => {
    expect(renderMarkdown('')).toBe('')
    expect(renderMarkdown(undefined as unknown as string)).toBe('')
  })
})
