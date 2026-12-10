import { reactive } from 'vue'

export interface ConfirmOptions {
  title: string
  description?: string
  confirmText?: string
  destructive?: boolean
}

interface ConfirmState {
  open: boolean
  options: ConfirmOptions
  resolve: ((v: boolean) => void) | null
}

export const confirmState = reactive<ConfirmState>({
  open: false,
  options: { title: '' },
  resolve: null,
})

export function settleConfirm(value: boolean) {
  const resolve = confirmState.resolve
  confirmState.resolve = null
  confirmState.open = false
  resolve?.(value)
}

export function useConfirm() {
  return (options: ConfirmOptions): Promise<boolean> => {
    // A pending confirm is superseded: resolve it as cancelled.
    settleConfirm(false)
    confirmState.options = options
    confirmState.open = true
    return new Promise<boolean>((resolve) => {
      confirmState.resolve = resolve
    })
  }
}
