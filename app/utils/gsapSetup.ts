import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { SplitText } from 'gsap/SplitText'

let initialized = false

export const PHI_INV = 1 / ((1 + Math.sqrt(5)) / 2)

export function ensureGsap() {
  if (!initialized && import.meta.client) {
    gsap.registerPlugin(ScrollTrigger, SplitText)
    gsap.config({
      autoSleep: 60,
      nullTargetWarn: false,
    })
    gsap.defaults({
      duration: PHI_INV,
      ease: 'power2.out',
    })
    gsap.ticker.lagSmoothing(0)
    initialized = true
  }
  return { gsap, ScrollTrigger, SplitText }
}
