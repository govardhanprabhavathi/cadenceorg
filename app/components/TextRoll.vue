<script setup lang="ts">
import { usePreferredReducedMotion } from '@vueuse/core'
import { ensureGsap } from '~/utils/gsapSetup'
import { applyKerningCompensation, measureCharPositions } from '~/utils/kerning'

const props = defineProps<{
  text: string
}>()

interface RowEntry {
  id: number
  text: string
  state: 'rest' | 'coming' | 'up' | 'down'
  from: 'above' | 'below'
}

const TIMING = {
  stagger: 0.025,
  come: { duration: 0.7, ease: 'back.out(1.7)' },
  go: { duration: 0.45, ease: 'power3.out' },
  away: 135,
  stretch: 1.3,
  font: 1.5,
}

const { gsap } = ensureGsap()
const reduced = usePreferredReducedMotion()
const box = ref<HTMLElement | null>(null)
let nextRowId = 0

const rows = ref<RowEntry[]>([
  { id: nextRowId++, text: props.text, state: 'rest', from: 'below' },
])

const segmentRow = (text: string) => Array.from(new Intl.Segmenter().segment(text), (s) => s.segment)
const queryRowChars = (id: number) =>
  Array.from(box.value?.querySelectorAll<HTMLElement>(`[data-row="${id}"] .text-roll__char`) ?? [])

const applyRowKerning = (entry: RowEntry) => {
  const rowEl = box.value?.querySelector<HTMLElement>(`[data-row="${entry.id}"]`)
  if (!rowEl) return
  const probe = document.createElement('span')
  probe.textContent = entry.text
  probe.style.cssText = 'position:absolute;visibility:hidden;white-space:pre'
  rowEl.append(probe)
  applyKerningCompensation(queryRowChars(entry.id), measureCharPositions(probe))
  probe.remove()
}

const animateChars = (
  entry: RowEntry,
  chars: HTMLElement[],
  vars: gsap.TweenVars,
  stagger: number
) =>
  gsap.to(chars, {
    ...vars,
    ...(entry.state === 'coming' ? TIMING.come : TIMING.go),
    stagger,
    overwrite: true,
    onComplete: () => {
      if (entry.state === 'coming') entry.state = 'rest'
      else rows.value = rows.value.filter((item) => item !== entry)
    },
  })

watch(
  () => props.text,
  async (nextText) => {
    if (reduced.value === 'reduce') {
      rows.value = [{ id: nextRowId++, text: nextText, state: 'rest', from: 'below' }]
      await nextTick()
      applyRowKerning(rows.value[0]!)
      return
    }

    const existing = rows.value.find((item) => item.text === nextText)
    for (const item of rows.value) {
      if (item === existing || (item.state !== 'rest' && item.state !== 'coming')) continue
      const fromRest = item.state === 'rest'
      item.state = fromRest || item.from === 'above' ? 'up' : 'down'
      const goingUp = item.state === 'up'
      const chars = queryRowChars(item.id)
      gsap.set(chars, { transformOrigin: goingUp ? '50% 100%' : '50% 0%' })
      animateChars(
        item,
        chars,
        { yPercent: goingUp ? -TIMING.away : TIMING.away, scaleY: TIMING.stretch },
        fromRest ? TIMING.stagger : 0
      )
    }

    if (existing) {
      existing.from = existing.state === 'up' ? 'above' : 'below'
      existing.state = 'coming'
      animateChars(existing, queryRowChars(existing.id), { yPercent: 0, scaleY: 1 }, 0)
      return
    }

    const created: RowEntry = { id: nextRowId++, text: nextText, state: 'coming', from: 'below' }
    rows.value = [...rows.value, created]
    await nextTick()
    applyRowKerning(created)
    const chars = queryRowChars(created.id)
    gsap.set(chars, { yPercent: TIMING.away, scaleY: TIMING.stretch, transformOrigin: '50% 0%' })
    animateChars(created, chars, { yPercent: 0, scaleY: 1 }, TIMING.stagger)
  }
)

onMounted(async () => {
  await Promise.race([
    document.fonts?.ready ?? Promise.resolve(),
    new Promise<void>((resolve) => setTimeout(resolve, TIMING.font * 1000)),
  ])
  for (const item of rows.value) applyRowKerning(item)
})

onBeforeUnmount(() => {
  gsap.killTweensOf(box.value?.querySelectorAll('.text-roll__char') ?? [])
})
</script>

<template>
  <span ref="box" class="text-roll">
    <span class="sr-only">{{ text }}</span>
    <span v-for="entry in rows" :key="entry.id" class="text-roll__line" :data-row="entry.id" aria-hidden="true">
      <template v-for="(seg, idx) in segmentRow(entry.text)" :key="idx">
        <span v-if="seg.trim()" class="text-roll__char">{{ seg }}</span>
        <template v-else>{{ seg }}</template>
      </template>
    </span>
  </span>
</template>

<style scoped>
.text-roll {
  clip-path: inset(-0.15em -100vw -0.2em);
  justify-items: start;
  display: inline-grid;
}

.text-roll__line {
  white-space: pre;
  grid-area: 1 / 1;
}

.text-roll__char {
  display: inline-block;
}
</style>
