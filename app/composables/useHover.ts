export function useHover() {
  const over = ref(false)
  let pointerInside = false
  let focusVisible = false

  const update = () => {
    over.value = pointerInside || focusVisible
  }

  return {
    over,
    listeners: {
      pointerenter: (e: PointerEvent) => {
        if (e.pointerType !== 'touch') {
          pointerInside = true
          update()
        }
      },
      pointerleave: (e: PointerEvent) => {
        if (e.pointerType !== 'touch') {
          pointerInside = false
          update()
        }
      },
      focus: (e: FocusEvent) => {
        const target = e.target as HTMLElement | null
        focusVisible = !!target?.matches(':focus-visible')
        update()
      },
      blur: () => {
        focusVisible = false
        update()
      },
    },
  }
}
