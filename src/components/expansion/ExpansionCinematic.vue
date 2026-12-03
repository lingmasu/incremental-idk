<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { NAMES } from '../../config/names'
import { smoothstep } from '../universeTimeline'
import { createExpansionPlayback, EXPANSION_REVEAL_AT, EXPANSION_SECONDS } from './expansionPlayback'

const props = defineProps<{ budget: { dpr: number; pixels: number }; reduced: boolean }>()
const emit = defineEmits<{ start: []; reveal: []; complete: []; unavailable: [] }>()
const canvas = ref<HTMLCanvasElement | null>(null)
const overlay = ref<HTMLElement | null>(null)
const fade = ref<HTMLElement | null>(null)
const caption = ref<HTMLElement | null>(null)
const phaseText = ref(`0A · ${NAMES.stages['0A']}`)
let playback: ReturnType<typeof createExpansionPlayback> | undefined

onMounted(() => {
  if (!canvas.value) {
    emit('unavailable')
    return
  }
  playback = createExpansionPlayback(canvas.value, {
    budget: props.budget,
    reducedMotion: () => props.reduced,
    onStart: () => emit('start'),
    onReveal: () => emit('reveal'),
    onComplete: () => emit('complete'),
    onUnavailable: () => emit('unavailable'),
    onFrame: time => {
      const handoff = smoothstep(EXPANSION_REVEAL_AT, EXPANSION_SECONDS, time)
      if (overlay.value) overlay.value.style.opacity = String(1 - handoff)
      if (fade.value) fade.value.style.opacity = String(1 - smoothstep(0, 0.85, time))
      if (caption.value) caption.value.style.opacity = String(smoothstep(0.5, 1.3, time) * 0.8)
      phaseText.value = time < 3.3 ? `0A · ${NAMES.stages['0A']}` :
        time < 5.5 ? NAMES.expansionStarted : `0B · ${NAMES.stages['0B']}`
    },
  })
  void playback.start()
})

onBeforeUnmount(() => playback?.stop())
</script>

<template>
  <div ref="overlay" class="expansion-cinematic">
    <canvas ref="canvas" aria-hidden="true"></canvas>
    <div class="vignette" aria-hidden="true"></div>
    <div ref="fade" class="fade" aria-hidden="true"></div>
    <div ref="caption" class="caption" role="status">{{ phaseText }}</div>
  </div>
</template>

<style scoped>
.expansion-cinematic,
canvas,
.vignette,
.fade {
  position: fixed;
  inset: 0;
  pointer-events: none;
}
.expansion-cinematic {
  z-index: 4;
  isolation: isolate;
  opacity: 0;
  font-family: -apple-system, "PingFang SC", "Microsoft YaHei", system-ui, sans-serif;
}
canvas {
  width: 100%;
  height: 100%;
  display: block;
}
.vignette {
  background: radial-gradient(ellipse at 50% 46%, transparent 42%, rgba(0,0,0,0.55) 100%);
  mix-blend-mode: multiply;
}
.fade { background: #000; opacity: 1; }
.caption {
  position: absolute;
  left: 50%;
  bottom: 86px;
  transform: translateX(-50%);
  font-size: 13px;
  letter-spacing: 0.32em;
  color: #9fc6e8;
  opacity: 0;
  text-shadow: 0 0 18px rgba(80,170,255,0.35);
  transition: opacity 0.6s ease;
  white-space: nowrap;
}
@media (prefers-reduced-motion: reduce) {
  .caption { transition: none; }
}
</style>
