<script setup lang="ts">
import { computed } from 'vue'
import {
  DEFAULT_VISUAL_SETTINGS,
  visualChromaOptions,
  visualQualityOptions,
  visualToneOptions,
  type VisualSettings,
} from '../../config/visualSettings'

const model = defineModel<VisualSettings>({ required: true })

function updateField<K extends keyof VisualSettings>(key: K, value: VisualSettings[K]): void {
  model.value = { ...model.value, [key]: value }
}

function setting<K extends keyof VisualSettings>(key: K) {
  return computed({
    get: () => model.value[key],
    set: (value) => {
      updateField(key, value)
    },
  })
}

const sensitivity = setting('cameraSensitivity')

const toggles = [
  { key: 'autoCruise' as const, label: '自动巡航', hint: '空闲时轻缓环视漂浮', value: setting('autoCruise') },
  { key: 'horizonBank' as const, label: '自然地平线微倾', hint: '转头时的柔和沉浸倾斜', value: setting('horizonBank') },
  { key: 'invertY' as const, label: '反转垂直观察方向', hint: '上下拖拽视角反转', value: setting('invertY') },
  { key: 'showFps' as const, label: '显示 FPS 性能指示', hint: '实时帧率与渲染耗时', value: setting('showFps') },
  { key: 'showCaptions' as const, label: '显示过渡演出章节字幕', hint: '阶段跃迁时的电影章节标题', value: setting('showCaptions') },
]
</script>

<template>
  <section class="card visual-prefs" aria-label="画面与观测偏好">
    <div class="pref-group">
      <div class="pref-head">
        <span class="pref-title">画质档位</span>
        <span class="pref-hint">兼顾 4GB 显存流畅运行</span>
      </div>
      <div class="pref-seg-3" role="radiogroup" aria-label="画质档位">
        <button
          v-for="(label, key) in visualQualityOptions"
          :key="key"
          type="button"
          class="setting-chip"
          :class="{ 'is-active': model.quality === key }"
          :aria-pressed="model.quality === key"
          @click="updateField('quality', key)"
        >
          {{ label }}
        </button>
      </div>
    </div>

    <div class="pref-group">
      <div class="pref-head">
        <span class="pref-title">色彩倾向</span>
        <span class="pref-hint">平滑切换全局冷暖氛围</span>
      </div>
      <div class="pref-seg-3" role="radiogroup" aria-label="色彩倾向">
        <button
          v-for="(label, key) in visualToneOptions"
          :key="key"
          type="button"
          class="setting-chip"
          :class="{ 'is-active': model.toneMode === key }"
          :aria-pressed="model.toneMode === key"
          @click="updateField('toneMode', key)"
        >
          {{ label }}
        </button>
      </div>
    </div>

    <div class="pref-group">
      <div class="pref-head">
        <span class="pref-title">色彩浓度</span>
        <span class="pref-hint">控制饱和层次且不致过曝</span>
      </div>
      <div class="pref-seg-3" role="radiogroup" aria-label="色彩浓度">
        <button
          v-for="(label, key) in visualChromaOptions"
          :key="key"
          type="button"
          class="setting-chip"
          :class="{ 'is-active': model.chromaLevel === key }"
          :aria-pressed="model.chromaLevel === key"
          @click="updateField('chromaLevel', key)"
        >
          {{ label }}
        </button>
      </div>
    </div>

    <div class="pref-group">
      <div class="pref-head">
        <label for="visual-sensitivity" class="pref-title">镜头灵敏度</label>
        <output class="pref-val">{{ sensitivity.toFixed(2) }}×</output>
      </div>
      <input
        id="visual-sensitivity"
        v-model.number="sensitivity"
        class="obs-range"
        type="range"
        min="0.5"
        max="2"
        step="0.05"
      />
    </div>

    <div class="pref-group">
      <div class="pref-head">
        <span class="pref-title">观察与显示偏好</span>
        <span class="pref-hint">即时生效，不打断当前演出</span>
      </div>
      <div class="pref-toggle-list">
        <label v-for="toggle in toggles" :key="toggle.key" class="pref-toggle-row">
          <span class="pref-toggle-copy">
            <span>{{ toggle.label }}</span>
            <small>{{ toggle.hint }}</small>
          </span>
          <span class="obs-switch">
            <input v-model="toggle.value.value" type="checkbox" />
            <span class="obs-switch-track" aria-hidden="true"></span>
          </span>
        </label>
      </div>
    </div>

    <div class="pref-footer">
      <span class="pref-hint">视觉偏好独立保存，不受硬重置影响</span>
      <button type="button" class="chrome-button" @click="model = { ...DEFAULT_VISUAL_SETTINGS }">
        恢复默认视觉设置
      </button>
    </div>
  </section>
</template>

<style scoped>
.visual-prefs {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.pref-group {
  display: flex;
  flex-direction: column;
  gap: 7px;
}

.pref-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
}

.pref-title {
  font-size: 12.5px;
  font-weight: 560;
  color: var(--obs-text);
}

.pref-hint {
  font-size: 10.5px;
  color: var(--obs-text-dim);
}

.pref-val {
  font: 500 12px var(--mono);
  font-variant-numeric: tabular-nums;
  color: var(--obs-gold);
}

.pref-seg-3 {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 7px;
}

.pref-toggle-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 6px 12px;
  border-radius: var(--radius-md);
  background: rgba(255, 255, 255, 0.02);
  border: 1px solid var(--obs-border);
}

.pref-toggle-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 6px 0;
  cursor: pointer;
}

.pref-toggle-row + .pref-toggle-row {
  border-top: 1px solid rgba(226, 214, 196, 0.06);
}

.pref-toggle-copy {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.pref-toggle-copy span {
  font-size: 12px;
  color: var(--obs-text);
  transition: color 160ms ease;
}

.pref-toggle-copy small {
  font-size: 10.5px;
  color: var(--obs-text-dim);
}

.pref-toggle-row:hover .pref-toggle-copy span {
  color: var(--obs-gold-bright);
}

.pref-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
  padding-top: 10px;
  border-top: 1px solid var(--obs-border);
}
</style>
