<script setup lang="ts">
import { computed, ref, watch } from 'vue'

const props = defineProps<{
  autoSaveEnabled: boolean
  lastSavedAt: number | null
  message: string | null
  loadError: string | null
  persistentStorage: boolean
  pendingAction?: 'import' | 'overwrite' | 'reset'
}>()

const emit = defineEmits<{
  (event: 'toggle-auto-save', enabled: boolean): void
  (event: 'save'): void
  (event: 'export'): void
  (event: 'import', text: string): void
  (event: 'backup-original'): void
  (event: 'request-overwrite'): void
  (event: 'request-reset'): void
  (event: 'confirm-action'): void
  (event: 'cancel-action'): void
}>()

const fileInput = ref<HTMLInputElement | null>(null)
const cancelButton = ref<HTMLButtonElement | null>(null)
watch(
  () => props.pendingAction,
  (action) => {
    if (action === 'reset') cancelButton.value?.focus()
  },
  { flush: 'post' },
)

const confirmation = {
  import: { message: '导入存档会覆盖当前进度。', action: '确认导入' },
  overwrite: { message: '将用当前进度覆盖无法恢复的原存档。', action: '确认覆盖' },
  reset: {
    message:
      '硬重置会清空当前进度，从 0A 重新开始，将自动保存和小数位数恢复默认，并立即写入新存档。建议先导出存档。',
    action: '确认重置',
  },
}

const lastSavedText = computed(() => {
  if (props.lastSavedAt === null) return '尚未保存到本地'
  return new Date(props.lastSavedAt).toLocaleString()
})

function onToggle(event: Event): void {
  emit('toggle-auto-save', (event.target as HTMLInputElement).checked)
}

function openFilePicker(): void {
  fileInput.value?.click()
}

async function onFileChange(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  const text = await file.text()
  emit('import', text)
}
</script>

<template>
  <section class="save-panel">
    <div class="card save-auto-card">
      <label class="save-toggle-row">
        <span class="save-toggle-copy">
          <strong>自动保存（每 10 秒）</strong>
          <small>{{ autoSaveEnabled ? '自动保存开启中，阶段跃迁时亦自动存档。' : '自动保存已关闭：刷新或关闭页面不会写入进度。' }}</small>
        </span>
        <span class="obs-switch">
          <input type="checkbox" :checked="autoSaveEnabled" @change="onToggle" />
          <span class="obs-switch-track" aria-hidden="true"></span>
        </span>
      </label>

      <div class="save-meta-strip">
        <span>上次保存</span>
        <strong class="save-time">{{ lastSavedText }}</strong>
      </div>
    </div>

    <div class="card save-actions-card">
      <div class="save-actions">
        <button
          type="button"
          class="chrome-button is-primary-btn"
          :disabled="loadError !== null"
          @click="emit('save')"
        >
          手动保存
        </button>
        <button type="button" class="chrome-button" @click="emit('export')">导出存档</button>
        <button type="button" class="chrome-button" @click="openFilePicker">导入存档</button>
        <input
          ref="fileInput"
          class="save-file-input"
          type="file"
          accept="application/json,.json"
          @change="onFileChange"
        />
      </div>

      <p v-if="!persistentStorage" class="save-banner is-error">
        当前浏览器禁止本地存储：进度无法持久化，关闭或刷新页面后会丢失。
      </p>
      <Transition name="fade-notice">
        <p v-if="message" class="save-banner is-ok" role="status">{{ message }}</p>
      </Transition>
    </div>

    <div v-if="loadError" class="card save-error-card">
      <p class="save-error-title">{{ loadError }}</p>
      <p class="save-hint">
        原存档仍保留在本地。请先备份，或确认用当前进度覆盖它；确认前不会执行任何保存。
      </p>
      <div class="save-actions">
        <button type="button" class="chrome-button" @click="emit('backup-original')">备份原存档</button>
        <button type="button" class="chrome-button is-danger-btn" @click="emit('request-overwrite')">
          覆盖原存档并继续
        </button>
      </div>
    </div>

    <Transition name="confirm-pop">
      <section v-if="pendingAction" class="card save-confirm-card" aria-labelledby="save-confirmation-heading">
        <p id="save-confirmation-heading" class="save-confirm-text" role="status">
          {{ confirmation[pendingAction].message }}
        </p>
        <div class="save-actions">
          <button type="button" class="chrome-button is-danger-btn" @click="emit('confirm-action')">
            {{ confirmation[pendingAction].action }}
          </button>
          <button ref="cancelButton" type="button" class="chrome-button" @click="emit('cancel-action')">取消</button>
        </div>
      </section>
    </Transition>

    <div class="save-danger-footer">
      <span>危险操作 · 建议先导出备份</span>
      <button type="button" class="chrome-button is-danger-btn" @click="emit('request-reset')">硬重置</button>
    </div>
  </section>
</template>

<style scoped>
.save-panel {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.save-auto-card,
.save-actions-card,
.save-error-card,
.save-confirm-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.save-toggle-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  cursor: pointer;
}

.save-toggle-copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.save-toggle-copy strong {
  font-size: 13px;
  font-weight: 560;
  color: var(--obs-text);
}

.save-toggle-copy small {
  font-size: 11px;
  color: var(--obs-text-dim);
  line-height: 1.4;
}

.save-meta-strip {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  padding-top: 9px;
  border-top: 1px solid var(--obs-border);
  font-size: 11.5px;
  color: var(--obs-text-dim);
}

.save-time {
  font: 500 11.5px var(--mono);
  font-variant-numeric: tabular-nums;
  color: var(--obs-text-soft);
}

.save-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.save-file-input {
  display: none;
}

.save-banner {
  margin: 0;
  padding: 7px 11px;
  border-radius: 9px;
  font-size: 11.5px;
  line-height: 1.45;
}

.save-banner.is-ok {
  color: var(--obs-sage);
  background: color-mix(in srgb, var(--obs-sage) 10%, transparent);
  border: 1px solid color-mix(in srgb, var(--obs-sage) 28%, transparent);
}

.save-banner.is-error {
  color: var(--danger);
  background: var(--danger-bg);
  border: 1px solid var(--danger-border);
}

.save-error-card,
.save-confirm-card {
  border-color: var(--danger-border);
  background: rgba(217, 130, 126, 0.06);
}

.save-error-title,
.save-confirm-text {
  margin: 0;
  font-size: 12.5px;
  line-height: 1.5;
  color: #f2c4c1;
}

.save-hint {
  margin: 0;
  font-size: 11.5px;
  color: var(--obs-text-soft);
  line-height: 1.45;
}

.save-danger-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding-top: 10px;
  border-top: 1px solid var(--obs-border);
  font-size: 11px;
  color: var(--obs-text-dim);
}

.confirm-pop-enter-active,
.confirm-pop-leave-active,
.fade-notice-enter-active,
.fade-notice-leave-active {
  transition: opacity 200ms ease, transform 220ms var(--ease-out-fluid);
}
.confirm-pop-enter-from,
.confirm-pop-leave-to {
  opacity: 0;
  transform: translateY(-4px) scale(0.985);
}
.fade-notice-enter-from,
.fade-notice-leave-to {
  opacity: 0;
}

@media (prefers-reduced-motion: reduce) {
  .confirm-pop-enter-active,
  .confirm-pop-leave-active,
  .fade-notice-enter-active,
  .fade-notice-leave-active {
    transition: none;
  }
}
</style>
