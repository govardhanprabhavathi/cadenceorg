import { usePreferredReducedMotion } from '@vueuse/core'
import { isAppHref as matchesAppBase } from '~/utils/theme'

export type StorySceneStatus = 'waiting' | 'on' | 'failed'

export interface StoryCategoriesState {
  over: number
  pick: number
  on: number
  slide: number
  heights: number
}

export interface ExportJellyState {
  f: number
  out: number
}

export const useStoryScene = () => useState<StorySceneStatus>('story-scene', () => 'waiting')
export const useStoryReady = () => useState<number>('story-ready', () => 0)
export const useStoryProgress = () => useState<number>('story-progress', () => 0)
export const useStoryCategories = () =>
  useState<StoryCategoriesState>('story-categories', () => ({
    over: 0,
    pick: -1,
    on: 0,
    slide: 0,
    heights: 0,
  }))
export const useExportJelly = () =>
  useState<ExportJellyState>('export-jelly', () => ({
    f: 0,
    out: 0,
  }))
export const useHeroIn = () => useState<boolean>('hero-in', () => false)

export function useStoryFallback() {
  const scene = useStoryScene()
  const config = useRuntimeConfig()
  const reduced = usePreferredReducedMotion()
  return computed(() => {
    const _ = config.public.appUrl
    return reduced.value === 'reduce' && scene.value === 'failed'
  })
}

let pendingHash: string | null = null

export function setPendingHash(hash: string | null) {
  pendingHash = hash
}

export function consumePendingHash(): string | null {
  const value = pendingHash
  pendingHash = null
  return value
}

export function isAppUrl(href: string, appUrl: string): boolean {
  return matchesAppBase(href, appUrl)
}
