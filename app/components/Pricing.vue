<script setup lang="ts">
import { usePreferredReducedMotion } from '@vueuse/core'
import { PRICING_PLANS, type PricingPlan } from '~/data/pricing'
import { ensureGsap } from '~/utils/gsapSetup'

const BILLING_OPTIONS = [
  { label: 'Monthly' },
  { label: 'Yearly', badge: '−33%' },
]

const PILL_TIMING = {
  lead: { duration: 0.34, ease: 'power3.inOut' },
  trail: { duration: 0.4, ease: 'power3.inOut', delay: 0.1 },
}

const { gsap } = ensureGsap()
const { appUrl } = useRuntimeConfig().public
const reduced = usePreferredReducedMotion()
const { track } = useAnalytics()

const root = ref<HTMLElement | null>(null)
const billingIdx = ref(0)
const edges = ref<[number, number]>([0, 0])
const animEdges = { left: 0, right: 0 }
let activeTweens: gsap.core.Tween[] = []

const syncEdges = () => {
  edges.value = [animEdges.left, animEdges.right]
}

const planHref = (plan: PricingPlan) => {
  if (plan.opens === 'signin') return `${appUrl}/?signin`
  if (plan.opens === 'upgrade') return `${appUrl}/?upgrade=${billingIdx.value ? 'year' : 'month'}`
  return appUrl
}

const pickBilling = (next: number) => {
  if (next === billingIdx.value) return
  const forward = next > billingIdx.value
  billingIdx.value = next
  track('switch_billing', { billing: next ? 'year' : 'month' })
  for (const tw of activeTweens) tw.kill()
  if (reduced.value === 'reduce') {
    animEdges.left = animEdges.right = next
    syncEdges()
    return
  }
  const [firstKey, secondKey]: ['right' | 'left', 'left' | 'right'] = forward ? ['right', 'left'] : ['left', 'right']
  activeTweens = [
    gsap.to(animEdges, { [firstKey]: next, ...PILL_TIMING.lead, onUpdate: syncEdges }),
    gsap.to(animEdges, { [secondKey]: next, ...PILL_TIMING.trail, onUpdate: syncEdges }),
  ]
}

onBeforeUnmount(() => {
  for (const tw of activeTweens) tw.kill()
})
</script>

<template>
  <section id="pricing" ref="root" class="pricing" aria-labelledby="pricing-title">
    <div class="pricing__header">
      <div class="pricing__heading">
        <h2 id="pricing-title" class="pricing__title">
          Explore the full studio before creating an account
        </h2>
        <p class="pricing__lead">
          No card upfront. Craft a reel first, and upgrade only when you need scale.
        </p>
      </div>
      <AppSwitch
        :options="BILLING_OPTIONS"
        :edges="edges"
        name="Billing period"
        :picked="billingIdx"
        @pick="pickBilling"
      />
    </div>

    <ul class="pricing__plans">
      <li
        v-for="plan in PRICING_PLANS"
        :key="plan.name"
        :class="['pricing__plan', { 'is-pro': plan.pro }]"
      >
        <div class="pricing__body">
          <div class="pricing__top">
            <span class="pricing__name">{{ plan.name }}</span>
            <h3 class="pricing__claim">{{ plan.title }}</h3>
          </div>

          <div class="pricing__price">
            <div class="pricing__amount">
              <PriceRoll class="pricing__figure" :value="plan.price[billingIdx]!" />
              <span v-if="plan.pro" class="pricing__per">/ month</span>
            </div>
            <TextRoll class="pricing__note" :text="plan.note[billingIdx]!" />
          </div>

          <ul class="pricing__features">
            <li v-for="feat in plan.features" :key="feat" class="pricing__feature">{{ feat }}</li>
          </ul>
        </div>

        <AppButton
          class="pricing__action"
          :kind="plan.pro ? 'primary' : 'secondary'"
          size="l"
          :to="planHref(plan)"
        >
          {{ plan.action }}
        </AppButton>
      </li>
    </ul>

    <p class="pricing__fine">
      USD pricing. Applicable taxes calculated at checkout by our Merchant of Record.
      <NuxtLink to="/legal/refunds" class="pricing__refund">Full 14-day refund on new subscriptions</NuxtLink>.
    </p>
  </section>
</template>

<style scoped>
.pricing {
  padding: 2rem var(--layout-margin) 4rem;
  position: relative;
}

.pricing,
.pricing__header {
  flex-direction: column;
  align-items: center;
  gap: 2.25rem;
  display: flex;
}

.pricing__header {
  width: min(54.9375rem, 100%);
}

.pricing__heading {
  flex-direction: column;
  align-items: center;
  gap: 2.5rem;
  display: flex;
}

.pricing__title {
  font-family: var(--font-sans);
  font-weight: 500;
  font-size: var(--font-size-h1);
  line-height: var(--leading-h1);
}

@media (width <= 1024px) {
  .pricing__title {
    font-size: var(--font-size-tablet-h1);
  }
}

@media (width <= 640px) {
  .pricing__title {
    font-size: var(--font-size-mobile-h1);
  }
}

.pricing__lead,
.pricing__title {
  color: var(--fg);
  text-align: center;
  margin: 0;
}

.pricing__lead {
  font-family: var(--font-sans);
  font-weight: 600;
  font-size: var(--font-size-paragraph);
  line-height: var(--leading-paragraph);
  width: 18.75rem;
}

.pricing__plans {
  grid-template-columns: repeat(3, 1fr);
  gap: 1.25rem;
  width: 100%;
  margin: 0;
  padding: 0;
  list-style: none;
  display: grid;
}

@media (width <= 1024px) {
  .pricing__plans {
    grid-template-columns: 1fr;
  }
}

.pricing__plan {
  border: 1px solid var(--hairline);
  border-radius: var(--radius-xl);
  background: var(--on-fg);
  flex-direction: column;
  justify-content: space-between;
  gap: 2.25rem;
  min-height: 41.8125rem;
  padding: 1.75rem;
  display: flex;
}

.pricing__plan.is-pro {
  border: 1.5px solid var(--fg);
}

@media (width <= 1024px) {
  .pricing__plan {
    min-height: 0;
  }
}

.pricing__body {
  gap: 1.75rem;
}

.pricing__body,
.pricing__top {
  flex-direction: column;
  display: flex;
}

.pricing__top {
  gap: 1rem;
}

.pricing__name {
  font-size: var(--font-size-label);
  line-height: var(--leading-label);
  color: var(--fg);
}

.pricing__claim,
.pricing__name {
  font-family: var(--font-sans);
  font-weight: 500;
}

.pricing__claim {
  font-size: var(--font-size-h2);
  line-height: 1;
  min-height: 2em;
  color: var(--fg);
  margin: 0;
}

@media (width <= 1024px) {
  .pricing__claim {
    font-size: var(--font-size-tablet-h2);
    min-height: 0;
  }
}

@media (width <= 640px) {
  .pricing__claim {
    font-size: var(--font-size-mobile-h2);
  }
}

.pricing__price {
  flex-direction: column;
  gap: 0.5rem;
  display: flex;
}

.pricing__amount {
  color: var(--fg);
  align-items: baseline;
  gap: 0.625rem;
  display: flex;
}

.pricing__figure {
  font-family: var(--font-sans);
  font-weight: 500;
  font-size: var(--font-size-h1);
  line-height: 1;
}

@media (width <= 1024px) {
  .pricing__figure {
    font-size: var(--font-size-tablet-h1);
  }
}

@media (width <= 640px) {
  .pricing__figure {
    font-size: var(--font-size-mobile-h1);
  }
}

.pricing__per {
  font-size: var(--font-size-paragraph);
}

.pricing__note,
.pricing__per {
  font-family: var(--font-sans);
  font-weight: 500;
  line-height: var(--leading-label);
  color: var(--fg-muted);
}

.pricing__note {
  font-size: var(--font-size-label);
}

.pricing__features {
  border-bottom: 1px solid var(--hairline);
  margin: 0;
  padding: 0;
  list-style: none;
}

.pricing__action {
  align-self: flex-start;
}

.pricing__fine {
  font-family: var(--font-sans);
  font-weight: 500;
  font-size: var(--font-size-label);
  line-height: var(--leading-label);
  width: min(40rem, 100%);
  color: var(--fg-muted);
  text-align: center;
  margin: 0;
}

.pricing__refund {
  color: var(--fg);
  text-underline-position: from-font;
  text-decoration: underline;
}

.pricing__refund:focus-visible {
  outline: 2px solid var(--fg);
  outline-offset: 0.125rem;
}

.pricing__feature {
  font-family: var(--font-sans);
  font-weight: 600;
  font-size: var(--font-size-paragraph);
  line-height: var(--leading-paragraph);
  border-top: 1px solid var(--hairline);
  height: 2.75rem;
  color: var(--fg);
  align-items: center;
  display: flex;
}
</style>
