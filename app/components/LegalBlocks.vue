<script setup lang="ts">
import type { LegalBlock } from '~/utils/legalMarkdown'

defineProps<{
  blocks: LegalBlock[]
}>()
</script>

<template>
  <template v-for="(block, idx) in blocks" :key="idx">
    <p v-if="block.kind === 'p'" :class="['legal-blocks__p', { 'is-strong': block.strong }]">
      <LegalText :inline="block.inline" />
    </p>

    <component
      :is="block.kind"
      v-else-if="block.kind === 'ul' || block.kind === 'ol'"
      class="legal-blocks__list"
    >
      <li v-for="(item, liIdx) in block.items" :key="liIdx" class="legal-blocks__item">
        <span class="legal-blocks__text">
          <LegalText :inline="item" />
        </span>
      </li>
    </component>

    <div v-else-if="block.kind === 'table'" class="legal-blocks__table" role="table">
      <div class="legal-blocks__row is-head" role="row">
        <span
          v-for="(headRuns, ci) in block.head"
          :key="ci"
          class="legal-blocks__head"
          :role="headRuns[0]?.text.trim() ? 'columnheader' : 'cell'"
          :style="{ '--grow': block.cols[ci] }"
        >
          <LegalText :inline="headRuns" />
        </span>
      </div>

      <div v-for="(row, ri) in block.rows" :key="ri" class="legal-blocks__row" role="row">
        <span
          v-for="(cellRuns, ci) in row"
          :key="ci"
          :class="['legal-blocks__cell', { 'is-first': ci === 0 }]"
          role="cell"
          :style="{ '--grow': block.cols[ci] }"
        >
          <span v-if="ci > 0 && block.head[ci]?.[0]?.text.trim()" class="legal-blocks__label">
            {{ block.head[ci]![0]!.text }}:
          </span>
          <LegalText :inline="cellRuns" />
        </span>
      </div>
    </div>
  </template>
</template>

<style scoped>
.legal-blocks__p {
  font-family: var(--font-sans);
  font-weight: 500;
  font-size: var(--font-size-body);
  line-height: var(--leading-body);
  color: var(--fg);
  margin: 0;
}

@media (width <= 640px) {
  .legal-blocks__p {
    font-size: var(--font-size-mobile-body);
  }
}

.legal-blocks__p.is-strong {
  font-weight: 600;
}

.legal-blocks__list {
  gap: var(--space-8);
  counter-reset: legal-item;
  flex-direction: column;
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
}

.legal-blocks__item {
  gap: var(--space-12);
  font-family: var(--font-sans);
  font-weight: 500;
  font-size: var(--font-size-body);
  line-height: var(--leading-body);
  color: var(--fg);
  counter-increment: legal-item;
  display: flex;
}

@media (width <= 640px) {
  .legal-blocks__item {
    font-size: var(--font-size-mobile-body);
  }
}

.legal-blocks__item:before {
  content: "–";
  content: "–" / "";
  color: var(--fg-muted);
  flex: none;
}

ol > .legal-blocks__item:before {
  content: counter(legal-item) ".";
  font-variant-numeric: tabular-nums;
  min-width: 1.1em;
}

.legal-blocks__text {
  min-width: 0;
}

.legal-blocks__table {
  flex-direction: column;
  display: flex;
}

.legal-blocks__row {
  gap: var(--space-16);
  padding: var(--space-14) 0;
  border-top: var(--border-hairline) solid var(--hairline);
  display: flex;
}

.legal-blocks__row.is-head {
  padding: var(--space-10) 0;
}

@media (width <= 640px) and (aspect-ratio <= 1) {
  .legal-blocks__row {
    gap: var(--space-4);
    flex-direction: column;
  }
  .legal-blocks__row.is-head {
    display: none;
  }
}

.legal-blocks__head {
  font-size: var(--font-size-label);
  line-height: var(--leading-label);
  flex: var(--grow) 1 0;
  color: var(--fg-muted);
}

.legal-blocks__cell,
.legal-blocks__head {
  font-family: var(--font-sans);
  font-weight: 500;
}

.legal-blocks__cell {
  font-size: var(--font-size-body);
  line-height: var(--leading-body);
  flex: var(--grow) 1 0;
  min-width: 0;
  color: var(--fg);
}

@media (width <= 640px) {
  .legal-blocks__cell {
    font-size: var(--font-size-mobile-body);
  }
}

@media (width <= 640px) and (aspect-ratio <= 1) {
  .legal-blocks__cell {
    flex: none;
  }
  .legal-blocks__cell:not(.is-first) {
    font-weight: 600;
  }
}

.legal-blocks__label {
  display: none;
}

@media (width <= 640px) and (aspect-ratio <= 1) {
  .legal-blocks__label {
    display: inline;
  }
}
</style>
