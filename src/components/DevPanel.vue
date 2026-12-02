<script setup lang="ts">
import { NAMES } from '../config/names'
import { GAME_CONFIG } from '../config'
import { useGameStore } from '../stores/game'

const store = useGameStore()
const emit = defineEmits<{ preview: [] }>()
</script>

<template>
  <section class="card dev-card">
    <div class="dev-row">
      <button type="button" class="dev-button" @click="emit('preview')">预览 0A → 0B 动画</button>
    </div>

    <div class="dev-row">
      <button type="button" class="dev-button" @click="store.devInject('energy', '1000')">
        +1,000 {{ NAMES.units.energy }}
      </button>
      <button type="button" class="dev-button" @click="store.devInject('energy', '1e6')">
        +1e6 {{ NAMES.units.energy }}
      </button>
      <button type="button" class="dev-button" @click="store.devInject('stringModes', '100')">
        +100 {{ NAMES.resources.stringModes }}
      </button>
    </div>

    <div class="dev-row">
      <button type="button" class="dev-button" @click="store.devFastForward(60)">快进 60 秒</button>
      <button type="button" class="dev-button" @click="store.devFastForward(600)">快进 600 秒</button>
      <button type="button" class="dev-button" @click="store.devSetSpeed(1)">速度 ×1</button>
      <button type="button" class="dev-button" @click="store.devSetSpeed(10)">×10</button>
      <button type="button" class="dev-button" @click="store.devSetSpeed(100)">×100</button>
    </div>

    <div class="dev-row">
      <button
        v-for="stage in GAME_CONFIG.stages.filter(item => item.id !== 'complete')"
        :key="stage.id"
        type="button"
        class="dev-button"
        @click="store.devSetPhase(stage.id)"
      >
        跳到「{{ stage.name }}」
      </button>
      <button type="button" class="dev-button" @click="store.devDumpState()">输出状态到控制台</button>
    </div>
  </section>
</template>

<style scoped>
.dev-card {
  border-color: rgba(255, 207, 107, 0.35);
}

.dev-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.dev-row + .dev-row {
  margin-top: 0.5rem;
}

.dev-button {
  padding: 0.4rem 0.75rem;
  border-radius: 999px;
  border: 1px solid rgba(255, 207, 107, 0.35);
  background: rgba(255, 207, 107, 0.08);
  color: var(--warn);
  font-size: 0.78rem;
  cursor: pointer;
  transition: background 140ms ease;
}

.dev-button:hover {
  background: rgba(255, 207, 107, 0.18);
}
</style>
