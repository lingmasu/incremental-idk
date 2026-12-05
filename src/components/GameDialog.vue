<script setup lang="ts">
import { ref } from 'vue'

defineProps<{ title: string; subtitle?: string; labelId: string }>()
const emit = defineEmits<{ close: [] }>()
const dialog = ref<HTMLDialogElement | null>(null)
const body = ref<HTMLElement | null>(null)
const closeButton = ref<HTMLButtonElement | null>(null)

function open(): void {
  if (dialog.value && !dialog.value.open) {
    dialog.value.showModal()
    if (body.value) body.value.scrollTop = 0
    closeButton.value?.focus({ preventScroll: true })
  }
}

function close(): void {
  dialog.value?.close()
}

function onBackdropClick(event: MouseEvent): void {
  if (event.target === dialog.value) {
    close()
  }
}

defineExpose({ open, close })
</script>

<template>
  <dialog
    ref="dialog"
    class="game-dialog"
    :aria-labelledby="labelId"
    @click="onBackdropClick"
    @close="emit('close')"
  >
    <div class="dialog-shell">
      <header class="dialog-header">
        <div class="dialog-titles">
          <span v-if="subtitle" class="dialog-subtitle">{{ subtitle }}</span>
          <h2 :id="labelId">{{ title }}</h2>
        </div>
        <button ref="closeButton" type="button" class="chrome-button dialog-close" aria-label="关闭" @click="close">关闭 ×</button>
      </header>
      <div ref="body" class="dialog-body">
        <slot />
      </div>
    </div>
  </dialog>
</template>

<style scoped>
.game-dialog {
  width: min(520px, calc(100% - 24px));
  max-height: min(760px, calc(100dvh - 32px));
  padding: 0;
  border: 1px solid var(--obs-border-strong);
  border-radius: var(--radius-xl);
  background: var(--obs-modal-bg);
  color: var(--obs-text);
  backdrop-filter: blur(22px);
  -webkit-backdrop-filter: blur(22px);
  box-shadow:
    0 26px 80px rgba(0, 0, 0, 0.62),
    inset 0 1px 0 rgba(255, 255, 255, 0.06);
  overflow: hidden;
}

.game-dialog[open] {
  animation: dialog-rise 230ms var(--ease-out-fluid);
}

.game-dialog::backdrop {
  background: rgba(5, 7, 13, 0.72);
  backdrop-filter: blur(6px);
  -webkit-backdrop-filter: blur(6px);
  animation: backdrop-in 200ms ease;
}

.dialog-shell {
  display: flex;
  flex-direction: column;
  max-height: min(760px, calc(100dvh - 32px));
}

.dialog-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  padding: 16px 18px 13px;
  border-bottom: 1px solid var(--obs-border);
  background: rgba(12, 14, 22, 0.72);
  flex: none;
}

.dialog-titles {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.dialog-subtitle {
  font-size: 10.5px;
  letter-spacing: 0.08em;
  color: var(--obs-text-dim);
}

.dialog-header h2 {
  margin: 0;
  font-family: var(--font-serif);
  font-size: 1.12rem;
  font-weight: 500;
  letter-spacing: 0.05em;
  color: var(--obs-text);
}

.dialog-close {
  min-height: 28px;
  padding: 4px 11px;
  font-size: 11.5px;
  flex: none;
}

.dialog-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
  flex: 1 1 auto;
  min-height: 0;
  padding: 16px 18px 18px;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  scrollbar-color: var(--obs-border-strong) transparent;
}

.dialog-body > :deep(*) {
  flex-shrink: 0;
}

@keyframes dialog-rise {
  from {
    opacity: 0;
    transform: translateY(10px) scale(0.978);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

@keyframes backdrop-in {
  from { opacity: 0; }
  to { opacity: 1; }
}

@media (max-width: 560px) {
  .game-dialog {
    width: calc(100% - 16px);
    max-height: calc(100dvh - 20px);
    border-radius: 15px;
  }
  .dialog-shell { max-height: calc(100dvh - 20px); }
  .dialog-header { padding: 13px 14px 11px; }
  .dialog-body { padding: 13px 14px 15px; gap: 10px; }
}

@media (prefers-reduced-motion: reduce) {
  .game-dialog[open],
  .game-dialog::backdrop {
    animation: none;
  }
}
</style>
