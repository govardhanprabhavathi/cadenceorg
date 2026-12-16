<script setup lang="ts">
import { toInternalLegalHref, type InlineRun } from '~/utils/legalMarkdown'

defineProps<{
  inline: InlineRun[]
}>()

const isInternal = (href: string) => toInternalLegalHref(href).startsWith('/')
</script>

<template>
  <template v-for="(run, idx) in inline" :key="idx">
    <AppLink v-if="run.href && isInternal(run.href)" :to="toInternalLegalHref(run.href)" class="legal-text__link">
      {{ run.text }}
    </AppLink>
    <a
      v-else-if="run.href"
      :href="run.href"
      class="legal-text__link"
      target="_blank"
      rel="noopener"
    >{{ run.text }}</a>
    <strong v-else-if="run.strong" class="legal-text__strong">{{ run.text }}</strong>
    <template v-else>{{ run.text }}</template>
  </template>
</template>

<style scoped>
.legal-text__strong {
  font-weight: 600;
}

.legal-text__link {
  color: inherit;
  text-underline-position: from-font;
  text-decoration: underline;
}

.legal-text__link:focus-visible {
  outline: 2px solid var(--fg);
  outline-offset: 0.125rem;
}
</style>
