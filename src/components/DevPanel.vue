<script setup lang="ts">
import { GAME_CONFIG } from '../config'
import { useGameStore } from '../stores/game'

const store = useGameStore()
</script>

<template>
  <section class="card dev-card">
    <header class="card-head">
      <h3>开发者通道</h3>
      <span class="tag tag-dev">?dev=1</span>
    </header>

    <div class="dev-row">
      <button type="button" class="dev-button" @click="store.devInject('energy', '1000')">
        +1,000 能量
      </button>
      <button type="button" class="dev-button" @click="store.devInject('particles', '1000')">
        +1,000 粒子
      </button>
      <button type="button" class="dev-button" @click="store.devInject('particles', '1e9')">
        +1e9 粒子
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
        v-for="stage in GAME_CONFIG.stages"
        :key="stage.id"
        type="button"
        class="dev-button"
        @click="store.devSetStage(stage.id)"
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
