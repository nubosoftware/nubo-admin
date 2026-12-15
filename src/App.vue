<script setup lang="ts">
import { watch } from 'vue'
import { RouterView, useRoute } from 'vue-router'
import { useLoginWatch } from '@/composables/useLoginWatch'
import { useSessionStore } from '@/stores/session'
import AppShell from '@/layouts/AppShell.vue'
import GlobalOverlays from '@/layouts/GlobalOverlays.vue'

const route = useRoute()
const session = useSessionStore()
const loginWatch = useLoginWatch()

// (Re)start the 10 s login watch whenever a login token appears (e.g. after the Login page), stop it when it is gone.
// A session restored from storage at boot is checked at once: its stored `activePlugins` may be stale (a plugin
// activated since, then "Reload" on the Plugins page), and plugin menus/pages follow that list (SysAid 13821 M5).
watch(
  () => (session.isAuthenticated ? session.adminLoginToken : ''),
  (token, previous) => (token ? loginWatch.start(token, previous === undefined) : loginWatch.stop()),
  { immediate: true },
)
</script>

<template>
  <template v-if="route.name === 'Login'">
    <RouterView />
    <GlobalOverlays />
  </template>
  <AppShell v-else>
    <RouterView />
  </AppShell>
</template>
