let tail: Promise<void> = Promise.resolve()

export function yieldTurn(): Promise<void> {
  tail = tail.then(() => new Promise<void>((resolve) => setTimeout(resolve, 0)))
  return tail
}
