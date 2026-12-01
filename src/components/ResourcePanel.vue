<script setup lang="ts">
import type { ResourceSnapshot } from '../game/snapshot'

defineProps<{ resources: ResourceSnapshot[] }>()
</script>

<template>
  <section class="card resource-card">
    <div class="resource-grid">
      <article v-for="resource in resources" :key="resource.id" class="resource-item">
        <span class="resource-symbol" aria-hidden="true">{{ resource.symbol }}</span>
        <div class="resource-body">
          <span class="resource-name">{{ resource.name }}</span>
          <strong class="resource-amount">{{ resource.amount }}</strong>
          <span class="resource-rate">+{{ resource.perSecond }} / 秒</span>
        </div>
      </article>
    </div>
  </section>
</template>

<style scoped>
.resource-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
  gap: 0.75rem;
}

.resource-item {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.75rem;
  border-radius: var(--radius-sm);
  background: rgba(110, 168, 255, 0.06);
  border: 1px solid rgba(110, 168, 255, 0.14);
}

.resource-symbol {
  display: grid;
  place-items: center;
  width: 2.4rem;
  height: 2.4rem;
  border-radius: 50%;
  font-weight: 700;
  color: #0a0f1c;
  background: linear-gradient(140deg, var(--accent), var(--accent-2));
}

.resource-body {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
}

.resource-name {
  font-size: 0.75rem;
  color: var(--muted);
  letter-spacing: 0.08em;
}

.resource-amount {
  font-size: 1.2rem;
  font-variant-numeric: tabular-nums;
}

.resource-rate {
  font-size: 0.75rem;
  color: var(--ok);
  font-variant-numeric: tabular-nums;
}
</style>
