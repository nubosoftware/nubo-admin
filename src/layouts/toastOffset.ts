/** vue-sonner's default distance from the viewport edge (px). */
export const TOAST_EDGE = 24

/**
 * Toaster offset for the shell (SysAid 13821): toasts sit bottom-right, so with the chat panel docked on the right
 * (wide screen, left-to-right) they move left of it instead of covering its message box and Send button. In RTL
 * the panel docks on the left and nothing moves. `undefined` = vue-sonner's default.
 */
export function toastOffset(chatDockedWidth: number, rtl: boolean): { right: number } | undefined {
  if (rtl || !(chatDockedWidth > 0)) return undefined
  return { right: chatDockedWidth + TOAST_EDGE }
}
