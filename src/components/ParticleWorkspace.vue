<script setup lang="ts">
import { NAMES } from '../config/names'
import { computed } from 'vue'
import type { ParticleId } from '../config'
import type { GameSnapshot } from '../game/snapshot'

const props = defineProps<{ snapshot: GameSnapshot }>()
const emit = defineEmits<{ buy: [particle: ParticleId] }>()
const catalogLocked = computed(() => props.snapshot.stage.id !== '0D' && props.snapshot.stage.id !== 'complete')
const groups = computed(() => {
  const names = new Set(props.snapshot.particles.map(particle => particle.group))
  return Array.from(names, name => ({
    name,
    particles: props.snapshot.particles.filter(particle => particle.group === name),
  }))
})
</script>

<template>
  <section class="particle-workspace" aria-labelledby="particle-heading">
    <header class="particle-header">
      <div>
        <h2 id="particle-heading">{{ NAMES.catalog }}</h2>
        <p v-if="snapshot.stage.id === '0D'">{{ snapshot.stage.progressText }}已产生</p>
        <p v-else-if="snapshot.stage.id === 'complete'">库存已带入{{ NAMES.nextStage }}</p>
        <p v-else>到达{{ NAMES.stages['0D'] }}时开放粒子合成</p>
      </div>
      <dl class="particle-resources" aria-label="合成资源">
        <div v-for="resource in snapshot.resources" :key="resource.id">
          <dt>{{ resource.name }}</dt><dd>{{ resource.amount }} {{ resource.symbol }}</dd>
        </div>
      </dl>
    </header>
    <div class="particle-groups" tabindex="0" role="region" aria-label="粒子目录">
      <section v-for="group in groups" :key="group.name" class="particle-group">
        <h3>{{ group.name }}</h3>
        <div class="particle-grid">
          <article
            v-for="particle in group.particles"
            :key="particle.id"
            class="particle-card"
            :class="{ 'particle-locked': catalogLocked }"
            :data-particle="particle.id"
          >
            <div class="particle-card-head">
              <span aria-hidden="true">{{ particle.symbol }}</span>
              <h4>{{ particle.name }}</h4>
              <strong class="particle-stock" aria-label="库存">{{ particle.stock }}</strong>
            </div>
            <p>{{ particle.effect }}</p>
            <dl class="particle-price">
              <div><dt>每批</dt><dd>{{ snapshot.particlePrices.batch }} 个</dd></div>
              <div><dt>首次</dt><dd>{{ snapshot.particlePrices.first }} {{ NAMES.units.energy }} + 1 {{ NAMES.resources.stringModes }}</dd></div>
              <div><dt>重复</dt><dd>{{ snapshot.particlePrices.repeat }} {{ NAMES.units.energy }}</dd></div>
            </dl>
            <button
              v-if="snapshot.stage.id === '0D'"
              type="button"
              class="chrome-button particle-buy"
              :disabled="!particle.canBuy"
              :aria-label="particle.canBuy ? (particle.unlocked ? '再次产生' : '首次产生') + particle.name : undefined"
              @click="emit('buy', particle.id)"
            >
              {{ !particle.canBuy ? particle.shortfall : particle.unlocked ? '再产生一批' : '首次产生' }}
            </button>
            <p v-else-if="snapshot.stage.id === 'complete'" class="particle-state">已解锁 · 库存保留</p>
            <p v-else class="particle-lock-status"><span class="lock-icon" aria-hidden="true"></span>锁定 · 进入 0D {{ NAMES.stages['0D'] }}后开放</p>
          </article>
        </div>
      </section>
    </div>
  </section>
</template>

<style scoped>
.particle-workspace {
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  height: 100%;
  pointer-events: auto;
  background: linear-gradient(150deg, #0a0c13d9, #0a0c139e);
}
.particle-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 0.85rem var(--scene-inset);
  background: #10121acc;
}
.particle-header h2 { margin: 0; font-size: 1.18rem; }
.particle-header p { color: var(--muted); margin: 0.3rem 0 0; font-size: 0.75rem; }
.particle-resources { display: flex; gap: 0.95rem; margin: 0; min-width: 0; }
.particle-resources dt { color: var(--muted); font-size: 0.71rem; }
.particle-resources dd { margin: 0.21rem 0 0; color: var(--accent); font: 0.8rem var(--mono); overflow-wrap: anywhere; }
.particle-groups { overflow: auto; overscroll-behavior: contain; padding: 0 var(--scene-inset) 1rem; scrollbar-color: var(--border-strong) transparent; }
.particle-groups:focus-visible { outline-offset: -2px; }
.particle-group h3 { margin: 0.92rem 0 0.55rem; color: var(--muted); font-size: 0.76rem; }
.particle-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 208px), 1fr)); gap: 0.55rem; }
.particle-card {
  display: grid;
  min-width: 0;
  gap: 0.44rem;
  padding: 0.65rem;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: #10121ad9;
}
.particle-card-head { display: flex; align-items: center; gap: 0.45rem; }
.particle-card-head > span {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  flex: none;
  border: 1px solid #5a4038;
  border-radius: 5px;
  color: var(--accent);
  background: #241c21;
  font-family: var(--mono);
}
.particle-card-head h4 { margin: 0; font-size: 0.83rem; }
.particle-stock { margin-left: auto; color: var(--ok); font: 0.75rem var(--mono); overflow-wrap: anywhere; }
.particle-card p { margin: 0; color: var(--muted); font-size: 0.71rem; }
.particle-price { display: grid; gap: 0.16rem; margin: 0; font-size: 0.7rem; }
.particle-price div { display: flex; align-items: baseline; justify-content: space-between; gap: 0.3rem; }
.particle-price dt { color: var(--muted); flex: none; }
.particle-price dd { margin: 0; text-align: right; font-family: var(--mono); }
.particle-buy { margin-top: 0.18rem; border-color: #674938; color: var(--accent); white-space: normal; }
.particle-buy:disabled { color: var(--muted); border-color: var(--border); cursor: default; }
.particle-card .particle-state { color: var(--ok); }
.particle-locked { filter: saturate(0); }
.particle-locked .particle-card-head h4,
.particle-locked .particle-stock { color: #aaaab1; }
.particle-card .particle-lock-status {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  min-height: 33px;
  color: #b6b6bf;
}
.lock-icon {
  position: relative;
  flex: 0 0 auto;
  width: 10px;
  height: 8px;
  margin-top: 4px;
  border: 1px solid currentColor;
  border-radius: 2px;
}
.lock-icon::before {
  position: absolute;
  inset: -5px 1px auto;
  height: 4px;
  border: 1px solid currentColor;
  border-bottom: 0;
  border-radius: 4px 4px 0 0;
  content: '';
}
@media (max-height: 480px) {
  .particle-header { padding-block: 0.45rem; }
}
@media (max-width: 460px) {
  .particle-header { align-items: flex-start; gap: 0.45rem; }
  .particle-resources { flex-direction: column; gap: 0.3rem; }
  .particle-resources > div { display: flex; align-items: center; gap: 0.3rem; }
  .particle-resources dd { margin: 0; font-size: 0.7rem; }
  .particle-grid { grid-template-columns: repeat(auto-fit, minmax(min(100%, 146px), 1fr)); }
}
</style>
