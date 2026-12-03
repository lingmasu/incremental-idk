<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import type { ParticleId } from '../config'
import { NAMES } from '../config/names'
import type { GameSnapshot, ParticleSnapshot } from '../game/snapshot'

const props = defineProps<{ snapshot: GameSnapshot }>()
const emit = defineEmits<{ unlock: [particle: ParticleId]; condense: [] }>()
const selection = ref<ParticleId>()
const detail = ref<HTMLElement>()
const matrix = ref<HTMLElement>()
const positions = [
  ['up', 'charm', 'top', 'gluon', 'higgs'],
  ['down', 'strange', 'bottom', 'photon'],
  ['electron', 'muon', 'tau', 'Z'],
  ['electronNeutrino', 'muonNeutrino', 'tauNeutrino', 'W'],
] as const
const columns = [...NAMES.particleMatrix.generations, NAMES.particleGroups.gaugeBosons, NAMES.particleGroups.scalarBosons]

const entries = computed(() => new Map(props.snapshot.particles.map(particle => [particle.id, particle])))
const specimens = computed(() => {
  const cells = positions.flatMap((row, y) => row.map((id, x) => ({
    particle: entries.value.get(id)!,
    tone: x === 4 ? 'scalar' : x === 3 ? 'boson' : y < 2 ? 'quark' : 'lepton',
    row: y + 2, column: x + 2,
  })))
  const darkMatter = entries.value.get('darkMatter')
  if (darkMatter) cells.push({ particle: darkMatter, tone: 'dark', row: 6, column: 5 })
  return cells
})
const selected = computed(() => (selection.value && entries.value.get(selection.value)) ||
  props.snapshot.particles.find(particle => particle.available) || entries.value.get('up')!)
const reheat = computed(() => props.snapshot.stage.id === '0D')
const complete = computed(() => props.snapshot.stage.id === 'complete')
const currentGroup = computed(() => props.snapshot.particleGroups.find(group => group.id === props.snapshot.currentParticleGroup))
const selectedGroup = computed(() => props.snapshot.particleGroups.find(group => group.id === selected.value.unlockGroup)!)
const unlockedCount = computed(() => props.snapshot.particleGroups.reduce((sum, group) => sum + group.unlocked, 0))
const completedGroups = computed(() => props.snapshot.particleGroups.filter(group => group.unlocked === group.total).length)

function status(particle: ParticleSnapshot): string {
  if (particle.unlocked) return '已解锁'
  if (particle.canBuy) return '可解锁'
  return particle.available ? '资源不足' : '锁定'
}

async function select(id: ParticleId): Promise<void> {
  selection.value = id
  if (window.matchMedia('(max-width: 820px)').matches) {
    await nextTick()
    detail.value?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    detail.value?.focus({ preventScroll: true })
  }
}
</script>

<template>
  <section class="particle-workspace" aria-labelledby="particle-heading">
    <header class="catalog-header">
      <div>
        <h2 id="particle-heading">{{ NAMES.catalog }}</h2>
        <p v-if="currentGroup">当前目标 · {{ currentGroup.id }} {{ currentGroup.name }} · {{ currentGroup.unlocked }}/{{ currentGroup.total }}</p>
        <p v-else-if="complete">全部解锁 · 库存已带入{{ NAMES.nextStage }}</p>
        <p v-else>进入 0D {{ NAMES.stages['0D'] }}后开放解锁</p>
      </div>
      <dl class="catalog-resources" aria-label="合成资源">
        <div v-for="resource in snapshot.resources" :key="resource.id">
          <dt>{{ resource.name }}</dt><dd>{{ resource.amount }} {{ resource.symbol }}</dd>
        </div>
      </dl>
      <div class="progress-strip">
        <progress :value="unlockedCount" :max="snapshot.universe.totalTypes" aria-label="粒子解锁进度"></progress>
        <span>{{ unlockedCount }}/{{ snapshot.universe.totalTypes }} 种 · {{ completedGroups }}/{{ snapshot.particleGroups.length }} 组</span>
      </div>
    </header>

    <div class="catalog-body">
      <section ref="matrix" class="matrix-region" aria-labelledby="matrix-heading">
        <h3 id="matrix-heading">{{ NAMES.particleMatrix.standardModel }}</h3>
        <div class="matrix-scroll" tabindex="0" aria-labelledby="matrix-heading">
          <div class="matrix">
            <span v-for="(label, index) in columns" :key="index" class="column-label" :style="{ gridColumn: index + 2 }">{{ label }}</span>
            <span class="row-label quark-label">{{ NAMES.particleGroups.quarks }}</span>
            <span class="row-label lepton-label">{{ NAMES.particleGroups.leptons }}</span>
            <span v-if="entries.has('darkMatter')" class="outside-label">{{ NAMES.particleMatrix.outside }}</span>

            <button
              v-for="{ particle, tone, row, column } in specimens"
              :key="particle.id"
              type="button"
              class="specimen"
              :class="[`tone-${tone}`, {
                'is-locked': !particle.unlocked && !particle.available,
                'is-short': particle.available && !particle.canBuy,
                'is-ready': particle.canBuy,
              }]"
              :data-particle="particle.id"
              :style="{ gridRow: row, gridColumn: tone === 'dark' ? '5 / span 2' : column }"
              :aria-pressed="selected.id === particle.id"
              @click="select(particle.id)"
            >
              <span class="specimen-symbol" aria-hidden="true">{{ particle.symbol }}</span>
              <strong>{{ particle.name }}</strong>
              <span class="specimen-status">{{ status(particle) }}</span>
              <span v-if="particle.unlocked" class="specimen-stock">{{ particle.stock }} · +{{ particle.rate }}/秒</span>
            </button>
          </div>
        </div>
      </section>

      <section ref="detail" class="particle-detail" tabindex="-1" aria-labelledby="detail-heading">
        <header>
          <span class="detail-symbol" aria-hidden="true">{{ selected.symbol }}</span>
          <div>
            <h3 id="detail-heading">{{ selected.name }}</h3>
            <p>{{ selected.id === 'darkMatter' ? NAMES.particleMatrix.outside : selected.group }} · {{ status(selected) }}</p>
          </div>
          <button type="button" class="chrome-button back-matrix" @click="matrix?.scrollIntoView({ block: 'start' })">返回矩阵</button>
        </header>
        <dl>
          <div><dt>解锁组</dt><dd>{{ selectedGroup.id }} · {{ selectedGroup.name }}</dd></div>
          <div v-if="!selected.unlocked"><dt>解锁消耗</dt><dd>{{ selected.cost }} {{ NAMES.units.energy }} + {{ selected.stringCost }} {{ NAMES.resources.stringModes }}</dd></div>
          <div><dt>库存</dt><dd>{{ selected.stock }}</dd></div>
          <div><dt>自动产生</dt><dd>{{ selected.rate }} / 秒</dd></div>
          <div><dt>数量档位</dt><dd>{{ selected.tier }} / {{ selected.maxTier }}</dd></div>
        </dl>
        <p class="effect">
          <span>{{ selected.effect }}</span>
          <strong v-if="selected.unlocked && selected.bonus !== null">
            {{ selected.id === 'darkMatter' ? (complete ? '已生效' : '带入下一阶段') : '后续共振' }} +{{ selected.bonus }}%
          </strong>
        </p>
        <p v-if="!selected.unlocked && !reheat" class="muted">进入 0D {{ NAMES.stages['0D'] }}后按组解锁。</p>
        <p v-else-if="!selected.unlocked && !selected.available && currentGroup" class="muted">先完成 {{ currentGroup.id }} · {{ currentGroup.name }}，再按顺序开放后续组。</p>
        <p v-else-if="selected.available && selected.shortfall" class="shortfall">{{ selected.shortfall }}</p>
        <button
          v-if="!selected.unlocked"
          type="button"
          class="action-button unlock-particle"
          :disabled="!selected.canBuy"
          @click="emit('unlock', selected.id)"
        >解锁{{ selected.name }}</button>
        <button v-if="reheat" type="button" class="chrome-button condense-link" @click="emit('condense')">返回主界面凝聚{{ NAMES.resources.stringModes }}</button>
        <p v-if="currentGroup" class="next-group">
          {{ currentGroup.id === 'G5' ? '完成本组后自动进入下一阶段。' : '本组全部解锁后开放下一组。' }}
        </p>
      </section>
    </div>
  </section>
</template>

<style scoped>
.particle-workspace {
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  height: 100%;
  min-width: 0;
  pointer-events: auto;
  background: linear-gradient(140deg, #0a0c13df, #0b0d1661);
}
.catalog-header {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 0.5rem 1rem;
  padding: 0.8rem clamp(12px, 3vw, 34px) 0.64rem;
  border-bottom: 1px solid #8799bb30;
  background: #10131cc9;
}
.catalog-header h2, .catalog-header p, .catalog-resources { margin: 0; }
.catalog-header h2 { font-size: 1.25rem; }
.catalog-header p { margin-top: 0.28rem; color: #a8c8d8; font-size: 0.78rem; }
.catalog-resources { display: flex; gap: 0.85rem; }
.catalog-resources dt { color: var(--muted); font-size: 0.71rem; }
.catalog-resources dd { margin: 0.21rem 0 0; font: 0.8rem var(--mono); color: var(--accent); overflow-wrap: anywhere; }
.progress-strip { grid-column: 1 / -1; display: flex; gap: 0.7rem; align-items: center; font: 0.75rem var(--mono); }
.progress-strip progress { flex: 1; min-width: 0; height: 5px; accent-color: #80c1d0; }
.catalog-body {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(255px, 0.36fr);
  align-items: start;
  gap: clamp(14px, 2vw, 30px);
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 0.8rem clamp(12px, 3vw, 34px) 1rem;
  scrollbar-color: var(--border-strong) transparent;
}
.matrix-region { min-width: 0; }
.matrix-region h3 { margin: 0 0 0.64rem; font-size: 0.93rem; }
.matrix-scroll { overflow-x: auto; padding: 2px; scrollbar-width: thin; scrollbar-color: var(--border-strong) transparent; }
.matrix-scroll:focus-visible { outline-offset: -2px; }
.matrix {
  display: grid;
  min-width: 574px;
  grid-template-columns: 2.35rem repeat(5, minmax(0, 1fr));
  grid-template-rows: auto repeat(4, minmax(78px, clamp(78px, 11dvh, 116px))) 78px;
  gap: 0.45rem;
  padding-bottom: 2px;
}
.column-label, .row-label, .outside-label { align-self: center; justify-self: center; font-size: 0.73rem; color: #adc0cb; }
.column-label { grid-row: 1; padding-bottom: 0.26rem; }
.row-label { grid-column: 1; writing-mode: vertical-rl; letter-spacing: 0.15em; }
.quark-label { grid-row: 2 / span 2; color: #c2a3ee; }
.lepton-label { grid-row: 4 / span 2; color: #83d1ba; }
.outside-label { grid-column: 3 / span 2; grid-row: 6; justify-self: end; padding-right: 0.85rem; color: #b69adf; border-right: 1px solid #756591; }
.specimen {
  --tone: #c2a3ee;
  display: grid;
  grid-template-rows: 1fr auto auto auto;
  align-content: center;
  justify-items: center;
  min-width: 0;
  min-height: 0;
  padding: 0.3rem 0.18rem;
  border: 1px solid color-mix(in srgb, var(--tone) 26%, #252838);
  border-radius: 7px;
  background: color-mix(in srgb, var(--tone) 9%, #11131dd2);
  color: #ebe8ed;
  cursor: pointer;
}
.tone-lepton { --tone: #83d1ba; }
.tone-boson { --tone: #ffb189; }
.tone-scalar { --tone: #efcd7d; }
.tone-dark { --tone: #ae84e5; }
.specimen-symbol { align-self: center; color: var(--tone); font: 1.9rem/1 var(--mono); }
.specimen strong { align-self: center; font-size: 0.76rem; }
.specimen-status, .specimen-stock { font-size: 0.65rem; line-height: 1.22; }
.specimen-status { color: var(--muted); }
.specimen-stock { color: #a4d6c9; font-family: var(--mono); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; }
.is-locked { --tone: #8d94a3; background: #151823a8; color: #afb3bd; }
.is-locked .specimen-status::before { content: '⊘ '; }
.is-short { background: color-mix(in srgb, var(--tone) 5%, #11131dbb); }
.is-ready .specimen-status { color: var(--tone); }
.is-ready .specimen-status::before { content: '◇ '; }
.specimen:hover { border-color: var(--tone); }
.specimen[aria-pressed="true"] { outline: 2px solid var(--tone); outline-offset: -2px; }
.particle-detail {
  display: grid;
  gap: 0.68rem;
  min-width: 0;
  padding: 0.85rem;
  border: 1px solid #8192aa34;
  border-radius: 9px;
  background: #121621db;
  font-size: 0.79rem;
}
.particle-detail header { display: flex; align-items: center; gap: 0.65rem; }
.particle-detail h3, .particle-detail p, .particle-detail dl { margin: 0; }
.particle-detail h3 { font-size: 1.02rem; }
.particle-detail header p, .particle-detail dt, .next-group { color: var(--muted); }
.detail-symbol { color: var(--accent); font: 2rem/1 var(--mono); }
.particle-detail dl { display: grid; gap: 0.35rem; padding-block: 0.7rem; border-block: 1px solid #8192aa30; }
.particle-detail dl > div { display: flex; justify-content: space-between; gap: 0.45rem; }
.particle-detail dt { flex: none; }
.particle-detail dd { margin: 0; text-align: right; overflow-wrap: anywhere; }
.effect strong { margin-top: 0.32rem; display: block; color: var(--ok); }
.shortfall { color: var(--warn); }
.back-matrix { display: none; margin-left: auto; }
@media (max-width: 820px) {
  .catalog-body { grid-template-columns: minmax(0, 1fr); }
  .back-matrix { display: inline-flex; }
  .matrix { grid-template-rows: auto repeat(4, 78px) 72px; }
}
@media (max-width: 480px) {
  .catalog-header, .catalog-body { padding: 0.55rem; }
  .catalog-resources { display: grid; gap: 0.25rem; }
  .catalog-resources div { display: flex; gap: 0.22rem; align-items: baseline; }
  .catalog-resources dd { margin: 0; font-size: 0.7rem; }
}
</style>
