<script setup lang="ts">
/* eslint-disable vue/no-v-html -- renderMarkdown output only (sanitised); a template comment beside the root would break attr fall-through */
import { computed } from 'vue'
import { renderMarkdown } from '@/lib/markdown'

/**
 * Safe markdown for plugin pages (plugins may not use v-html). Output of `renderMarkdown` only:
 * markdown-it with HTML off, images disabled, DOMPurify allow-list, safe links.
 */
const props = defineProps<{ text: string }>()
const html = computed(() => renderMarkdown(props.text ?? ''))
</script>

<template>
  <div
    class="ab-md"
    v-html="html"
  />
</template>

<style scoped>
.ab-md { font-size: 14px; line-height: 1.55; overflow-wrap: anywhere; }
.ab-md > :deep(:first-child) { margin-top: 0; }
.ab-md > :deep(:last-child) { margin-bottom: 0; }
.ab-md :deep(p), .ab-md :deep(ul), .ab-md :deep(ol), .ab-md :deep(pre), .ab-md :deep(table), .ab-md :deep(blockquote) { margin: 0 0 0.6em; }
.ab-md :deep(ul) { list-style: disc; padding-left: 1.4em; }
.ab-md :deep(ol) { list-style: decimal; padding-left: 1.4em; }
.ab-md :deep(h1), .ab-md :deep(h2), .ab-md :deep(h3), .ab-md :deep(h4) { font-weight: 600; margin: 0.9em 0 0.4em; line-height: 1.3; }
.ab-md :deep(h1) { font-size: 1.25em; }
.ab-md :deep(h2) { font-size: 1.12em; }
.ab-md :deep(h3), .ab-md :deep(h4) { font-size: 1em; }
.ab-md :deep(a) { color: hsl(var(--primary)); text-decoration: underline; }
.ab-md :deep(code) { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12.5px; background: hsl(var(--muted)); border-radius: 4px; padding: 0.1em 0.35em; }
.ab-md :deep(pre) { overflow-x: auto; background: hsl(var(--muted)); border-radius: 6px; padding: 0.6em 0.8em; }
.ab-md :deep(pre code) { background: none; padding: 0; }
.ab-md :deep(blockquote) { border-left: 3px solid hsl(var(--border)); padding-left: 0.8em; color: hsl(var(--muted-foreground)); }
.ab-md :deep(table) { border-collapse: collapse; display: block; overflow-x: auto; }
.ab-md :deep(th), .ab-md :deep(td) { border: 1px solid hsl(var(--border)); padding: 0.3em 0.6em; text-align: left; }
.ab-md :deep(th) { font-weight: 600; background: hsl(var(--muted)); }
</style>
