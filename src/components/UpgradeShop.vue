<script setup lang="ts">
import type { UpgradeSnapshot } from '../game/snapshot'

defineProps<{ upgrades: UpgradeSnapshot[] }>()

const emit = defineEmits<{ (event: 'buy', upgradeId: string): void }>()

function buttonLabel(upgrade: UpgradeSnapshot): string {
  if (!upgrade.unlocked) {
    return upgrade.requiresUpgradeName
      ? `${upgrade.requiresUpgradeName}后开放`
      : `${upgrade.unlockStageName}解锁`
  }
  if (upgrade.maxed) return '已满级'
  return '购买'
}
</script>

<template>
  <section class="card shop-card">
    <header class="card-head">
      <h3>升级</h3>
      <span class="muted">自动生产与手动效率</span>
    </header>

    <div class="upgrade-list">
      <article
        v-for="upgrade in upgrades"
        :key="upgrade.id"
        class="upgrade-item"
        :class="{ locked: !upgrade.unlocked, maxed: upgrade.maxed }"
      >
        <div class="upgrade-info">
          <h4>
            {{ upgrade.name }}
            <span class="upgrade-level">Lv.{{ upgrade.level }} / {{ upgrade.maxLevel }}</span>
          </h4>
          <p class="upgrade-desc">{{ upgrade.description }}</p>
          <p class="upgrade-cost">价格：{{ upgrade.cost }} {{ upgrade.currencyName }}</p>
        </div>
        <button
          class="buy-button"
          type="button"
          :disabled="!upgrade.canBuy"
          @click="emit('buy', upgrade.id)"
        >
          {{ buttonLabel(upgrade) }}
        </button>
      </article>
    </div>
  </section>
</template>

<style scoped>
.upgrade-list {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
}

.upgrade-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  padding: 0.8rem 0.9rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border);
  background: rgba(255, 255, 255, 0.02);
  transition:
    border-color 160ms ease,
    background 160ms ease;
}

.upgrade-item:hover {
  border-color: rgba(110, 168, 255, 0.35);
  background: rgba(110, 168, 255, 0.05);
}

.upgrade-item.locked {
  opacity: 0.45;
}

.upgrade-item.maxed {
  border-color: rgba(87, 214, 162, 0.35);
}

.upgrade-info {
  min-width: 0;
}

.upgrade-info h4 {
  display: flex;
  align-items: baseline;
  gap: 0.5rem;
  margin: 0 0 0.25rem;
  font-size: 1rem;
}

.upgrade-level {
  font-size: 0.75rem;
  font-weight: 400;
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}

.upgrade-desc {
  margin: 0 0 0.3rem;
  font-size: 0.82rem;
  color: var(--muted);
}

.upgrade-cost {
  margin: 0;
  font-size: 0.82rem;
  color: var(--accent);
  font-variant-numeric: tabular-nums;
}

.buy-button {
  flex-shrink: 0;
  min-width: 5.5rem;
  padding: 0.5rem 0.9rem;
  border-radius: 999px;
  border: 1px solid rgba(110, 168, 255, 0.4);
  background: rgba(110, 168, 255, 0.12);
  color: var(--text);
  font-size: 0.85rem;
  cursor: pointer;
  transition:
    background 160ms ease,
    transform 120ms ease,
    opacity 160ms ease;
}

.buy-button:not(:disabled):hover {
  background: rgba(110, 168, 255, 0.25);
}

.buy-button:not(:disabled):active {
  transform: scale(0.96);
}

.buy-button:disabled {
  cursor: not-allowed;
  opacity: 0.4;
}
</style>
