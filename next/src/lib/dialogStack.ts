/**
 * Confirm/action dialogs (kit, `data-kit-dialog`) always render above page dialogs (z-[60] vs z-50). When one opens
 * while a page dialog is already open, its overlay is transparent so the page keeps a single dim layer.
 */
export const KIT_DIALOG_Z = 'z-[60]'

export function pageDialogOpen(): boolean {
  if (typeof document === 'undefined') return false
  return !!document.querySelector(
    '[role="dialog"][data-state="open"]:not([data-kit-dialog]), [role="alertdialog"][data-state="open"]:not([data-kit-dialog])',
  )
}

export const kitOverlayClass = (stacked: boolean) => (stacked ? `${KIT_DIALOG_Z} bg-transparent` : KIT_DIALOG_Z)
