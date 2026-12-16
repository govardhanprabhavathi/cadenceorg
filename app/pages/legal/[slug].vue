<script setup lang="ts">
import { useElementHover, useEventListener, usePreferredReducedMotion } from '@vueuse/core'
import { LEGAL_DATE, LEGAL_DOCS, getLegalDoc } from '~/data/legal'
import { parseLegalMarkdown } from '~/utils/legalMarkdown'

const route = useRoute()
const doc = getLegalDoc(String(route.params.slug))
if (!doc) {
  throw createError({
    statusCode: 404,
    statusMessage: 'Page not found',
    fatal: true,
  })
}

const parsed = parseLegalMarkdown(doc.source)

usePageSeo({
  ...buildLegalMeta(doc),
  schema: buildLegalSchema(doc),
})

const side = ref<HTMLElement | null>(null)
const isHovered = useElementHover(side)
const reduced = usePreferredReducedMotion()
const readingIdx = ref(-1)

const activeSection = (tops: number[], viewH: number, atBottom: boolean) =>
  tops.findLastIndex((top) => (atBottom ? top < viewH : top <= viewH / 3))

const measureScroll = () => {
  const tops = parsed.sections.map((s) => document.getElementById(s.id)?.getBoundingClientRect().top ?? Number.POSITIVE_INFINITY)
  const atBottom = window.scrollY >= document.documentElement.scrollHeight - window.innerHeight - 1
  readingIdx.value = activeSection(tops, window.innerHeight, atBottom)
}

useEventListener('scroll', measureScroll, { passive: true })
useEventListener('resize', measureScroll, { passive: true })
onMounted(measureScroll)

watch(readingIdx, (idx) => {
  const aside = side.value
  const item = aside?.querySelectorAll<HTMLElement>('.is-section')[idx]
  if (!aside || !item?.offsetParent || isHovered.value || aside.scrollHeight <= aside.clientHeight) return
  const itemTop = item.offsetTop
  if (itemTop < aside.scrollTop || itemTop + item.offsetHeight > aside.scrollTop + aside.clientHeight) {
    aside.scrollTo({
      top: itemTop - aside.clientHeight / 3,
      behavior: reduced.value === 'reduce' ? 'instant' : 'smooth',
    })
  }
})
</script>

<template>
  <main class="legal">
    <header class="legal__header">
      <span class="legal__label">Legal</span>
      <h1 class="legal__title">{{ doc.title }}</h1>
      <span class="legal__label">Effective: {{ LEGAL_DATE }}</span>
    </header>

    <div class="legal__body">
      <aside ref="side" class="legal__side">
        <nav class="legal__group" aria-label="Legal pages">
          <span class="legal__label legal__pages-label">Legal</span>
          <AppLink
            v-for="item in LEGAL_DOCS"
            :key="item.slug"
            :to="`/legal/${item.slug}`"
            :class="['legal__link', { 'is-current': item.slug === doc.slug }]"
            :aria-current="item.slug === doc.slug ? 'page' : undefined"
          >
            {{ item.slug === doc.slug ? '→ ' : '' }}{{ item.title }}
          </AppLink>
        </nav>

        <nav class="legal__group legal__toc" aria-label="On this page">
          <span class="legal__label">On this page</span>
          <AppLink
            v-for="(sec, idx) in parsed.sections"
            :key="sec.id"
            :to="`#${sec.id}`"
            :class="['legal__link is-section', { 'is-reading': idx === readingIdx }]"
            :aria-current="idx === readingIdx ? 'location' : undefined"
          >
            {{ sec.title }}
          </AppLink>
        </nav>

        <div class="legal__group">
          <span class="legal__label">Questions</span>
          <a class="legal__link is-mail" href="mailto:hello@cadence.io">hello@cadence.io</a>
        </div>
      </aside>

      <article class="legal__content">
        <div v-if="parsed.intro.length" class="legal__part">
          <LegalBlocks :blocks="parsed.intro" />
        </div>
        <section
          v-for="sec in parsed.sections"
          :id="sec.id"
          :key="sec.id"
          class="legal__part"
          :aria-labelledby="`${sec.id}-title`"
        >
          <h2 :id="`${sec.id}-title`" class="legal__heading">{{ sec.title }}</h2>
          <LegalBlocks :blocks="sec.blocks" />
        </section>
      </article>
    </div>

    <AppFooter />
  </main>
</template>

<style scoped>
.legal {
  --legal-top: 8.75rem;
  --legal-part: var(--space-52);
}

@media (width <= 1024px) {
  .legal {
    --legal-top: 8rem;
    --legal-part: var(--space-48);
  }
}

@media (width <= 640px) and (aspect-ratio <= 1) {
  .legal {
    --legal-top: 7rem;
    --legal-part: var(--space-40);
  }
}

.legal__header {
  gap: var(--space-16);
  padding: var(--legal-top) var(--layout-margin) var(--space-52);
  flex-direction: column;
  display: flex;
}

@media (width <= 1024px) {
  .legal__header {
    padding-bottom: var(--space-48);
  }
}

@media (width <= 640px) and (aspect-ratio <= 1) {
  .legal__header {
    gap: var(--space-12);
    padding-bottom: var(--space-32);
  }
}

.legal__label {
  font-size: var(--font-size-label);
  line-height: var(--leading-label);
  color: var(--fg-muted);
}

.legal__label,
.legal__title {
  font-family: var(--font-sans);
  font-weight: 500;
}

.legal__title {
  font-size: var(--font-size-h1);
  line-height: var(--leading-h1);
  color: var(--fg);
  margin: 0;
}

@media (width <= 1024px) {
  .legal__title {
    font-size: var(--font-size-tablet-h1);
  }
}

@media (width <= 640px) {
  .legal__title {
    font-size: var(--font-size-mobile-h1);
  }
}

.legal__body {
  padding: 0 var(--layout-margin) var(--space-64);
  border-top: var(--border-hairline) solid var(--hairline);
  justify-content: space-between;
  display: flex;
}

@media (width <= 1024px) {
  .legal__body {
    gap: var(--space-16);
  }
}

@media (width <= 640px) and (aspect-ratio <= 1) {
  .legal__body {
    padding-bottom: var(--space-52);
    flex-direction: column-reverse;
    justify-content: flex-end;
  }
}

.legal__side {
  --side-room: 0.25rem;
  top: calc(6.75rem - var(--side-room));
  align-self: flex-start;
  gap: var(--space-40);
  width: calc(26.5rem + var(--side-room) * 2);
  max-height: calc(100dvh - 6.75rem + var(--side-room));
  margin: calc(var(--legal-part) - var(--side-room)) calc(var(--side-room) * -1) 0;
  padding: var(--side-room) var(--side-room) var(--space-40);
  scrollbar-width: none;
  flex-direction: column;
  flex: none;
  display: flex;
  position: sticky;
  overflow-y: auto;
}

.legal__side::-webkit-scrollbar {
  display: none;
}

@media (width <= 1024px) {
  .legal__side {
    width: calc(11.25rem + var(--side-room) * 2);
  }
}

@media (width <= 640px) and (aspect-ratio <= 1) {
  .legal__side {
    width: auto;
    max-height: none;
    padding: var(--space-40) 0 0;
    align-self: auto;
    margin: 0;
    position: static;
    overflow-y: visible;
  }
}

.legal__group {
  align-items: flex-start;
  gap: var(--space-10);
  flex-direction: column;
  display: flex;
}

.legal__pages-label {
  display: none;
}

@media (width <= 640px) and (aspect-ratio <= 1) {
  .legal__pages-label {
    display: block;
  }
}

@media (width <= 1024px) {
  .legal__toc {
    display: none;
  }
}

.legal__link {
  font-family: var(--font-sans);
  font-weight: 500;
  font-size: var(--font-size-label);
  line-height: var(--leading-label);
  color: var(--fg-muted);
  text-decoration: none;
  position: relative;
}

.legal__link.is-current,
.legal__link.is-mail {
  color: var(--fg);
}

.legal__link.is-section {
  color: var(--fg-secondary);
  transition: color 0.2s;
}

.legal__link.is-reading {
  color: var(--fg);
}

.legal__link.is-reading:after {
  content: "";
  height: var(--border-hairline);
  background-image: linear-gradient(90deg, currentColor 50%, #0000 50%);
  background-size: 0.375rem 100%;
  position: absolute;
  bottom: -0.125rem;
  left: 0;
  right: 0;
}

.legal__link.is-mail {
  text-underline-position: from-font;
  text-decoration: underline;
}

.legal__link:focus-visible {
  outline: 2px solid var(--fg);
  outline-offset: 0.125rem;
}

.legal__content {
  width: 40.375rem;
}

@media (width <= 1024px) {
  .legal__content {
    flex: 1;
    width: auto;
    min-width: 0;
  }
}

.legal__part {
  gap: var(--space-16);
  padding-top: var(--legal-part);
  flex-direction: column;
  display: flex;
}

.legal__heading {
  font-family: var(--font-sans);
  font-weight: 500;
  font-size: var(--font-size-h3);
  line-height: 1;
  margin: 0 0 var(--space-20);
  color: var(--fg);
}

@media (width <= 1024px) {
  .legal__heading {
    font-size: var(--font-size-tablet-h3);
  }
}

@media (width <= 640px) {
  .legal__heading {
    font-size: var(--font-size-mobile-h3);
  }
}
</style>
