<script setup lang="ts">
defineProps<{
  gain: string
  hint: string
}>()

const emit = defineEmits<{ (event: 'excite'): void }>()
</script>

<template>
  <section class="card exciter-card">
    <button class="excite-button" type="button" @click="emit('excite')">
      <span class="excite-main">激发弦</span>
      <span class="excite-gain">+{{ gain }} 能量</span>
    </button>
    <p class="hint muted">{{ hint }}</p>
  </section>
</template>

<style scoped>
.exciter-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.65rem;
}

.excite-button {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.2rem;
  width: min(100%, 320px);
  padding: 1rem 1.5rem;
  border: none;
  border-radius: 999px;
  cursor: pointer;
  color: #06101f;
  background: linear-gradient(130deg, #7db4ff, #b28dff 55%, #7db4ff);
  background-size: 200% 200%;
  box-shadow: 0 12px 30px rgba(110, 168, 255, 0.35);
  transition:
    transform 120ms ease,
    box-shadow 160ms ease,
    background-position 400ms ease;
}

.excite-button:hover {
  background-position: 100% 50%;
  box-shadow: 0 16px 36px rgba(140, 160, 255, 0.45);
}

.excite-button:active {
  transform: scale(0.97);
}

.excite-main {
  font-size: 1.15rem;
  font-weight: 700;
  letter-spacing: 0.16em;
}

.excite-gain {
  font-size: 0.85rem;
  opacity: 0.8;
  font-variant-numeric: tabular-nums;
}

.hint {
  margin: 0;
  font-size: 0.8rem;
}
</style>
