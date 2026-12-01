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
  <div ref="root" class="bgm-bar">
    <audio ref="audio" :src="bgmSrc" loop preload="auto"></audio>
    <button
      type="button"
      class="bgm-toggle"
      :aria-label="playing ? '暂停背景音乐' : '播放背景音乐'"
      @click="toggle"
    >
      {{ playing ? '暂停' : '播放' }}
    </button>
    <label class="bgm-volume">
      <span class="bgm-volume-label">音量</span>
      <input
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
    <p class="bgm-hint muted">{{ hint }}</p>
  </div>
</template>

<style scoped>
.bgm-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.6rem 0.85rem;
  padding: 0.55rem 0.8rem;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: rgba(110, 168, 255, 0.06);
}

.bgm-toggle {
  min-width: 4.2rem;
  padding: 0.32rem 0.7rem;
  border-radius: var(--radius-sm);
  border: 1px solid rgba(110, 168, 255, 0.35);
  background: rgba(110, 168, 255, 0.14);
  font-size: 0.8rem;
  cursor: pointer;
  transition:
    border-color 0.15s ease,
    background 0.15s ease;
}

.bgm-toggle:hover {
  border-color: rgba(110, 168, 255, 0.6);
  background: rgba(110, 168, 255, 0.22);
}

.bgm-volume {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.78rem;
  color: var(--muted);
}

.bgm-volume input {
  width: 96px;
  accent-color: var(--accent);
  cursor: pointer;
}

.bgm-volume-value {
  min-width: 2.4em;
  font-variant-numeric: tabular-nums;
}

.bgm-hint {
  margin: 0;
  font-size: 0.78rem;
}
</style>
