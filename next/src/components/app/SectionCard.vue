<script setup lang="ts">
// A titled card for one section of a page: header (title, optional description, actions on the right), body, and an
// optional footer bar (form buttons). tone="danger" tints the border for destructive sections (e.g. Storage resets).
defineProps<{ title: string; description?: string; tone?: 'default' | 'danger'; dataTest?: string }>()
</script>

<template>
  <section
    class="flex min-w-0 flex-col rounded-xl border bg-card text-card-foreground"
    :class="tone === 'danger' ? 'border-destructive/35' : ''"
    :data-test="dataTest"
  >
    <header class="flex items-start justify-between gap-3 px-5 pt-4 pb-1">
      <div class="min-w-0">
        <h2 class="text-[15px] font-semibold leading-6">
          {{ title }}
        </h2>
        <p
          v-if="description"
          class="text-[12.5px] text-muted-foreground"
        >
          {{ description }}
        </p>
      </div>
      <div
        v-if="$slots.actions"
        class="flex shrink-0 items-center gap-2"
      >
        <slot name="actions" />
      </div>
    </header>
    <div class="flex-1 px-5 pt-3 pb-5">
      <slot />
    </div>
    <footer
      v-if="$slots.footer"
      class="flex justify-end gap-2 rounded-b-xl border-t bg-muted/40 px-5 py-3"
    >
      <slot name="footer" />
    </footer>
  </section>
</template>
