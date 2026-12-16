<script setup lang="ts">
const event = useRequestEvent()
if (event) {
  setResponseStatus(event, 404)
}

useSeoMeta({
  title: 'Frame missing — cadence',
  robots: 'noindex',
})
</script>

<template>
  <main>
    <NotFound :status="404" />
    <AppFooter />
  </main>
</template>
