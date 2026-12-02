<script setup lang="ts">
import { ref } from 'vue'

defineProps<{ title: string; labelId: string }>()
const dialog = ref<HTMLDialogElement | null>(null)

function open(): void {
  dialog.value?.showModal()
}

function close(): void {
  dialog.value?.close()
}

defineExpose({ open, close })
</script>

<template>
  <dialog ref="dialog" class="game-dialog" :aria-labelledby="labelId">
    <header class="dialog-header">
      <h2 :id="labelId">{{ title }}</h2>
      <button type="button" class="chrome-button dialog-close" aria-label="关闭" @click="close">×</button>
    </header>
    <div class="dialog-body">
      <slot />
    </div>
  </dialog>
</template>

<style scoped>
.game-dialog {
  width: min(540px, calc(100% - 24px));
  max-height: min(720px, calc(100dvh - 24px));
  padding: 0;
  border: 1px solid var(--border-strong);
  border-radius: 12px;
  background: var(--bg-soft);
  color: var(--text);
  box-shadow: 0 22px 80px #000a;
}
.game-dialog::backdrop { background: #05060bd6; }
.dialog-header {
  position: sticky;
  z-index: 1;
  top: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  padding: 0.85rem 1rem;
  border-bottom: 1px solid var(--border);
  background: var(--bg-soft);
}
.dialog-header h2 { margin: 0; font-size: 1rem; }
.dialog-close { min-width: 36px; font-size: 1.25rem; line-height: 1; }
.dialog-body { display: grid; gap: 0.75rem; padding: 1rem; }
</style>
