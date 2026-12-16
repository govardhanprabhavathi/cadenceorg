<script setup lang="ts">
import { usePreferredReducedMotion } from '@vueuse/core'
import { ensureGsap } from '~/utils/gsapSetup'
import { skewEase } from '~/utils/spring'

const props = withDefaults(
  defineProps<{
    value: number
    prefix?: string
  }>(),
  {
    prefix: '$',
  }
)

const ANIM = { duration: 1.1, ease: skewEase(0.5) }
const { gsap } = ensureGsap()
const reduced = usePreferredReducedMotion()

const shown = ref(props.value)
const range = ref<[number, number]>([props.value, props.value])
let activeTween: gsap.core.Tween | null = null

watch(
  () => props.value,
  (target) => {
    activeTween?.kill()
    range.value = [Math.min(shown.value, target), Math.max(shown.value, target)]
    if (reduced.value === 'reduce') {
      shown.value = target
      return
    }
    const proxy = { v: shown.value }
    activeTween = gsap.to(proxy, {
      v: target,
      ...ANIM,
      onUpdate: () => {
        shown.value = proxy.v
      },
    })
  }
)

onBeforeUnmount(() => activeTween?.kill())

const digitsCount = (n: number) => String(Math.round(Math.abs(n))).length

const figures = computed(() => {
  const val = Math.max(0, shown.value)
  const bounded = Math.min(range.value[1], Math.max(range.value[0], val))
  const totalDigits = Math.max(digitsCount(bounded), digitsCount(props.value))
  return Array.from({ length: totalDigits }, (_, idx) => {
    const place = totalDigits - 1 - idx
    const cur = place === 0 ? val : bounded
    const stepVal = cur / 10 ** place
    const carry = place === 0 ? stepVal % 1 : Math.max(0, ((cur / 10 ** (place - 1)) % 10) - 9)
    return {
      at: (Math.floor(stepVal) % 10) + carry,
      seen: place === 0 || cur >= 10 ** place - 1,
    }
  })
})
</script>

<template>
  <span class="price-roll">
    <span class="sr-only">{{ prefix }}{{ value }}</span>
    <span class="price-roll__prefix" aria-hidden="true">{{ prefix }}</span>
    <span
      v-for="(fig, idx) in figures"
      :key="idx"
      :class="['price-roll__figure', { 'is-gone': !fig.seen }]"
      aria-hidden="true"
    >
      <span class="price-roll__strip" :style="{ transform: `translateY(${(-fig.at).toFixed(4)}em)` }">
        <span v-for="n in 11" :key="n" class="price-roll__digit">{{ (n - 1) % 10 }}</span>
      </span>
    </span>
  </span>
</template>

<style scoped>
.price-roll {
  font-variant-numeric: tabular-nums;
  align-items: flex-start;
  line-height: 1;
  display: inline-flex;
}

.price-roll__prefix {
  height: 1em;
}

.price-roll__figure {
  height: 1em;
  line-height: 1;
  display: inline-block;
  overflow: hidden;
  -webkit-mask-image: linear-gradient(#0000, #000 12% 88%, #0000);
  mask-image: linear-gradient(#0000, #000 12% 88%, #0000);
}

.price-roll__figure.is-gone {
  width: 0;
}

.price-roll__strip {
  flex-direction: column;
  display: flex;
}

.price-roll__digit {
  height: 1em;
}
</style>
