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
const darkMatter = computed(() => entries.value.get('darkMatter'))
const specimens = computed(() =>
  positions.flatMap((row, y) => row.map((id, x) => ({
    particle: entries.value.get(id)!,
    tone: x === 4 ? 'scalar' : x === 3 ? 'boson' : y < 2 ? 'quark' : 'lepton',
    row: y + 2, column: x + 2,
  }))),
)
const selected = computed(() => (selection.value && entries.value.get(selection.value)) ||
  props.snapshot.particles.find(particle => particle.available) || entries.value.get('up')!)
const selectedTone = computed(() =>
  selected.value.id === 'darkMatter'
    ? 'dark'
    : (specimens.value.find(item => item.particle.id === selected.value.id)?.tone ?? 'quark'),
)
const reheat = computed(() => props.snapshot.stage.id === '0D')
const complete = computed(() => props.snapshot.stage.id === 'complete')
const currentGroup = computed(() => props.snapshot.particleGroups.find(group => group.id === props.snapshot.currentParticleGroup))
const selectedGroup = computed(() => props.snapshot.particleGroups.find(group => group.id === selected.value.unlockGroup)!)
const unlockedCount = computed(() => props.snapshot.particleGroups.reduce((sum, group) => sum + group.unlocked, 0))
const completedGroups = computed(() => props.snapshot.particleGroups.filter(group => group.unlocked === group.total).length)
const progressRatio = computed(() => Math.max(0, Math.min(1, unlockedCount.value / Math.max(1, props.snapshot.universe.totalTypes))))

function status(particle: ParticleSnapshot): string {
  if (particle.unlocked) return '已析出'
  if (particle.canBuy) return '可析出'
  return particle.available ? '资源不足' : '未开放'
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
      <div class="catalog-title-block">
        <span class="catalog-eyebrow">STANDARD MODEL · ATLAS</span>
        <h2 id="particle-heading">{{ NAMES.catalog }}</h2>
        <p v-if="currentGroup">当前目标 · {{ currentGroup.id }} {{ currentGroup.name }} · {{ currentGroup.unlocked }}/{{ currentGroup.total }}</p>
        <p v-else-if="complete">全部析出 · 库存已带入{{ NAMES.nextStage }}</p>
        <p v-else>进入 0D {{ NAMES.stages['0D'] }}后按组开放析出</p>
      </div>

      <dl class="catalog-resources" aria-label="合成资源">
        <div v-for="resource in snapshot.resources" :key="resource.id" class="catalog-res-pill">
          <dt>{{ resource.name }}</dt>
          <dd>{{ resource.amount }} <span>{{ resource.symbol }}</span></dd>
        </div>
      </dl>

      <div class="progress-strip">
        <div class="atlas-track" role="progressbar" aria-label="粒子解锁进度"
          :aria-valuenow="unlockedCount" aria-valuemin="0" :aria-valuemax="snapshot.universe.totalTypes">
          <div class="atlas-fill" :style="{ width: progressRatio * 100 + '%' }"></div>
        </div>
        <span>{{ unlockedCount }}/{{ snapshot.universe.totalTypes }} 种 · {{ completedGroups }}/{{ snapshot.particleGroups.length }} 组</span>
      </div>
    </header>

    <div class="catalog-body">
      <section ref="matrix" class="matrix-region" aria-labelledby="matrix-heading">
        <div class="matrix-head">
          <h3 id="matrix-heading">{{ NAMES.particleMatrix.standardModel }}</h3>
          <div class="group-pills" aria-label="粒子解锁组状态">
            <span
              v-for="group in snapshot.particleGroups"
              :key="group.id"
              class="group-pill"
              :class="{
                'is-done': group.unlocked === group.total,
                'is-current': group.id === snapshot.currentParticleGroup,
              }"
            >
              {{ group.id }} · {{ group.unlocked }}/{{ group.total }}
            </span>
          </div>
        </div>

        <div class="matrix-scroll" tabindex="0" aria-labelledby="matrix-heading">
          <div class="matrix">
            <span v-for="(label, index) in columns" :key="index" class="column-label" :style="{ gridColumn: index + 2 }">{{ label }}</span>
            <span class="row-label quark-label">{{ NAMES.particleGroups.quarks }}</span>
            <span class="row-label lepton-label">{{ NAMES.particleGroups.leptons }}</span>

            <button
              v-for="{ particle, tone, row, column } in specimens"
              :key="particle.id"
              type="button"
              class="specimen"
              :class="[`tone-${tone}`, {
                'is-unlocked': particle.unlocked,
                'is-locked': !particle.unlocked && !particle.available,
                'is-short': particle.available && !particle.canBuy,
                'is-ready': particle.canBuy,
              }]"
              :data-particle="particle.id"
              :style="{ gridRow: row, gridColumn: column }"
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

      <div class="catalog-side">
        <section ref="detail" class="particle-detail" :class="`tone-${selectedTone}`" tabindex="-1" aria-labelledby="detail-heading">
        <Transition name="detail-swap" mode="out-in">
          <div :key="selected.id" class="detail-inner">
            <header>
              <span class="detail-symbol-badge" aria-hidden="true">{{ selected.symbol }}</span>
              <div class="detail-title-wrap">
                <h3 id="detail-heading">{{ selected.name }}</h3>
                <p>{{ selected.id === 'darkMatter' ? NAMES.particleMatrix.outside : selected.category }} · {{ status(selected) }}</p>
              </div>
              <button type="button" class="chrome-button back-matrix" @click="matrix?.scrollIntoView({ block: 'start' })">返回矩阵</button>
            </header>

            <dl>
              <div><dt>所属组别</dt><dd>{{ selectedGroup.id }} · {{ selectedGroup.name }}</dd></div>
              <div v-if="!selected.unlocked"><dt>析出消耗</dt><dd class="is-gold-val">{{ selected.cost }} {{ NAMES.units.energy }} + {{ selected.stringCost }} {{ NAMES.resources.stringModes }}</dd></div>
              <div><dt>当前库存</dt><dd>{{ selected.stock }}</dd></div>
              <div><dt>自动产生</dt><dd class="is-sage-val">{{ selected.rate }} / 秒</dd></div>
            </dl>

            <div class="effect">
              <p>{{ selected.effect }}</p>
              <strong v-if="selected.unlocked && selected.bonus !== null">
                {{ complete ? '带入下一阶段' : NAMES.resources.energy + '产量' }} +{{ selected.bonus }}%
              </strong>
            </div>

            <p v-if="!selected.unlocked && !reheat" class="detail-note">进入 0D {{ NAMES.stages['0D'] }}后按组开放析出。</p>
            <p v-else-if="!selected.unlocked && !selected.available && currentGroup" class="detail-note">
              先完成 {{ currentGroup.id }} · {{ currentGroup.name }}，再按顺序开放后续组。
            </p>
            <p v-else-if="selected.available && selected.shortfall" class="shortfall">{{ selected.shortfall }}</p>

            <div class="detail-actions">
              <button
                v-if="!selected.unlocked"
                type="button"
                class="action-button unlock-particle"
                :disabled="!selected.canBuy"
                @click="emit('unlock', selected.id)"
              >
                解锁{{ selected.name }}
              </button>
              <button
                v-if="reheat"
                type="button"
                class="chrome-button condense-link"
                :disabled="!snapshot.manual.canCondenseOne"
                @click="emit('condense')"
              >
                凝聚 1 {{ NAMES.resources.stringModes }} · {{ snapshot.manual.singleCost }} {{ NAMES.units.energy }}
              </button>
            </div>

            <p v-if="currentGroup" class="next-group">
              {{ currentGroup.id === 'G5' ? '全部 18 种各达到 1,000 个后自动结算。' : '本组全部解锁后开放下一组。' }}
            </p>
          </div>
        </Transition>
      </section>

      <button
        v-if="darkMatter"
        type="button"
        class="dark-candidate-card tone-dark"
        :class="{
          'is-unlocked': darkMatter.unlocked,
          'is-locked': !darkMatter.unlocked && !darkMatter.available,
          'is-ready': darkMatter.canBuy,
        }"
        :data-particle="darkMatter.id"
        :aria-pressed="selected.id === darkMatter.id"
        @click="select(darkMatter.id)"
      >
        <span class="dark-card-eyebrow">
          <span>{{ NAMES.particleMatrix.outside }} · 特殊候选</span>
          <small>Beyond the Standard Model</small>
        </span>

        <span class="dark-card-main">
          <span class="dark-symbol-chip" aria-hidden="true">{{ darkMatter.symbol }}</span>
          <span class="dark-title-group">
            <strong>{{ darkMatter.name }}</strong>
            <span class="dark-status-tag" :class="{ 'is-ready': darkMatter.canBuy, 'is-unlocked': darkMatter.unlocked }">
              {{ status(darkMatter) }}
            </span>
          </span>
          <span class="dark-inspect-cue" aria-hidden="true">
            {{ selected.id === darkMatter.id ? '查看中' : '详情 ↗' }}
          </span>
        </span>

        <span class="dark-card-stats">
          <span>
            <small>库存</small>
            <b>{{ darkMatter.stock }}</b>
          </span>
          <span>
            <small>产生速率</small>
            <b class="is-rate">+{{ darkMatter.rate }}/秒</b>
          </span>
          <span v-if="darkMatter.unlocked && darkMatter.bonus !== null">
            <small>{{ complete ? '带入加成' : '产能加成' }}</small>
            <b class="is-bonus">+{{ darkMatter.bonus }}%</b>
          </span>
          <span v-else>
            <small>所属组别</small>
            <b>{{ darkMatter.unlockGroup }}</b>
          </span>
        </span>
      </button>
    </div>
    </div>
  </section>
</template>

<style scoped>
.particle-workspace {
  position: relative;
  z-index: 1;
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  height: calc(100% - 12px);
  margin: 6px 0;
  min-width: 0;
  pointer-events: auto;
  border-radius: var(--radius-xl);
  border: 1px solid var(--obs-border-strong);
  background: rgba(10, 12, 20, 0.80);
  backdrop-filter: blur(22px);
  -webkit-backdrop-filter: blur(22px);
  box-shadow: 0 22px 64px rgba(0, 0, 0, 0.52), inset 0 1px 0 rgba(255, 255, 255, 0.05);
  overflow: hidden;
}

.catalog-header {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 10px 18px;
  padding: 16px clamp(16px, 2.8vw, 30px) 13px;
  border-bottom: 1px solid var(--obs-border);
  background: rgba(12, 14, 22, 0.62);
}

.catalog-title-block h2,
.catalog-title-block p,
.catalog-resources {
  margin: 0;
}

.catalog-eyebrow {
  display: block;
  font: 500 10px/1.2 var(--mono);
  letter-spacing: 0.16em;
  color: var(--obs-gold);
  margin-bottom: 3px;
}

.catalog-header h2 {
  font-family: var(--font-serif);
  font-size: 1.32rem;
  font-weight: 500;
  letter-spacing: 0.06em;
  color: var(--obs-text);
}

.catalog-header p {
  margin-top: 4px;
  color: var(--obs-text-soft);
  font-size: 12px;
}

.catalog-resources {
  display: flex;
  align-items: center;
  gap: 10px;
}

.catalog-res-pill {
  padding: 7px 12px;
  border-radius: 11px;
  background: rgba(255, 255, 255, 0.03);
  border: 1px solid var(--obs-border);
}

.catalog-resources dt {
  color: var(--obs-text-dim);
  font-size: 10px;
  letter-spacing: 0.05em;
}

.catalog-resources dd {
  margin: 2px 0 0;
  font: 600 13px var(--mono);
  font-variant-numeric: tabular-nums;
  color: var(--obs-text);
  overflow-wrap: anywhere;
}

.catalog-resources dd span {
  color: var(--obs-gold);
  font-weight: 500;
  font-size: 11px;
}

.progress-strip {
  grid-column: 1 / -1;
  display: flex;
  gap: 12px;
  align-items: center;
  font: 11.5px var(--mono);
  color: var(--obs-text-soft);
}

.atlas-track {
  flex: 1;
  min-width: 0;
  height: 4px;
  border-radius: 999px;
  background: rgba(226, 214, 196, 0.10);
  overflow: hidden;
}

.atlas-fill {
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, var(--obs-ash-teal), var(--obs-gold));
  box-shadow: 0 0 10px color-mix(in srgb, var(--obs-gold) 45%, transparent);
  transition: width 280ms var(--ease-out-fluid);
}

.catalog-body {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(276px, 0.37fr);
  align-items: stretch;
  gap: clamp(16px, 2.2vw, 28px);
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 16px clamp(16px, 2.8vw, 30px) 20px;
  scrollbar-width: thin;
  scrollbar-color: var(--obs-border-strong) transparent;
}

.matrix-region {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.matrix-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 12px;
}

.matrix-region h3 {
  margin: 0;
  font-size: 13px;
  font-weight: 560;
  letter-spacing: 0.06em;
  color: var(--obs-text-soft);
}

.group-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}

.group-pill {
  padding: 2px 8px;
  border-radius: 999px;
  font: 10.5px var(--mono);
  color: var(--obs-text-dim);
  background: rgba(255, 255, 255, 0.025);
  border: 1px solid var(--obs-border);
}

.group-pill.is-current {
  color: var(--obs-gold-bright);
  border-color: var(--obs-border-gold);
  background: color-mix(in srgb, var(--obs-gold) 12%, transparent);
}

.group-pill.is-done {
  color: var(--obs-sage);
  border-color: color-mix(in srgb, var(--obs-sage) 36%, transparent);
  background: color-mix(in srgb, var(--obs-sage) 9%, transparent);
}

.matrix-scroll {
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  overflow-x: auto;
  padding: 2px 2px 0;
  scrollbar-width: thin;
  scrollbar-color: var(--obs-border-strong) transparent;
}

.matrix {
  flex: 1 1 auto;
  display: grid;
  min-width: 574px;
  grid-template-columns: 2.2rem repeat(5, minmax(0, 1fr));
  grid-template-rows: auto repeat(4, minmax(clamp(90px, 12.2dvh, 118px), 1fr));
  gap: 8px;
}

.column-label,
.row-label {
  align-self: center;
  justify-self: center;
  font-size: 11px;
  letter-spacing: 0.06em;
  color: var(--obs-text-dim);
}

.column-label {
  grid-row: 1;
  padding-bottom: 4px;
}

.row-label {
  grid-column: 1;
  writing-mode: vertical-rl;
  letter-spacing: 0.16em;
}

.quark-label {
  grid-row: 2 / span 2;
  color: #b7a2d4;
}

.lepton-label {
  grid-row: 4 / span 2;
  color: var(--obs-ash-teal);
}

/* Harmonized Muted Observatory Family Pigments */
.tone-quark { --tone: #b7a2d4; }
.tone-lepton { --tone: #7ebcb1; }
.tone-boson { --tone: #dfa377; }
.tone-scalar { --tone: var(--obs-gold-bright); }
.tone-dark { --tone: #9f96d1; }

.specimen {
  position: relative;
  display: grid;
  grid-template-rows: 1fr auto auto auto;
  align-content: center;
  justify-items: center;
  min-width: 0;
  min-height: 0;
  padding: 6px 5px;
  border: 1px solid color-mix(in srgb, var(--tone) 24%, rgba(226, 214, 196, 0.08));
  border-radius: 12px;
  background: color-mix(in srgb, var(--tone) 7%, rgba(15, 18, 28, 0.72));
  color: var(--obs-text);
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.22), inset 0 1px 0 rgba(255, 255, 255, 0.04);
  cursor: pointer;
  transition:
    transform 180ms var(--ease-out-fluid),
    border-color 180ms ease,
    background 180ms ease,
    box-shadow 200ms ease,
    opacity 180ms ease;
}

.specimen:hover {
  transform: translateY(-2px);
  border-color: color-mix(in srgb, var(--tone) 64%, transparent);
  background: color-mix(in srgb, var(--tone) 13%, rgba(20, 24, 36, 0.82));
  box-shadow: 0 10px 24px rgba(0, 0, 0, 0.34), 0 0 14px color-mix(in srgb, var(--tone) 16%, transparent);
}

.specimen:active {
  transform: translateY(0) scale(0.975);
}

.specimen[aria-pressed='true'] {
  border-color: color-mix(in srgb, var(--tone) 88%, white 10%);
  background: color-mix(in srgb, var(--tone) 16%, rgba(22, 26, 38, 0.88));
  box-shadow:
    0 0 0 1px color-mix(in srgb, var(--tone) 45%, transparent),
    0 10px 28px rgba(0, 0, 0, 0.38),
    inset 0 0 16px color-mix(in srgb, var(--tone) 10%, transparent);
}

.specimen-symbol {
  align-self: center;
  color: var(--tone);
  font: 500 1.56rem/1 var(--mono);
  text-shadow: 0 0 14px color-mix(in srgb, var(--tone) 26%, transparent);
}

.specimen strong {
  align-self: center;
  margin-top: 2px;
  font-size: 11.5px;
  font-weight: 560;
  color: var(--obs-text);
}

.specimen-status,
.specimen-stock {
  font-size: 10px;
  line-height: 1.25;
}

.specimen-status {
  color: var(--obs-text-dim);
}

.specimen-stock {
  color: var(--obs-sage);
  font-family: var(--mono);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 100%;
}

.specimen.is-locked {
  --tone: #7b8090;
  background: rgba(13, 15, 23, 0.56);
  border-color: rgba(226, 214, 196, 0.08);
  opacity: 0.68;
}
.specimen.is-locked:hover {
  opacity: 0.88;
}

.specimen.is-short {
  background: color-mix(in srgb, var(--tone) 5%, rgba(14, 17, 26, 0.68));
}

.specimen.is-ready {
  border-color: color-mix(in srgb, var(--tone) 56%, transparent);
  box-shadow:
    0 6px 20px rgba(0, 0, 0, 0.28),
    inset 0 0 16px color-mix(in srgb, var(--tone) 10%, transparent);
}
.specimen.is-ready .specimen-status {
  color: var(--tone);
  font-weight: 560;
}
.specimen.is-ready .specimen-status::before {
  content: '◇ ';
}

.specimen.is-unlocked .specimen-status {
  color: var(--obs-sage);
}

/* Right Column: Primary Detail + Auxiliary Dark Matter Candidate */
.catalog-side {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}

.particle-detail {
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding: 18px;
  border: 1px solid color-mix(in srgb, var(--tone) 28%, var(--obs-border));
  border-radius: var(--radius-lg);
  background:
    radial-gradient(circle at 90% 8%, color-mix(in srgb, var(--tone) 12%, transparent), transparent 55%),
    rgba(14, 17, 26, 0.72);
  box-shadow: 0 12px 34px rgba(0, 0, 0, 0.34), inset 0 1px 0 rgba(255, 255, 255, 0.05);
  font-size: 12.5px;
  transition: border-color 240ms ease;
}

.detail-inner {
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.particle-detail header {
  display: flex;
  align-items: center;
  gap: 12px;
}

.detail-symbol-badge {
  display: grid;
  place-items: center;
  width: 48px;
  height: 48px;
  flex: none;
  border-radius: 13px;
  border: 1px solid color-mix(in srgb, var(--tone) 42%, transparent);
  background: color-mix(in srgb, var(--tone) 12%, rgba(12, 14, 22, 0.8));
  color: var(--tone);
  font: 500 1.65rem/1 var(--mono);
  text-shadow: 0 0 14px color-mix(in srgb, var(--tone) 34%, transparent);
}

.detail-title-wrap {
  min-width: 0;
}

.particle-detail h3,
.particle-detail p,
.particle-detail dl {
  margin: 0;
}

.particle-detail h3 {
  font-family: var(--font-serif);
  font-size: 1.15rem;
  font-weight: 500;
  letter-spacing: 0.04em;
  color: var(--obs-text);
}

.particle-detail header p {
  margin-top: 3px;
  font-size: 11.5px;
  color: var(--obs-text-soft);
}

.particle-detail dl {
  display: grid;
  gap: 8px;
  padding: 12px 0;
  border-block: 1px solid var(--obs-border);
}

.particle-detail dl > div {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 10px;
}

.particle-detail dt {
  flex: none;
  font-size: 11.5px;
  color: var(--obs-text-dim);
}

.particle-detail dd {
  margin: 0;
  text-align: right;
  font: 500 12px var(--mono);
  font-variant-numeric: tabular-nums;
  color: var(--obs-text);
  overflow-wrap: anywhere;
}

.particle-detail dd.is-gold-val {
  color: var(--obs-gold-bright);
}

.particle-detail dd.is-sage-val {
  color: var(--obs-sage);
}

.effect {
  padding: 10px 12px;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.025);
  border: 1px solid var(--obs-border);
  line-height: 1.5;
  color: var(--obs-text-soft);
}

.effect strong {
  margin-top: 6px;
  display: block;
  font-family: var(--mono);
  color: var(--obs-sage);
}

.detail-note {
  font-size: 11.5px;
  color: var(--obs-text-dim);
  line-height: 1.45;
}

.shortfall {
  font-size: 11.5px;
  color: var(--obs-gold);
}

.detail-actions {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.next-group {
  margin-top: auto;
  font-size: 11px;
  color: var(--obs-text-dim);
  line-height: 1.45;
}

.back-matrix {
  display: none;
  margin-left: auto;
}

/* Auxiliary Beyond-Standard-Model Card (Restrained, Compact, Secondary to Primary Detail) */
.dark-candidate-card {
  flex: 0 0 auto;
  position: relative;
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 9px;
  padding: 11px 14px 12px;
  text-align: left;
  border-radius: 14px;
  border: 1px solid color-mix(in srgb, var(--tone) 24%, rgba(226, 214, 196, 0.08));
  background:
    radial-gradient(circle at 12% 14%, color-mix(in srgb, var(--tone) 10%, transparent), transparent 58%),
    rgba(13, 15, 24, 0.56);
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.24), inset 0 1px 0 rgba(255, 255, 255, 0.035);
  color: var(--obs-text);
  cursor: pointer;
  transition:
    transform 180ms var(--ease-out-fluid),
    border-color 200ms ease,
    background 200ms ease,
    box-shadow 220ms ease,
    opacity 180ms ease;
}

.dark-candidate-card:hover {
  transform: translateY(-1px);
  border-color: color-mix(in srgb, var(--tone) 54%, transparent);
  background:
    radial-gradient(circle at 12% 14%, color-mix(in srgb, var(--tone) 15%, transparent), transparent 60%),
    rgba(18, 21, 33, 0.72);
  box-shadow: 0 10px 26px rgba(0, 0, 0, 0.32), 0 0 14px color-mix(in srgb, var(--tone) 12%, transparent);
}

.dark-candidate-card:active {
  transform: scale(0.988);
}

.dark-candidate-card[aria-pressed='true'] {
  border-color: color-mix(in srgb, var(--tone) 68%, transparent);
  background:
    radial-gradient(circle at 12% 14%, color-mix(in srgb, var(--tone) 16%, transparent), transparent 62%),
    rgba(19, 22, 35, 0.78);
  box-shadow:
    0 0 0 1px color-mix(in srgb, var(--tone) 32%, transparent),
    0 10px 26px rgba(0, 0, 0, 0.34),
    inset 0 0 14px color-mix(in srgb, var(--tone) 8%, transparent);
}

.dark-candidate-card.is-ready {
  border-color: color-mix(in srgb, var(--tone) 48%, transparent);
  box-shadow: 0 6px 22px rgba(0, 0, 0, 0.28), inset 0 0 14px color-mix(in srgb, var(--tone) 9%, transparent);
}

.dark-candidate-card.is-locked {
  opacity: 0.78;
}

.dark-card-eyebrow {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 2px 8px;
  font-size: 10px;
  letter-spacing: 0.06em;
  color: color-mix(in srgb, var(--tone) 88%, var(--obs-text-soft));
}

.dark-card-eyebrow small {
  font: 9.5px var(--mono);
  letter-spacing: 0.04em;
  color: var(--obs-text-dim);
  opacity: 0.85;
}

.dark-card-main {
  display: flex;
  align-items: center;
  gap: 10px;
}

.dark-symbol-chip {
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  flex: none;
  border-radius: 10px;
  border: 1px solid color-mix(in srgb, var(--tone) 34%, transparent);
  background: color-mix(in srgb, var(--tone) 10%, rgba(11, 13, 21, 0.78));
  color: var(--tone);
  font: 500 1.2rem/1 var(--mono);
  text-shadow: 0 0 10px color-mix(in srgb, var(--tone) 26%, transparent);
}

.dark-title-group {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
  flex: 1;
}

.dark-title-group strong {
  font-size: 13px;
  font-weight: 560;
  color: var(--obs-text);
  letter-spacing: 0.02em;
}

.dark-status-tag {
  padding: 1px 7px;
  border-radius: 999px;
  font-size: 10px;
  color: var(--obs-text-dim);
  background: rgba(255, 255, 255, 0.03);
  border: 1px solid var(--obs-border);
  white-space: nowrap;
}

.dark-status-tag.is-ready {
  color: var(--tone);
  border-color: color-mix(in srgb, var(--tone) 46%, transparent);
  background: color-mix(in srgb, var(--tone) 12%, transparent);
}

.dark-status-tag.is-unlocked {
  color: var(--obs-sage);
  border-color: color-mix(in srgb, var(--obs-sage) 34%, transparent);
  background: color-mix(in srgb, var(--obs-sage) 9%, transparent);
}

.dark-inspect-cue {
  font-size: 10.5px;
  color: var(--obs-text-dim);
  flex: none;
  transition: color 180ms ease;
}

.dark-candidate-card:hover .dark-inspect-cue,
.dark-candidate-card[aria-pressed='true'] .dark-inspect-cue {
  color: color-mix(in srgb, var(--tone) 92%, white 8%);
}

.dark-card-stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  padding-top: 8px;
  border-top: 1px solid rgba(226, 214, 196, 0.08);
}

.dark-card-stats > span {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.dark-card-stats small {
  font-size: 9.5px;
  color: var(--obs-text-dim);
  letter-spacing: 0.04em;
}

.dark-card-stats b {
  font: 500 11px/1.2 var(--mono);
  font-variant-numeric: tabular-nums;
  color: var(--obs-text);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.dark-card-stats b.is-rate,
.dark-card-stats b.is-bonus {
  color: var(--obs-sage);
}

.detail-swap-enter-active,
.detail-swap-leave-active {
  transition: opacity 140ms ease, transform 160ms var(--ease-out-fluid);
}
.detail-swap-enter-from {
  opacity: 0;
  transform: translateY(4px);
}
.detail-swap-leave-to {
  opacity: 0;
  transform: translateY(-3px);
}

@media (max-width: 860px) {
  .catalog-body {
    grid-template-columns: minmax(0, 1fr);
    align-items: start;
  }
  .particle-detail {
    flex: none;
  }
  .back-matrix {
    display: inline-flex;
  }
  .matrix {
    grid-template-rows: auto repeat(4, minmax(86px, auto));
  }
}

@media (max-width: 520px) {
  .particle-workspace {
    border-radius: 14px;
    margin: 2px 0;
    height: calc(100% - 4px);
  }
  .catalog-header,
  .catalog-body {
    padding: 12px;
  }
  .catalog-header {
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
  }
  .catalog-resources {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (prefers-reduced-motion: reduce) {
  .specimen,
  .dark-candidate-card,
  .atlas-fill,
  .detail-swap-enter-active,
  .detail-swap-leave-active {
    transition: none;
  }
  .specimen:hover,
  .specimen:active,
  .dark-candidate-card:hover,
  .dark-candidate-card:active {
    transform: none;
  }
}
</style>
