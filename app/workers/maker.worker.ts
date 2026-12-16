import { createCategoriesEngine } from '~/utils/story/categories'
import { createPassageEngine } from '~/utils/story/passage'
import type { RawSimCard } from '~/utils/story/math'
import type { Rect } from '~/utils/story/customizationAndAgents'

interface WorkerInput {
  cast: number
  frame: { width: number; height: number }
  aspects: number[]
  count: number
  still: boolean
  wall: Rect
  field: Rect
  poses: RawSimCard[]
  slid: number
}

function* generatePrecomputations(input: WorkerInput) {
  const { cast, frame, aspects, count, still } = input
  const passage = createPassageEngine({ aspects, count, still, budget: 0 })
  passage.resize(frame)
  passage.castFrom(input.poses, input.wall, input.slid)

  let sent = 0
  while (passage.makeOne()) {
    if (passage.stepsMade - sent >= 24) {
      yield {
        cast,
        kind: 'passage' as const,
        steps: passage.packed(sent),
        done: false,
      }
      sent = passage.stepsMade
    }
  }
  yield {
    cast,
    kind: 'passage' as const,
    steps: passage.packed(sent),
    done: true,
  }

  const categories = createCategoriesEngine({ aspects, still, budget: 0 })
  categories.resize({ left: 0, top: 0, ...frame })
  categories.step(
    0,
    { over: 0, field: input.field, wall: input.wall },
    {
      cards: [],
      lens: passage.lensAt(1),
      ahead: passage.ahead,
      casts: cast,
      made: true,
    }
  )

  while (categories.makeOne()) {
    const pieces = categories.pieces()
    if (pieces.length) {
      yield {
        cast,
        kind: 'categories' as const,
        pieces,
        done: false,
      }
    }
  }
  yield {
    cast,
    kind: 'categories' as const,
    pieces: categories.pieces(),
    done: true,
  }
}

function collectTransferables(val: unknown, list: Transferable[] = []): Transferable[] {
  if (val instanceof Float64Array) {
    list.push(val.buffer)
  } else if (Array.isArray(val)) {
    for (const item of val) collectTransferables(item, list)
  } else if (val && typeof val === 'object' && !(val instanceof Map) && !(val instanceof Set)) {
    for (const item of Object.values(val)) collectTransferables(item, list)
  }
  return list
}

let activeCast = -1

self.onmessage = async (event: MessageEvent<WorkerInput>) => {
  const payload = event.data
  activeCast = payload.cast
  for (const chunk of generatePrecomputations(payload)) {
    if (activeCast !== payload.cast) return
    self.postMessage(chunk, collectTransferables(chunk))
    await new Promise((r) => setTimeout(r, 0))
  }
}
