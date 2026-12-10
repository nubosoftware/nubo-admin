import { toast } from 'vue-sonner'

export interface StickyToastOptions {
  title: string
  description?: string
  tone: 'success' | 'error'
}

/** A toast that stays until the user closes it (for long operations whose result must not be missed). */
export function stickyToast({ title, description, tone }: StickyToastOptions) {
  const opts = { description, duration: Infinity, closeButton: true }
  return tone === 'error' ? toast.error(title, opts) : toast.success(title, opts)
}
