<script setup lang="ts">
import { NAMES } from '../config/names'
import type { UpgradeSnapshot } from '../game/snapshot'
import type { UpgradeId } from '../config'

defineProps<{ upgrades: UpgradeSnapshot[] }>()
const emit = defineEmits<{ buy: [upgradeId: UpgradeId] }>()

const icons: Record<string, string> = {
  gravity: '◎',
  spacetimeCurvature: '⌁',
  strongForce: '◇',
  inflation: '↗',
}

function buttonLabel(upgrade: UpgradeSnapshot): string {
  if (!upgrade.unlocked) return upgrade.lockReason
  if (upgrade.maxed) return '已满级'
  return upgrade.canBuy ? '购买' : upgrade.shortfall
}
</script>

<template>
  <section class="upgrade-shop" aria-labelledby="upgrade-heading">
    <h2 id="upgrade-heading" class="bar-label">升级</h2>
    <div class="upgrade-list" role="region" aria-label="横向升级列表" tabindex="0">
      <article
        v-for="upgrade in upgrades"
        :key="upgrade.id"
        class="upgrade-item"
        :class="{ locked: !upgrade.unlocked, available: upgrade.canBuy }"
      >
        <div class="upgrade-head">
          <span class="upgrade-icon" aria-hidden="true">{{ icons[upgrade.id] ?? '◇' }}</span>
          <h3>{{ upgrade.name }}</h3>
          <span class="upgrade-level">{{ upgrade.level }}/{{ upgrade.maxLevel }}</span>
        </div>
        <p class="upgrade-desc">{{ upgrade.description }}</p>
        <div class="upgrade-actions">
          <span class="upgrade-cost">{{ upgrade.cost }} {{ NAMES.units.energy }}<span v-if="upgrade.stringCost !== '0'"> + {{ upgrade.stringCost }} {{ NAMES.resources.stringModes }}</span></span>
          <button
            class="buy-button"
            type="button"
            :aria-label="upgrade.canBuy ? `购买${upgrade.name}` : undefined"
            :disabled="!upgrade.canBuy"
            @click="emit('buy', upgrade.id)"
          >
            {{ buttonLabel(upgrade) }}
          </button>
        </div>
      </article>
    </div>
  </section>
</template>

<style scoped>
.upgrade-shop { min-width: 0; }
.upgrade-shop h2 { margin: 0 0 0.28rem; }
.upgrade-list {
  display: flex;
  gap: 0.6rem;
  overflow-x: auto;
  padding: 1px 1px 0.38rem;
  scrollbar-width: thin;
  scrollbar-color: var(--border-strong) transparent;
}
.upgrade-list:focus-visible { outline-offset: -2px; }
.upgrade-item {
  display: grid;
  grid-template-rows: auto 1fr auto;
  flex: 0 0 274px;
  min-width: 0;
  gap: 0.35rem;
  padding: 0.57rem 0.7rem;
  border-radius: 7px;
  border: 1px solid var(--border);
  background: linear-gradient(125deg, #151722d4, #10121aaa);
}
.upgrade-item.available { border-color: #704b3b; }
.upgrade-item.locked { background: #10121ab0; }
.upgrade-head,
.upgrade-actions {
  display: flex;
  align-items: center;
  gap: 0.45rem;
}
.upgrade-head h3 { margin: 0; font-size: 0.88rem; }
.locked h3 { color: #a6a4ab; }
.upgrade-icon {
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  border: 1px solid var(--border);
  border-radius: 4px;
  background: #1b1920;
  color: var(--accent);
  font-size: 1rem;
}
.locked .upgrade-icon { color: var(--muted); }
.upgrade-level { margin-left: auto; font: 0.71rem var(--mono); color: var(--muted); }
.upgrade-desc {
  margin: 0;
  color: var(--muted);
  font-size: 0.72rem;
  line-height: 1.4;
}
.upgrade-actions { justify-content: space-between; }
.upgrade-cost { color: #dfb9a8; font: 0.71rem var(--mono); overflow-wrap: anywhere; }
.locked .upgrade-cost { color: var(--muted); }
.buy-button {
  min-height: 25px;
  padding: 0.18rem 0.52rem;
  border: 1px solid #664536;
  border-radius: 4px;
  background: #261c1a;
  color: var(--accent);
  font-size: 0.69rem;
  cursor: pointer;
}
.buy-button:not(:disabled):hover { background: #39251e; }
.buy-button:disabled {
  border-color: var(--border);
  background: #11131a;
  color: var(--muted);
  cursor: default;
}
@media (max-width: 700px) {
  .upgrade-item { flex-basis: 207px; }
  .buy-button { min-height: 32px; }
}
@media (orientation: landscape) and (max-height: 480px),
       (max-width: 700px) and (max-height: 720px) {
  .upgrade-shop h2 { margin-bottom: 0.25rem; }
  .upgrade-list { padding-bottom: 0.22rem; }
  .upgrade-item { gap: 0.23rem; padding-block: 0.39rem; }
}
</style>
