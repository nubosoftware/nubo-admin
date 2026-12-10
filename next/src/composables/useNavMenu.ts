import { computed } from 'vue'
import { buildMenu } from '@/nav/menu'
import { useDirectoryMenu } from '@/composables/useDirectoryMenu'
import { useSessionStore } from '@/stores/session'

/** The grouped sidebar menu for the current session (call once and pass it down). */
export function useNavMenu() {
  const session = useSessionStore()
  const showActiveDirectory = useDirectoryMenu()
  return computed(() => {
    const disabled = Array.isArray(window.customDisabledMenuItems) ? window.customDisabledMenuItems : []
    return buildMenu(session, { disabled, showActiveDirectory: showActiveDirectory.value })
  })
}
