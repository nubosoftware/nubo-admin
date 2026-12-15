/** Copies via a hidden textarea and `execCommand('copy')` (no Clipboard API: plain http, old browsers, no focus). */
function legacyCopy(text: string): boolean {
  const ta = document.createElement('textarea')
  ta.value = text
  ta.setAttribute('readonly', '')
  ta.style.position = 'fixed'
  ta.style.opacity = '0'
  document.body.appendChild(ta)
  try {
    ta.select()
    return document.execCommand('copy')
  } finally {
    ta.remove()
  }
}

/** Clipboard API, then the `execCommand('copy')` fallback when it is missing or rejects. True when copied. */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    /* denied or unavailable: legacy path */
  }
  try {
    return legacyCopy(text)
  } catch {
    return false
  }
}
