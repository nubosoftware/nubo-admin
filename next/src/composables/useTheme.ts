import { computed } from 'vue'
import { useColorMode } from '@vueuse/core'

export function useTheme() {
  const mode = useColorMode({ storageKey: 'nubo-admin-theme', initialValue: 'light' })
  const isDark = computed(() => mode.value === 'dark')
  function toggle() {
    mode.value = isDark.value ? 'light' : 'dark'
  }
  return { mode, isDark, toggle }
}
