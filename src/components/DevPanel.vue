<script setup lang="ts">
import { NAMES } from '../config/names'
import { GAME_CONFIG } from '../config'
import { useGameStore } from '../stores/game'
import { films, type Film } from './unified/sceneDriver.js'

const store = useGameStore()
const emit = defineEmits<{ preview: [film: Film] }>()
</script>

<template>
  <section class="card dev-card">
    <div class="dev-section">
      <span class="dev-label">过渡演出预览</span>
      <div class="dev-row">
        <button
          v-for="effect in films"
          :key="effect.to"
          type="button"
          class="dev-button"
          @click="emit('preview', effect)"
        >
          预览 {{ effect.from }} → {{ effect.to }} 动画
        </button>
      </div>
    </div>

    <div class="dev-section">
      <span class="dev-label">资源注入</span>
      <div class="dev-row">
        <button type="button" class="dev-button" @click="store.devInject('energy', '1000')">
          +1,000 {{ NAMES.units.energy }}
        </button>
        <button type="button" class="dev-button" @click="store.devInject('energy', '1e6')">
          +1e6 {{ NAMES.units.energy }}
        </button>
        <button type="button" class="dev-button" @click="store.devInject('stringModes', String(GAME_CONFIG.phase0.stringModeCap))">
          补满 {{ NAMES.resources.stringModes }}
        </button>
      </div>
    </div>

    <div class="dev-section">
      <span class="dev-label">时间模拟与倍率</span>
      <div class="dev-row">
        <button type="button" class="dev-button" @click="store.devFastForward(60)">快进 60 秒</button>
        <button type="button" class="dev-button" @click="store.devFastForward(600)">快进 600 秒</button>
        <button type="button" class="dev-button" @click="store.devSetSpeed(1)">速度 ×1</button>
        <button type="button" class="dev-button" @click="store.devSetSpeed(10)">×10</button>
        <button type="button" class="dev-button" @click="store.devSetSpeed(100)">×100</button>
      </div>
    </div>

    <div class="dev-section">
      <span class="dev-label">阶段直切与调试输出</span>
      <div class="dev-row">
        <button
          v-for="stage in GAME_CONFIG.phases.filter(item => item.phase !== 'complete')"
          :key="stage.phase"
          type="button"
          class="dev-button"
          @click="store.devSetPhase(stage.phase)"
        >
          跳到「{{ stage.name }}」
        </button>
        <button type="button" class="dev-button" @click="store.devDumpState()">输出状态到控制台</button>
      </div>
    </div>
  </section>
</template>

<style scoped>
.dev-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
  border-style: dashed;
  border-color: var(--obs-border-gold);
  background: rgba(14, 17, 26, 0.56);
}

.dev-section {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.dev-label {
  font-size: 10.5px;
  letter-spacing: 0.08em;
  color: var(--obs-text-dim);
}

.dev-row {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.dev-button {
  padding: 5px 11px;
  border-radius: 999px;
  border: 1px solid var(--obs-border-gold);
  background: color-mix(in srgb, var(--obs-gold) 9%, transparent);
  color: var(--obs-gold-bright);
  font-size: 11.5px;
  cursor: pointer;
  transition: background 160ms ease, border-color 160ms ease, transform 120ms ease;
}

.dev-button:disabled { cursor: wait; opacity: 0.5; }
.dev-button:not(:disabled):hover {
  background: color-mix(in srgb, var(--obs-gold) 18%, transparent);
  border-color: color-mix(in srgb, var(--obs-gold-bright) 72%, transparent);
}
.dev-button:not(:disabled):active { transform: scale(0.97); }
</style>
