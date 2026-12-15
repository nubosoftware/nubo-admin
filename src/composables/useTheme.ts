import { computed } from 'vue'
import { useColorMode } from '@vueuse/core'

export function useTheme() {
  const mode = useColorMode({ storageKey: 'nubo-admin-theme', initialValue: 'light' })
  // `state` is the resolved mode (an 'auto' choice resolves to the system preference).
  const isDark = computed(() => mode.state.value === 'dark')
  function toggle() {
    mode.value = isDark.value ? 'light' : 'dark'
  }
  return { mode, isDark, toggle }
}
