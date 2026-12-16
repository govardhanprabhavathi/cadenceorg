export function measureCharPositions(root: HTMLElement, excludeSelector?: string): number[] {
  const positions: number[] = []
  const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  const textNodes: Text[] = []

  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (excludeSelector && node.parentElement?.closest(excludeSelector)) continue
    textNodes.push(node as Text)
  }

  for (const node of textNodes) {
    const content = node.textContent ?? ''
    const parent = node.parentElement
    const chars: Array<{ end: number; letter: string }> = []
    let idx = 0
    for (const { segment } of segmenter.segment(content)) {
      idx += segment.length
      if (segment.trim()) {
        chars.push({ end: idx, letter: segment })
      }
    }
    if (!parent || !chars.length) continue

    const preserveSpace = /^(pre|pre-wrap|break-spaces)$/.test(getComputedStyle(parent).whiteSpace)
    const marker = document.createElement('span')
    const probe = document.createElement('span')
    Object.assign(probe.style, {
      position: 'absolute',
      top: '0',
      left: '0',
      visibility: 'hidden',
      pointerEvents: 'none',
      whiteSpace: preserveSpace ? 'pre' : 'nowrap',
    })

    const parts = chars.flatMap(({ end, letter }) => [content.slice(0, end), letter])
    probe.append(
      ...parts.map((text) => {
        const span = document.createElement('span')
        span.style.cssText = 'display:block;width:max-content;margin:0;padding:0;border:0'
        span.textContent = text
        return span
      })
    )

    node.before(marker)
    parent.append(probe)
    const startX = marker.getBoundingClientRect().left
    const widths = Array.from(probe.children, (child) => child.getBoundingClientRect().width)
    marker.remove()
    probe.remove()

    chars.forEach((_, cIdx) => {
      positions.push(startX + widths[2 * cIdx]! - widths[2 * cIdx + 1]!)
    })
  }

  return positions
}

export function applyKerningCompensation(chars: HTMLElement[], targetX: number[]) {
  if (chars.length !== targetX.length) return
  const actualX = chars.map((el) => el.getBoundingClientRect().left)
  const fontSizes = chars.map((el) => Number.parseFloat(getComputedStyle(el).fontSize))
  chars.forEach((el, i) => {
    if (chars[i + 1]?.parentElement !== el.parentElement) return
    const delta = targetX[i + 1]! - targetX[i]! - (actualX[i + 1]! - actualX[i]!)
    if (Math.abs(delta) > 0.01) {
      el.style.marginRight = `${delta / fontSizes[i]!}em`
    }
  })
}
