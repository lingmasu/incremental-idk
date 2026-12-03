<script setup lang="ts">
import type { ChapterCopy } from './universeExperiment'

defineProps<{ copy: ChapterCopy; strength: number }>()
</script>

<template>
  <section class="chapter-card" role="status" :style="{ opacity: strength }">
    <span class="chapter-number" lang="en">{{ copy.ordinal }}</span>
    <h2>{{ copy.title }}</h2>
    <span class="chapter-end">{{ copy.closing }}</span>
    <p>{{ copy.epilogue }}</p>
  </section>
</template>

<style scoped>
.chapter-card {
  position: fixed;
  inset: 0;
  display: grid;
  place-content: center;
  justify-items: center;
  padding: max(1rem, env(safe-area-inset-top)) 1.25rem max(1rem, env(safe-area-inset-bottom));
  color: #eee8dc;
  text-align: center;
  pointer-events: none;
  background: radial-gradient(ellipse at center, #05081084 14%, transparent 72%);
}
.chapter-number {
  margin-inline-end: -0.48em;
  font: 0.68rem var(--mono);
  letter-spacing: 0.48em;
  color: #b6c7dc;
}
.chapter-card h2 {
  margin: clamp(0.58rem, 3.1vh, 1.9rem) -0.25em clamp(0.5rem, 2.3vh, 1.4rem) 0;
  font: 400 clamp(2.4rem, 8vw, 6.15rem)/1.12 "Noto Serif CJK SC", "Songti SC", SimSun, serif;
  letter-spacing: 0.25em;
}
.chapter-end {
  border-top: 1px solid #b4c8d14d;
  padding: 0.77rem 0.85rem 0;
  font-size: 0.75rem;
  letter-spacing: 0.23em;
  color: #d2d9e5;
}
.chapter-card p {
  margin: clamp(0.62rem, 3vh, 1.55rem) 0 0;
  color: #bdc3ce;
  font-size: 0.83rem;
  letter-spacing: 0.13em;
}
</style>
