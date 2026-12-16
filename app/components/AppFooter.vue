<script setup lang="ts">
import { LEGAL_DOCS } from '~/data/legal'

defineProps<{
  hint?: boolean
}>()

const PRODUCT_LINKS = [
  { label: 'Scenes', to: '/#library' },
  { label: 'Workflow', to: '/#how-it-works' },
  { label: 'MCP', to: '/#mcp' },
  { label: 'Plans', to: '/#pricing' },
  { label: 'Start', to: '/#contact' },
]

const SOCIAL_LINKS = [
  { label: 'X / Twitter', to: 'https://x.com/cadencestudio' },
  { label: 'Instagram', to: 'https://www.instagram.com/cadencestudio/' },
]

const legalLinks = LEGAL_DOCS.map((doc) => ({
  label: doc.short,
  to: `/legal/${doc.slug}`,
}))

const route = useRoute()
const consent = useConsent()
</script>

<template>
  <footer class="app-footer">
    <div class="app-footer__top">
      <div class="app-footer__brand">
        <p class="app-footer__line">Spatial motion<br>built for clarity</p>
        <AppLink class="app-footer__mail" motion="line" to="mailto:hello@cadence.io">
          hello@cadence.io
        </AppLink>
      </div>

      <nav class="app-footer__links" aria-label="Footer">
        <div class="app-footer__pages">
          <div class="app-footer__column">
            <span class="app-footer__title">Product</span>
            <AppLink v-for="item in PRODUCT_LINKS" :key="item.label" class="app-footer__link" :to="item.to">
              {{ item.label }}
            </AppLink>
          </div>

          <div class="app-footer__column">
            <span class="app-footer__title">Socials</span>
            <AppLink
              v-for="item in SOCIAL_LINKS"
              :key="item.label"
              class="app-footer__link"
              :to="item.to"
              target="_blank"
              rel="noopener noreferrer"
            >
              {{ item.label }}
            </AppLink>
          </div>
        </div>

        <div class="app-footer__column">
          <span class="app-footer__title">Legal</span>
          <div class="app-footer__legal">
            <AppLink
              v-for="item in legalLinks"
              :key="item.label"
              :class="['app-footer__link', { 'is-current': route.path === item.to }]"
              :to="item.to"
            >
              {{ item.label }}
            </AppLink>
            <AppLink class="app-footer__link" @click="consent.show('details')">Cookie settings</AppLink>
          </div>
        </div>
      </nav>
    </div>

    <div class="app-footer__sign">
      <div class="app-footer__lockup">
        <LogoCarousel class="app-footer__mark" />
        <svg
          class="app-footer__wordmark"
          viewBox="0 0 168 48"
          width="952"
          height="228"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          role="img"
          aria-label="cadence"
        >
          <text
            x="0"
            y="38"
            fill="currentColor"
            font-family="var(--font-sans)"
            font-weight="600"
            font-size="47"
            letter-spacing="-0.035em"
          >cadence</text>
        </svg>
      </div>

      <div class="app-footer__bottom">
        <span class="app-footer__small">© 2026 cadence</span>
        <span v-if="hint" class="app-footer__hint">Keep scrolling to launch cadence ↓</span>
        <span class="app-footer__credit">
          developed by
          <NuxtLink class="app-footer__studio" to="/#contact">Cadence Studio</NuxtLink>
        </span>
      </div>
    </div>
  </footer>
</template>

<style scoped>
.app-footer {
  z-index: 2;
  gap: var(--space-64);
  padding: var(--space-64) var(--layout-margin) var(--space-32);
  background: var(--inverse-bg);
  color: var(--inverse-fg);
  flex-direction: column;
  display: flex;
  position: relative;
}

@media (width <= 1024px) {
  .app-footer {
    padding-top: var(--space-48);
  }
}

@media (width <= 640px) and (aspect-ratio <= 1) {
  .app-footer {
    gap: var(--space-48);
  }
}

.app-footer__top {
  gap: var(--space-20);
  padding-bottom: var(--space-32);
  display: flex;
}

@media (width <= 1024px) {
  .app-footer__top {
    gap: var(--space-48);
    flex-direction: column;
    padding-bottom: 0;
  }
}

@media (width <= 640px) and (aspect-ratio <= 1) {
  .app-footer__top {
    gap: var(--space-40);
  }
}

.app-footer__brand {
  align-items: flex-start;
  gap: var(--space-20);
  flex-direction: column;
  flex: 1;
  display: flex;
}

@media (width <= 640px) and (aspect-ratio <= 1) {
  .app-footer__brand {
    gap: var(--space-16);
  }
}

.app-footer__line {
  font-family: var(--font-sans);
  font-weight: 500;
  font-size: var(--font-size-h2);
  line-height: 1;
  white-space: nowrap;
  margin: 0;
}

@media (width <= 1024px) {
  .app-footer__line {
    font-size: var(--font-size-tablet-h2);
  }
}

@media (width <= 640px) {
  .app-footer__line {
    font-size: var(--font-size-mobile-h2);
  }
}

.app-footer__mail {
  font-family: var(--font-sans);
  font-weight: 500;
  font-size: var(--font-size-paragraph);
  line-height: var(--leading-label);
  color: var(--inverse-fg);
}

.app-footer__links {
  gap: var(--space-20);
  padding-top: var(--space-8);
  flex: 1;
  display: flex;
}

@media (width <= 1024px) {
  .app-footer__links {
    gap: var(--space-16);
    padding-top: 0;
  }
}

@media (width <= 640px) and (aspect-ratio <= 1) {
  .app-footer__links {
    gap: var(--space-32);
    flex-direction: column;
  }
}

.app-footer__pages {
  display: contents;
}

@media (width <= 1024px) {
  .app-footer__pages {
    gap: var(--space-16);
    flex: 1;
    display: flex;
  }
}

@media (width <= 640px) and (aspect-ratio <= 1) {
  .app-footer__pages {
    gap: var(--space-12);
  }
}

.app-footer__column {
  align-items: flex-start;
  gap: var(--space-10);
  flex-direction: column;
  flex: 1;
  min-width: 0;
  display: flex;
}

@media (width <= 1024px) {
  .app-footer__column {
    gap: var(--space-14);
  }
}

.app-footer__title {
  font-size: var(--font-size-label);
  color: var(--inverse-muted);
}

.app-footer__link,
.app-footer__title {
  font-family: var(--font-sans);
  font-weight: 500;
  line-height: var(--leading-label);
}

.app-footer__link {
  font-size: var(--font-size-paragraph);
  color: var(--inverse-fg);
  position: relative;
}

.app-footer__link.is-current:after {
  content: "";
  height: var(--border-hairline);
  background-image: linear-gradient(90deg, currentColor 50%, #0000 50%);
  background-size: 0.375rem 100%;
  position: absolute;
  bottom: -0.125rem;
  left: 0;
  right: 0;
}

.app-footer__legal {
  align-items: flex-start;
  gap: var(--space-10);
  flex-direction: column;
  display: flex;
}

@media (width <= 1024px) {
  .app-footer__legal {
    justify-items: start;
    gap: var(--space-14) var(--space-16);
    grid-template-rows: repeat(4, auto);
    grid-template-columns: 1fr 1fr;
    grid-auto-flow: column;
    width: 100%;
    display: grid;
  }
}

@media (width <= 640px) and (aspect-ratio <= 1) {
  .app-footer__legal {
    -moz-column-gap: var(--space-12);
    column-gap: var(--space-12);
  }
}

.app-footer__sign {
  gap: var(--space-40);
  flex-direction: column;
  display: flex;
}

@media (width <= 1024px) {
  .app-footer__sign {
    gap: var(--space-32);
  }
}

@media (width <= 640px) and (aspect-ratio <= 1) {
  .app-footer__sign {
    gap: var(--space-20);
  }
}

.app-footer__lockup {
  -moz-column-gap: 4.81227%;
  align-items: center;
  column-gap: 4.81227%;
  display: flex;
}

.app-footer__mark {
  flex-shrink: 0;
  width: 22.6354%;
}

.app-footer__wordmark {
  flex-shrink: 0;
  width: 72.5524%;
  height: auto;
}

.app-footer__bottom {
  justify-content: space-between;
  gap: var(--space-16);
  white-space: nowrap;
  display: flex;
}

.app-footer__small {
  color: var(--inverse-muted);
}

.app-footer__credit,
.app-footer__small {
  font-family: var(--font-sans);
  font-weight: 500;
  font-size: var(--font-size-label);
  line-height: var(--leading-label);
  flex: 1 0 0;
}

.app-footer__credit {
  text-align: right;
  color: var(--inverse-fg);
}

.app-footer__hint {
  font-family: var(--font-sans);
  font-weight: 500;
  font-size: var(--font-size-label);
  line-height: var(--leading-label);
  color: var(--inverse-muted);
  display: none;
}

@media (width >= 1100px) and (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference) {
  .app-footer__hint {
    display: block;
  }
}

.app-footer__studio {
  color: inherit;
  text-underline-position: from-font;
  text-decoration: underline;
}
</style>
