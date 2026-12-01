<script setup lang="ts">
import { computed } from 'vue'
import type { StageSnapshot } from '../game/snapshot'

const props = defineProps<{ stage: StageSnapshot }>()

const progressPercent = computed(() => `${(props.stage.progress * 100).toFixed(1)}%`)
</script>

<template>
  <section class="card stage-card">
    <div class="stage-head">
      <span class="stage-index">阶段 {{ stage.index }}</span>
      <h2 class="stage-name">{{ stage.name }}</h2>
      <span class="stage-subtitle">{{ stage.subtitle }}</span>
    </div>

    <p class="stage-goal">{{ stage.goalText }}</p>

    <div
      class="progress-track"
      role="progressbar"
      :aria-valuenow="Math.round(stage.progress * 100)"
      aria-valuemin="0"
      aria-valuemax="100"
    >
      <div class="progress-fill" :style="{ width: progressPercent }"></div>
    </div>

    <div class="stage-progress-row">
      <span class="stage-numbers">{{ stage.currentAmount }} / {{ stage.goalAmount }}</span>
      <span v-if="stage.reached" class="tag tag-ok">
        {{ stage.isFinal ? '原型终点已达到' : '阶段完成' }}
      </span>
      <span v-else-if="stage.nextStageName" class="stage-next">下一阶段：{{ stage.nextStageName }}</span>
    </div>
  </section>
</template>

<style scoped>
.stage-head {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 0.5rem 0.75rem;
}

.stage-index {
  font-size: 0.75rem;
  letter-spacing: 0.12em;
  color: var(--accent);
  text-transform: uppercase;
}

.stage-name {
  margin: 0;
  font-size: 1.35rem;
}

.stage-subtitle {
  color: var(--muted);
  font-size: 0.85rem;
}

.stage-goal {
  margin: 0.75rem 0 0.6rem;
  color: var(--text);
}

.progress-track {
  height: 10px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.07);
  overflow: hidden;
}

.progress-fill {
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, var(--accent), var(--accent-2));
  box-shadow: 0 0 14px rgba(110, 168, 255, 0.55);
  transition: width 160ms linear;
}

.stage-progress-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.75rem;
  margin-top: 0.5rem;
  font-size: 0.85rem;
}

.stage-numbers {
  font-variant-numeric: tabular-nums;
  color: var(--muted);
}

.stage-next {
  color: var(--muted);
}
</style>
