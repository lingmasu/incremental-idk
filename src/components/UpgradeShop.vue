<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { NAMES } from '../config/names'
import type { GameSnapshot, UpgradeSnapshot } from '../game/snapshot'
import type { UpgradeId } from '../config'

type DirectiveId = UpgradeId | 'strings' | 'catalog'
interface Directive {
  id: DirectiveId
  tag: string
  title: string
  cost: string
  details: string
  status: string
  charge: number
  enabled: boolean
  primary?: boolean
  progressing?: boolean
  completed?: boolean
}

const props = defineProps<{
  snapshot: GameSnapshot
  feedback: { id: UpgradeId | 'strings'; message: string; seq?: number } | null
}>()
const emit = defineEmits<{ buy: [id: UpgradeId]; condense: []; catalog: [] }>()

const collapsed = ref(false)
const pulsing = ref<DirectiveId>()
const flareKey = ref(0)
const whisperMessage = ref('')
let pulseTimer: ReturnType<typeof setTimeout> | undefined
let whisperTimer: ReturnType<typeof setTimeout> | undefined

watch(
  () => [props.feedback?.seq, props.feedback?.id, props.feedback?.message] as const,
  ([, id, message]) => {
    if (pulseTimer !== undefined) clearTimeout(pulseTimer)
    if (whisperTimer !== undefined) clearTimeout(whisperTimer)
    if (!id || !message) return
    pulsing.value = undefined
    flareKey.value += 1
    // Re-trigger pulse cleanly on rapid consecutive clicks
    queueMicrotask(() => {
      pulsing.value = id
    })
    whisperMessage.value = message
    pulseTimer = setTimeout(() => {
      pulsing.value = undefined
    }, 440)
    whisperTimer = setTimeout(() => {
      whisperMessage.value = ''
    }, 2400)
  },
)

onBeforeUnmount(() => {
  if (pulseTimer !== undefined) clearTimeout(pulseTimer)
  if (whisperTimer !== undefined) clearTimeout(whisperTimer)
})

function price(cost: string): string {
  return cost + ' ' + NAMES.units.energy
}

function upgradeCard(upgrade: UpgradeSnapshot): Directive {
  const { id, name, maxed, unlocked, canBuy, level, maxLevel } = upgrade
  const progressing = id === 'inflation' && maxed && props.snapshot.stage.id === '0C'
  const completed = maxed && !progressing
  const tag =
    id === 'gravity'
      ? NAMES.theory + ' · ' + name
      : id === 'strongForce'
        ? '0B → 0C'
        : id === 'inflation'
          ? progressing
            ? '暴胀进行中'
            : maxed
              ? '已启动'
              : '未暴胀 · a = 1'
          : name + ' · Lv.' + level + '/' + maxLevel
  const title =
    id === 'spacetimeCurvature' && unlocked && !maxed
      ? '升级' + name + '至 Lv.' + (level + 1)
      : id === 'gravity' && maxed
        ? name + '已点亮'
        : progressing
          ? name + '中'
          : name
  return {
    id,
    tag,
    title,
    details: upgrade.description,
    cost: maxed
      ? id === 'gravity'
        ? '已点亮'
        : progressing
          ? props.snapshot.stage.progressText
          : '已满级'
      : price(upgrade.cost),
    status: maxed || canBuy ? '' : unlocked ? upgrade.shortfall : upgrade.lockReason,
    charge: progressing
      ? props.snapshot.stage.progress
      : id === 'spacetimeCurvature'
        ? level / maxLevel
        : maxed
          ? 1
          : upgrade.charge,
    enabled: canBuy,
    primary: id === 'strongForce' || id === 'inflation',
    progressing,
    completed,
  }
}

const cards = computed<Directive[]>(() => {
  const { stage, upgrades, manual, universe, universeVisual, currentParticleGroup } = props.snapshot
  const result = upgrades.map(upgradeCard)
  if (stage.id === '0A') {
    const { expansion } = manual
    result.push({
      id: 'expansion',
      tag: '0A → 0B',
      title: '触发' + NAMES.upgrades.expansion,
      cost: price(expansion.cost),
      details: '展开度规空间，进入' + NAMES.stages['0B'],
      status: manual.gravityRequired ? '先购买' + NAMES.forces.gravity : expansion.shortfall,
      charge: expansion.charge,
      enabled: expansion.canBuy,
      primary: true,
    })
  }
  if (stage.id === '0C' || stage.id === '0D') {
    result.push({
      id: 'strings',
      tag: NAMES.resources.stringModes + ' · ' + universeVisual.stringModesHeld + ' 持有',
      title: '凝聚 ' + NAMES.resources.stringModes + ' +1',
      cost: price(manual.singleCost),
      details: '单次凝聚，价格随累计数量上涨',
      status: manual.stringsRemaining === 0 ? '累计额度已满' : manual.canCondenseOne ? '' : '能量不足',
      charge: universeVisual.stringModesHeld / universe.totalTypes,
      enabled: manual.canCondenseOne,
    })
  }
  if (stage.id === '0D') {
    const unlocked = universeVisual.unlockedParticles.length
    result.push({
      id: 'catalog',
      tag: NAMES.stages['0D'] + ' · ' + unlocked + '/' + universe.totalTypes + ' 种',
      title: NAMES.catalog,
      cost: currentParticleGroup ?? '已全解锁',
      details: '查看库存与产量，按组析出粒子',
      status: '',
      charge: unlocked / universe.totalTypes,
      enabled: true,
      primary: true,
    })
  }
  return result
})

const hasReadyAction = computed(() => cards.value.some((card) => card.enabled && card.id !== 'catalog'))

function activate(id: DirectiveId): void {
  if (id === 'strings') emit('condense')
  else if (id === 'catalog') emit('catalog')
  else emit('buy', id)
}
</script>

<template>
  <aside class="right-directives scene-overlay" :class="{ 'is-collapsed': collapsed }" aria-labelledby="upgrade-heading">
    <div class="rail-whisper-slot" aria-hidden="true">
      <Transition name="whisper-float">
        <div v-if="whisperMessage" :key="flareKey" class="rail-whisper">
          <i></i><span>{{ whisperMessage }}</span>
        </div>
      </Transition>
    </div>

    <div class="rail-header">
      <button
        type="button"
        class="rail-toggle"
        :class="{ 'has-ready': collapsed && hasReadyAction }"
        :aria-label="collapsed ? '展开演化指令' : '收起演化指令'"
        :aria-expanded="!collapsed"
        aria-controls="directive-rail"
        @click="collapsed = !collapsed"
      >
        <span class="toggle-chevron" :class="{ 'is-collapsed': collapsed }" aria-hidden="true">▸</span>
        <span id="upgrade-heading" class="rail-title">演化指令</span>
        <i v-if="collapsed && hasReadyAction" class="ready-dot" aria-hidden="true"></i>
      </button>
    </div>

    <Transition name="rail-fold">
      <div v-show="!collapsed" id="directive-rail" class="rail-body" :inert="collapsed">
        <TransitionGroup tag="div" name="directive-flow" class="directive-list" appear>
          <div
            v-for="(card, index) in cards"
            :key="card.id"
            class="directive-row"
            :style="{ '--card-i': index }"
          >
            <button
              type="button"
              class="directive-btn"
              :id="card.id === 'strings' ? 'condense-one' : undefined"
              :data-directive="card.id"
              :class="{
                'is-primary': card.primary && !card.completed,
                'is-progressing': card.progressing,
                'is-completed': card.completed,
                'is-locked-state': !card.enabled && !card.completed && !card.progressing,
                'is-ready-pulse': card.enabled && card.id !== 'catalog',
                'is-just-triggered': pulsing === card.id,
              }"
              :disabled="!card.enabled"
              :aria-label="
                card.enabled && card.id !== 'catalog' && card.id !== 'strings' && card.id !== 'expansion'
                  ? '购买' + NAMES.upgrades[card.id]
                  : card.title
              "
              :aria-describedby="'directive-' + card.id + '-cost directive-' + card.id + '-details'"
              @click="activate(card.id)"
            >
              <span
                aria-hidden="true"
                class="charge-fill"
                :class="{
                  warm: card.primary && !card.completed,
                  progressing: card.progressing,
                }"
                :style="{ width: Math.max(0, Math.min(1, card.charge)) * 100 + '%' }"
              ></span>

              <span class="directive-head">
                <span class="directive-tag">
                  <i v-if="card.completed" class="check-mark" aria-hidden="true">✓</i>
                  <i v-else-if="card.enabled && card.id !== 'catalog'" class="ready-spark" aria-hidden="true"></i>
                  {{ card.tag }}
                </span>
                <span :id="'directive-' + card.id + '-cost'" class="directive-cost" :class="{ 'is-affordable': card.enabled }">
                  {{ card.cost }}
                </span>
              </span>

              <strong>{{ card.title }}</strong>

              <span :id="'directive-' + card.id + '-details'" class="directive-details">
                <span v-if="!card.completed" class="details-copy">{{ card.details }}</span>
                <small v-if="card.status" class="status-hint">{{ card.status }}</small>
              </span>

              <span v-if="card.progressing" aria-hidden="true" class="inline-progress-track">
                <span class="inline-progress-fill" :style="{ width: Math.max(0, Math.min(1, card.charge)) * 100 + '%' }"></span>
              </span>
            </button>
          </div>
        </TransitionGroup>
      </div>
    </Transition>

    <p class="sr-only" role="status">{{ feedback?.message }}</p>
  </aside>
</template>

<style scoped>
.right-directives {
  position: absolute;
  right: 0;
  top: 52%;
  transform: translateY(-48%);
  width: min(278px, 31vw);
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 8px;
  pointer-events: none;
  transition: width 260ms var(--ease-out-fluid);
}

.rail-whisper-slot {
  position: relative;
  min-height: 24px;
  display: flex;
  justify-content: flex-end;
  align-items: flex-end;
  pointer-events: none;
}

.rail-whisper {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 100%;
  padding: 4px 11px;
  border-radius: 999px;
  font-size: 11px;
  color: var(--obs-gold-bright);
  background: rgba(12, 15, 24, 0.72);
  border: 1px solid var(--obs-border-gold);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.32);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.rail-whisper i {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--obs-gold-bright);
  box-shadow: 0 0 8px var(--obs-gold);
  flex: none;
}

.whisper-float-enter-active {
  transition: opacity 220ms var(--ease-out-fluid), transform 260ms var(--ease-out-fluid);
}
.whisper-float-leave-active {
  transition: opacity 260ms ease, transform 280ms ease;
}
.whisper-float-enter-from {
  opacity: 0;
  transform: translateY(7px) scale(0.96);
}
.whisper-float-leave-to {
  opacity: 0;
  transform: translateY(-6px);
}

.rail-header {
  display: flex;
  align-items: center;
  justify-content: flex-end;
}

.rail-toggle {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px 4px 8px;
  border-radius: 999px;
  color: var(--obs-text-soft);
  background: rgba(12, 14, 21, 0.50);
  border: 1px solid var(--obs-border);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.22);
  pointer-events: auto;
  cursor: pointer;
  transition: color 180ms ease, border-color 180ms ease, background 180ms ease, transform 130ms ease;
}

.rail-toggle:hover {
  color: var(--obs-text);
  background: var(--obs-surface-hover);
  border-color: var(--obs-border-strong);
}

.rail-toggle:active {
  transform: scale(0.96);
}

.rail-toggle.has-ready {
  color: var(--obs-gold-bright);
  border-color: var(--obs-border-gold);
}

.toggle-chevron {
  display: inline-block;
  font-size: 10px;
  line-height: 1;
  transition: transform 220ms var(--ease-out-fluid);
}

.toggle-chevron.is-collapsed {
  transform: rotate(180deg);
}

.rail-title {
  font-size: 11px;
  font-weight: 500;
  letter-spacing: 0.1em;
}

.ready-dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--obs-gold-bright);
  box-shadow: 0 0 8px var(--obs-gold);
  animation: ready-dot-pulse 2.2s ease-in-out infinite;
}

.rail-body {
  display: grid;
  grid-template-rows: 1fr;
  transition:
    opacity 260ms var(--ease-out-fluid),
    transform 280ms var(--ease-out-fluid),
    grid-template-rows 280ms var(--ease-out-fluid);
}

.rail-fold-enter-from,
.rail-fold-leave-to {
  grid-template-rows: 0fr;
  opacity: 0;
  transform: translateX(12px);
}

.rail-fold-enter-active,
.rail-fold-leave-active {
  overflow: clip;
}

.directive-list {
  position: relative;
  display: flex;
  flex-direction: column;
  min-height: 0;
  gap: 10px;
  padding: 2px 0 4px 6px;
}

.directive-row {
  width: 100%;
}

.directive-flow-move {
  transition: transform 320ms var(--ease-out-fluid);
}
.directive-flow-enter-active {
  transition:
    transform 340ms var(--ease-out-fluid) calc(var(--card-i, 0) * 35ms),
    opacity 280ms ease calc(var(--card-i, 0) * 35ms);
}
.directive-flow-leave-active {
  position: absolute;
  left: 6px;
  right: 0;
  pointer-events: none;
  transition: transform 240ms var(--ease-out-fluid), opacity 200ms ease;
}
.directive-flow-leave-active .directive-btn {
  pointer-events: none;
}
.directive-flow-enter-from {
  transform: translateX(14px) scale(0.985);
  opacity: 0;
}
.directive-flow-leave-to {
  transform: translateX(12px) scale(0.97);
  opacity: 0;
}

.directive-btn {
  position: relative;
  width: 100%;
  text-align: left;
  padding: 13px 15px 12px;
  border-radius: 15px;
  background: var(--obs-surface);
  border: 1px solid var(--obs-border);
  backdrop-filter: blur(18px);
  -webkit-backdrop-filter: blur(18px);
  box-shadow:
    0 10px 28px rgba(0, 0, 0, 0.32),
    inset 0 1px 0 rgba(255, 255, 255, 0.05);
  overflow: hidden;
  transition:
    transform 200ms var(--ease-out-fluid),
    border-color 240ms ease,
    background 220ms ease,
    box-shadow 260ms ease,
    opacity 240ms ease,
    padding 240ms var(--ease-out-fluid);
  cursor: pointer;
  pointer-events: auto;
}

/* Soft diagonal glass sheen on hover */
.directive-btn::after {
  content: '';
  position: absolute;
  inset: -40% -20%;
  background: linear-gradient(
    115deg,
    transparent 38%,
    rgba(255, 255, 255, 0.055) 50%,
    transparent 62%
  );
  transform: translateX(-110%);
  pointer-events: none;
  transition: transform 620ms var(--ease-out-fluid);
}

.directive-btn:not(:disabled):is(:hover, :focus-visible)::after {
  transform: translateX(110%);
}

.directive-btn:disabled {
  cursor: default;
}

.directive-btn:not(:disabled):is(:hover, :focus-visible) {
  transform: translateX(-4px);
  background: var(--obs-surface-hover);
  border-color: var(--obs-border-strong);
  box-shadow:
    0 14px 34px rgba(0, 0, 0, 0.42),
    inset 0 1px 0 rgba(255, 255, 255, 0.08);
}

.directive-btn:not(:disabled):active {
  transform: translateX(-2px) scale(0.982);
}

/* State 1: Locked / Shortfall (quiet, recessed) */
.directive-btn.is-locked-state {
  background: rgba(11, 13, 20, 0.46);
  border-color: rgba(226, 214, 196, 0.08);
  opacity: 0.78;
}

/* State 2: Primary & Ready to Trigger (alive, breathing golden aura) */
.directive-btn.is-primary {
  border-color: color-mix(in srgb, var(--obs-gold) 32%, transparent);
}
.directive-btn.is-primary:not(:disabled):is(:hover, :focus-visible) {
  border-color: color-mix(in srgb, var(--obs-gold-bright) 68%, transparent);
}

.directive-btn.is-ready-pulse {
  border-color: color-mix(in srgb, var(--obs-gold) 52%, transparent);
  background: color-mix(in srgb, var(--obs-gold) 5%, var(--obs-surface));
  animation: directive-breathe 3.6s ease-in-out infinite;
}

.directive-btn.is-ready-pulse:not(:disabled):is(:hover, :focus-visible) {
  border-color: color-mix(in srgb, var(--obs-gold-bright) 78%, transparent);
  box-shadow:
    0 14px 36px rgba(0, 0, 0, 0.42),
    0 0 22px color-mix(in srgb, var(--obs-gold) 16%, transparent),
    inset 0 0 20px color-mix(in srgb, var(--obs-gold) 9%, transparent);
}

/* State 3: Progressing (e.g., 0C Spatial Inflation active) */
.directive-btn.is-progressing {
  border-color: color-mix(in srgb, var(--obs-ash-teal) 44%, transparent);
  background: color-mix(in srgb, var(--obs-ash-teal) 6%, rgba(14, 18, 28, 0.68));
}

/* State 4: Completed / Maxed (gracefully recedes into compact matte badge) */
.directive-btn.is-completed {
  padding: 9px 14px;
  border-color: rgba(226, 214, 196, 0.09);
  background: rgba(11, 14, 21, 0.42);
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.2);
  opacity: 0.66;
}
.directive-btn.is-completed strong {
  font-size: 12.5px;
  color: var(--obs-text-soft);
}
.directive-btn.is-completed .directive-tag {
  color: var(--obs-sage);
}
.directive-btn.is-completed .directive-cost {
  color: var(--obs-sage);
}

/* State 5: Purchase / Trigger Flare */
.directive-btn.is-just-triggered,
.directive-btn.is-just-triggered:not(:disabled):hover {
  animation: directive-flare 440ms var(--ease-out-fluid);
}

.charge-fill {
  position: absolute;
  inset: 0 auto 0 0;
  background: linear-gradient(
    90deg,
    color-mix(in srgb, var(--obs-mist-blue) 18%, transparent),
    color-mix(in srgb, var(--obs-mist-blue) 3%, transparent)
  );
  pointer-events: none;
  transition: width 300ms var(--ease-out-fluid);
}
.charge-fill.warm {
  background: linear-gradient(
    90deg,
    color-mix(in srgb, var(--obs-gold) 20%, transparent),
    color-mix(in srgb, var(--obs-gold) 3%, transparent)
  );
}
.charge-fill.progressing {
  background: linear-gradient(
    90deg,
    color-mix(in srgb, var(--obs-ash-teal) 22%, transparent),
    color-mix(in srgb, var(--obs-gold) 12%, transparent)
  );
}
.is-completed .charge-fill {
  opacity: 0.25;
}

.directive-head {
  position: relative;
  display: flex;
  justify-content: space-between;
  gap: 8px;
  align-items: center;
  margin-bottom: 5px;
}

.directive-tag {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--obs-mist-blue);
  font: 500 10px/1.2 var(--mono);
  letter-spacing: 0.1em;
}
.is-primary .directive-tag {
  color: var(--obs-gold);
}

.check-mark {
  font-style: normal;
  font-size: 10px;
  color: var(--obs-sage);
}

.ready-spark {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--obs-gold-bright);
  box-shadow: 0 0 8px var(--obs-gold);
  flex: none;
}

.directive-cost {
  color: var(--obs-text-soft);
  font: 500 11px/1.2 var(--mono);
  font-variant-numeric: tabular-nums;
  flex-shrink: 0;
  transition: color 200ms ease;
}
.directive-cost.is-affordable {
  color: var(--obs-gold-bright);
}

.directive-btn strong {
  position: relative;
  display: block;
  color: var(--obs-text);
  font-size: 13.5px;
  font-weight: 560;
  letter-spacing: 0.015em;
  line-height: 1.3;
}

.directive-details {
  position: relative;
  display: block;
  margin-top: 3px;
  color: var(--obs-text-soft);
  font-size: 11px;
  line-height: 1.44;
}
.is-completed .directive-details {
  margin-top: 0;
}

.status-hint {
  display: block;
  margin-top: 4px;
  font-size: 10.5px;
  color: var(--obs-gold);
  opacity: 0.92;
}

.inline-progress-track {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 2px;
  background: rgba(226, 214, 196, 0.09);
  pointer-events: none;
}
.inline-progress-fill {
  display: block;
  height: 100%;
  background: linear-gradient(90deg, var(--obs-ash-teal), var(--obs-gold-bright));
  box-shadow: 0 0 8px var(--obs-gold);
  transition: width 240ms linear;
}

@keyframes directive-breathe {
  0%, 100% {
    box-shadow:
      0 10px 28px rgba(0, 0, 0, 0.34),
      inset 0 0 14px color-mix(in srgb, var(--obs-gold) 6%, transparent),
      inset 0 1px 0 rgba(255, 255, 255, 0.06);
  }
  50% {
    box-shadow:
      0 10px 32px rgba(0, 0, 0, 0.38),
      0 0 16px color-mix(in srgb, var(--obs-gold) 12%, transparent),
      inset 0 0 22px color-mix(in srgb, var(--obs-gold) 11%, transparent),
      inset 0 1px 0 rgba(255, 255, 255, 0.08);
  }
}

@keyframes directive-flare {
  0% {
    border-color: var(--obs-gold-bright);
    box-shadow:
      0 0 24px color-mix(in srgb, var(--obs-gold) 38%, transparent),
      inset 0 0 24px color-mix(in srgb, var(--obs-gold) 22%, transparent);
    transform: translateX(-3px) scale(0.988);
  }
  100% {
    border-color: var(--obs-border-gold);
    box-shadow: 0 10px 28px rgba(0, 0, 0, 0.34);
    transform: translateX(0) scale(1);
  }
}

@keyframes ready-dot-pulse {
  0%, 100% { opacity: 0.65; transform: scale(0.9); }
  50% { opacity: 1; transform: scale(1.2); }
}

@media (max-height: 620px), (max-width: 760px) {
  .right-directives {
    top: auto;
    bottom: 6px;
    transform: none;
    width: min(216px, 43vw);
  }
  .rail-whisper-slot {
    min-height: 18px;
  }
  .directive-list {
    max-height: min(44dvh, 300px);
    overflow-y: auto;
    padding: 2px 2px 4px 4px;
    scrollbar-width: thin;
  }
  .directive-btn {
    padding: 9px 11px;
    border-radius: 12px;
  }
  .directive-btn strong { font-size: 12.5px; }
  .directive-details { font-size: 10.5px; }
}

@media (prefers-reduced-motion: reduce) {
  .right-directives,
  .rail-toggle,
  .toggle-chevron,
  .rail-body,
  .directive-btn,
  .directive-btn::after,
  .charge-fill,
  .inline-progress-fill,
  .directive-flow-move,
  .directive-flow-enter-active,
  .directive-flow-leave-active,
  .whisper-float-enter-active,
  .whisper-float-leave-active {
    transition: none;
    animation: none;
  }
  .directive-btn.is-ready-pulse,
  .directive-btn.is-just-triggered,
  .ready-dot {
    animation: none;
  }
  .directive-btn:not(:disabled):is(:hover, :focus-visible, :active) {
    transform: none;
  }
}
</style>
