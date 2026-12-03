<script setup lang="ts">
import { NAMES } from '../config/names'
import { GAME_CONFIG } from '../config'
import { useGameStore } from '../stores/game'
import { stageTransitions, type StageTransition } from './universeTimeline'
import { prototypeFor, type ExperimentStatus, type VisualScheme } from './universeExperiment'

const store = useGameStore()
const scheme = defineModel<VisualScheme>('scheme', { required: true })
defineProps<{ experimentStatus: ExperimentStatus; comparisonLocked: boolean }>()
const emit = defineEmits<{ preview: [effect: StageTransition]; 'toggle-comparison': [] }>()
</script>

<template>
  <section class="card dev-card">
    <div class="dev-row">
      <button
        v-for="effect in stageTransitions"
        :key="effect.to"
        type="button"
        class="dev-button"
        @click="emit('preview', effect)"
        :disabled="scheme === 'B' && experimentStatus === 'loading' && Boolean(prototypeFor(effect))"
      >预览 {{ effect.label }} 动画<template v-if="scheme === 'B' && experimentStatus === 'ready' && prototypeFor(effect)"> · B</template><template v-if="scheme === 'C' && effect.to === 'expansion'"> · C</template></button>
    </div>

    <fieldset class="experiment-options">
      <legend>视觉方案对照</legend>
      <div class="dev-row">
        <label><input v-model="scheme" type="radio" name="visual-scheme" value="A" /> A · Canvas 2D</label>
        <label><input v-model="scheme" type="radio" name="visual-scheme" value="B" /> B · 实验光场</label>
        <label><input v-model="scheme" type="radio" name="visual-scheme" value="C" /> C · 导演分镜</label>
        <button type="button" class="dev-button" :aria-pressed="comparisonLocked" @click="emit('toggle-comparison')">
          {{ comparisonLocked ? '解除对照取样' : '固定对照取样' }}
        </button>
      </div>
      <p v-if="scheme === 'B'" class="experiment-status" role="status">
        {{ experimentStatus === 'loading' ? '正在准备实验光场。' : experimentStatus === 'fallback'
          ? '实验光场不可用，演出使用 A 方案。' : 'B 原型可播放 0C → 0D 和最终落幕，其余演出使用 A。' }}
      </p>
      <p v-if="scheme === 'C'" class="experiment-status">C 用于 0A → 0B 的五幕预览。其他预览与正式演出使用 A。</p>
      <p v-if="comparisonLocked" class="experiment-status">重复预览使用同一画面状态和起始镜头。</p>
    </fieldset>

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

    <div class="dev-row">
      <button type="button" class="dev-button" @click="store.devFastForward(60)">快进 60 秒</button>
      <button type="button" class="dev-button" @click="store.devFastForward(600)">快进 600 秒</button>
      <button type="button" class="dev-button" @click="store.devSetSpeed(1)">速度 ×1</button>
      <button type="button" class="dev-button" @click="store.devSetSpeed(10)">×10</button>
      <button type="button" class="dev-button" @click="store.devSetSpeed(100)">×100</button>
    </div>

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

.experiment-options {
  margin: 0.75rem 0;
  border: 1px solid var(--border-strong);
  border-radius: 6px;
  padding: 0.55rem 0.7rem;
  font-size: 0.8rem;
}

.experiment-options .dev-row { align-items: center; }
.experiment-options input { accent-color: var(--accent); }
.experiment-status {
  margin: 0.42rem 0 0;
  color: var(--muted);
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

.dev-button:disabled { cursor: wait; opacity: 0.6; }
.dev-button:not(:disabled):hover {
  background: rgba(255, 207, 107, 0.18);
}
</style>
