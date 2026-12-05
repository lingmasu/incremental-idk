<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'

const DEFAULT_VOLUME = 0.3
const GESTURE_EVENTS = ['pointerdown', 'keydown', 'touchstart'] as const
const bgmSrc = `${import.meta.env.BASE_URL}bgm.mp3`

const root = ref<HTMLElement | null>(null)
const audio = ref<HTMLAudioElement | null>(null)
const playing = ref(false)
const volume = ref(DEFAULT_VOLUME)
const unlocked = ref(false)
const userPaused = ref(false)

const volumePercent = computed(() => Math.round(volume.value * 100))

const hint = computed(() => {
  if (!unlocked.value) return '点击页面任意位置开启背景音乐'
  return playing.value ? '背景音乐播放中' : '背景音乐已暂停'
})

function syncPlayState(): void {
  const el = audio.value
  if (!el) return
  playing.value = !el.paused && !el.ended
}

async function tryPlay(): Promise<void> {
  const el = audio.value
  if (!el) return
  try {
    await el.play()
    playing.value = true
  } catch {
    playing.value = false
  }
}

function removeGestureListeners(): void {
  for (const name of GESTURE_EVENTS) {
    window.removeEventListener(name, onGesture)
  }
}

// 浏览器禁止无交互自动播放：首次主动交互后再放行
function onGesture(event: Event): void {
  if (root.value && event.target instanceof Node && root.value.contains(event.target)) return
  unlocked.value = true
  removeGestureListeners()
  if (!userPaused.value) void tryPlay()
}

async function toggle(): Promise<void> {
  unlocked.value = true
  removeGestureListeners()
  const el = audio.value
  if (!el) return
  if (el.paused) {
    userPaused.value = false
    await tryPlay()
    return
  }
  userPaused.value = true
  el.pause()
  playing.value = false
}

function onVolumeInput(event: Event): void {
  const next = Number((event.target as HTMLInputElement).value) / 100
  volume.value = Number.isFinite(next) ? Math.min(1, Math.max(0, next)) : DEFAULT_VOLUME
  if (audio.value) audio.value.volume = volume.value
}

onMounted(() => {
  const el = audio.value
  if (el) {
    el.volume = volume.value
    el.addEventListener('play', syncPlayState)
    el.addEventListener('pause', syncPlayState)
    el.addEventListener('ended', syncPlayState)
  }
  for (const name of GESTURE_EVENTS) {
    window.addEventListener(name, onGesture, { passive: true })
  }
})

onUnmounted(() => {
  removeGestureListeners()
  const el = audio.value
  if (el) {
    el.removeEventListener('play', syncPlayState)
    el.removeEventListener('pause', syncPlayState)
    el.removeEventListener('ended', syncPlayState)
    el.pause()
  }
})
</script>

<template>
  <div ref="root" class="card bgm-bar">
    <audio ref="audio" :src="bgmSrc" loop preload="auto"></audio>
    <div class="bgm-top">
      <div class="bgm-status">
        <i class="bgm-dot" :class="{ 'is-playing': playing }" aria-hidden="true"></i>
        <span class="bgm-title">宇宙背景音</span>
        <span class="bgm-hint">{{ hint }}</span>
      </div>
      <button
        type="button"
        class="chrome-button"
        :class="{ 'is-primary-btn': playing }"
        :aria-label="playing ? '暂停背景音乐' : '播放背景音乐'"
        @click="toggle"
      >
        {{ playing ? '暂停' : '播放' }}
      </button>
    </div>

    <label class="bgm-volume">
      <span class="bgm-volume-label">音量</span>
      <input
        class="obs-range"
        type="range"
        min="0"
        max="100"
        step="1"
        :value="volumePercent"
        aria-label="背景音乐音量"
        @input="onVolumeInput"
      />
      <span class="bgm-volume-value">{{ volumePercent }}%</span>
    </label>
  </div>
</template>

<style scoped>
.bgm-bar {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.bgm-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.bgm-status {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 7px;
  min-width: 0;
}

.bgm-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--obs-text-dim);
  flex: none;
  transition: background 200ms ease, box-shadow 200ms ease;
}

.bgm-dot.is-playing {
  background: var(--obs-sage);
  box-shadow: 0 0 8px var(--obs-sage);
}

.bgm-title {
  font-size: 12.5px;
  font-weight: 560;
  color: var(--obs-text);
}

.bgm-hint {
  font-size: 11px;
  color: var(--obs-text-dim);
}

.bgm-volume {
  display: grid;
  grid-template-columns: auto 1fr auto;
  align-items: center;
  gap: 10px;
  font-size: 11.5px;
  color: var(--obs-text-soft);
}

.bgm-volume-value {
  min-width: 3em;
  text-align: right;
  font: 500 11.5px var(--mono);
  font-variant-numeric: tabular-nums;
  color: var(--obs-gold);
}
</style>
