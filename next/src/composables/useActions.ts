import { reactive } from 'vue'
import { pageDialogOpen } from '@/lib/dialogStack'

export interface ActionOption {
  id: string
  label: string
  variant?: 'default' | 'destructive' | 'outline' | 'secondary'
}
export interface ActionOptions {
  title: string
  description?: string
  actions: ActionOption[]
}

interface ActionState {
  open: boolean
  /** Opened over another (page) dialog: no second dim layer. */
  stacked: boolean
  options: ActionOptions
  resolve: ((v: string | null) => void) | null
}

export const actionState = reactive<ActionState>({ open: false, stacked: false, options: { title: '', actions: [] }, resolve: null })

export function settleAction(id: string | null) {
  const resolve = actionState.resolve
  actionState.resolve = null
  actionState.open = false
  resolve?.(id)
}

/** Multi-button confirm (3-4 choices). Resolves the chosen action id, or null when dismissed. */
export function useActions() {
  return (options: ActionOptions): Promise<string | null> => {
    settleAction(null)
    actionState.options = options
    actionState.stacked = pageDialogOpen()
    actionState.open = true
    return new Promise<string | null>((resolve) => {
      actionState.resolve = resolve
    })
  }
}
