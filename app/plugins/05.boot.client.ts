import { yieldTurn } from '~/utils/yieldTurn'

export default defineNuxtPlugin((nuxtApp) => {
  nuxtApp.hook('app:beforeMount', () => yieldTurn())
})
