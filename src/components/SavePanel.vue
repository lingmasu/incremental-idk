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
watch(() => props.pendingAction, action => {
  if (action === 'reset') cancelButton.value?.focus()
}, { flush: 'post' })

const confirmation = {
  import: { message: '导入存档会覆盖当前进度。', action: '确认导入' },
  overwrite: { message: '将用当前进度覆盖无法恢复的原存档。', action: '确认覆盖' },
  reset: { message: '硬重置会清空当前进度，从 0A 重新开始，将自动保存和小数位数恢复默认，并立即写入新存档。建议先导出存档。', action: '确认重置' },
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
  <section class="card save-panel">
    <label class="save-toggle">
      <input type="checkbox" :checked="autoSaveEnabled" @change="onToggle" />
      <span>自动保存（每 10 秒）</span>
    </label>
    <p class="save-hint muted">
      {{ autoSaveEnabled ? '自动保存开启中。' : '自动保存已关闭：刷新或关闭页面不会写入进度。' }}
    </p>

    <div class="save-actions">
      <button type="button" class="save-button" :disabled="loadError !== null" @click="emit('save')">
        手动保存
      </button>
      <button type="button" class="save-button" @click="emit('export')">导出存档</button>
      <button type="button" class="save-button" @click="openFilePicker">导入存档</button>
      <button type="button" class="save-button save-button-warn" @click="emit('request-reset')">硬重置</button>
      <input
        ref="fileInput"
        class="save-file-input"
        type="file"
        accept="application/json,.json"
        @change="onFileChange"
      />
    </div>

    <p class="save-status muted">上次保存：{{ lastSavedText }}</p>
    <p v-if="!persistentStorage" class="save-error">
      当前浏览器禁止本地存储：进度无法持久化，关闭或刷新页面后会丢失。
    </p>
    <p v-if="message" class="save-notice" role="status">{{ message }}</p>

    <template v-if="loadError">
      <p class="save-error">{{ loadError }}</p>
      <p class="save-hint muted">
        原存档仍保留在本地。请先备份，或确认用当前进度覆盖它；确认前不会执行任何保存。
      </p>
      <div class="save-actions">
        <button type="button" class="save-button" @click="emit('backup-original')">
          备份原存档
        </button>
        <button type="button" class="save-button save-button-warn" @click="emit('request-overwrite')">
          覆盖原存档并继续
        </button>
      </div>
    </template>

    <section v-if="pendingAction" class="card" aria-labelledby="save-confirmation-heading">
      <p id="save-confirmation-heading" class="save-status" role="status">
        {{ confirmation[pendingAction].message }}
      </p>
      <div class="save-actions">
        <button type="button" class="save-button save-button-warn" @click="emit('confirm-action')">
          {{ confirmation[pendingAction].action }}
        </button>
        <button ref="cancelButton" type="button" class="save-button" @click="emit('cancel-action')">取消</button>
      </div>
    </section>
  </section>
</template>

<style scoped>
.save-panel {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}

.save-toggle {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.88rem;
  cursor: pointer;
}

.save-toggle input {
  width: 1rem;
  height: 1rem;
  accent-color: var(--accent);
}

.save-hint,
.save-status {
  margin: 0;
  font-size: 0.78rem;
}

.save-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-top: 0.2rem;
}

.save-button {
  padding: 0.5rem 0.85rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border);
  background: rgba(110, 168, 255, 0.12);
  color: var(--text);
  font-size: 0.82rem;
  cursor: pointer;
  transition:
    border-color 0.15s ease,
    background 0.15s ease;
}

.save-button:hover {
  border-color: rgba(110, 168, 255, 0.45);
  background: rgba(110, 168, 255, 0.2);
}

.save-button:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.save-button-warn {
  border-color: rgba(255, 207, 107, 0.45);
  background: rgba(255, 207, 107, 0.12);
  color: var(--warn);
}

.save-button-warn:hover {
  border-color: rgba(255, 207, 107, 0.7);
  background: rgba(255, 207, 107, 0.22);
}

.save-file-input {
  display: none;
}

.save-notice {
  margin: 0;
  font-size: 0.78rem;
  color: var(--ok);
}

.save-error {
  margin: 0;
  font-size: 0.78rem;
  color: var(--warn);
}
</style>
