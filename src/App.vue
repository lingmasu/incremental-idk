<script setup lang="ts">
import { NAMES } from './config/names'
import { storeToRefs } from 'pinia'
import { nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { isDecimals, type ParticleId, type UpgradeId } from './config'
import BgmPlayer from './components/BgmPlayer.vue'
import DevPanel from './components/DevPanel.vue'
import GameDialog from './components/GameDialog.vue'
import ParticleWorkspace from './components/ParticleWorkspace.vue'
import SavePanel from './components/SavePanel.vue'
import UniverseScene from './components/UniverseScene.vue'
import UpgradeShop from './components/UpgradeShop.vue'
import type { VisualQuality } from './components/universeScene'
import type { ExperimentStatus, VisualScheme } from './components/universeExperiment'
import { stageTransitions, type StageTransition } from './components/universeTimeline'
import { useGameStore } from './stores/game'

const store = useGameStore()
const { snapshot, autoSaveEnabled, lastSavedAt, saveMessage, loadError, storagePersistent, decimals,
  offlineSummary, phaseTransition } =
  storeToRefs(store)

const scene = ref<InstanceType<typeof UniverseScene> | null>(null)
const saves = ref<InstanceType<typeof GameDialog> | null>(null)
const settings = ref<InstanceType<typeof GameDialog> | null>(null)
const theory = ref<InstanceType<typeof GameDialog> | null>(null)
const developer = ref<InstanceType<typeof GameDialog> | null>(null)
const devButton = ref<HTMLButtonElement | null>(null)
const viewport = ref<HTMLElement | null>(null)
const showParticles = ref(false)
const visualQuality = ref<VisualQuality>('auto')
const visualScheme = ref<VisualScheme>('A')
const comparisonLocked = ref(false)
const experimentStatus = ref<ExperimentStatus>('loading')
const chapterVisible = ref(false)
const directorCaption = ref<number | null>(null)
const transition = ref<{ effect: StageTransition; preview: boolean } | null>(null)
type PurchaseTarget = { type: 'upgrade'; id: UpgradeId } | { type: 'particle'; id: ParticleId }
const pendingSave = ref<{ type: 'import'; text: string } | { type: 'overwrite' | 'reset' } | null>(null)
const purchaseFeedback = ref('')
const previousBackground = `${import.meta.env.BASE_URL}gojo%20vs%20sunuo.jpg`

onMounted(() => store.start())
onUnmounted(() => store.stop())

watch(phaseTransition, event => {
  if (!event || event.to === '0A') return
  startTransition(stageTransitions[event.to], false, event.sourceEnergy)
})

watch(() => snapshot.value.manual.gravityRequired, (required, previous) => {
  if (previous && !required && snapshot.value.stage.id === '0A') scene.value?.playGravityFeedback()
})

function startTransition(effect: StageTransition, preview: boolean, sourceEnergy?: number): void {
  if (preview && transition.value) return
  showParticles.value = false
  for (const panel of [saves, settings, theory, developer]) panel.value?.close()
  if (!scene.value?.playTransition(effect, preview, sourceEnergy)) focusAfterTransition(preview)
}

function openPanel(panel: InstanceType<typeof GameDialog> | null): void {
  if (!transition.value) panel?.open()
}

function previewTransition(effect: StageTransition): void {
  startTransition(effect, true)
}

function toggleComparison(): void {
  comparisonLocked.value = !comparisonLocked.value
  scene.value?.captureComparison(comparisonLocked.value)
}

function condense(): void {
  if (store.condense()) scene.value?.playCondensation()
}

function focusAfterTransition(preview: boolean): void {
  void nextTick(() => {
    if (transition.value || document.querySelector('dialog[open]')) return
    (preview ? devButton.value : viewport.value)?.focus()
  })
}

function onTransitionChange(effect: StageTransition | null, preview: boolean): void {
  transition.value = effect ? { effect, preview } : null
  if (!effect) focusAfterTransition(preview)
}

function requestPurchase(target: PurchaseTarget): void {
  if (transition.value) return
  const succeeded = target.type === 'upgrade' ? store.buy(target.id) : store.unlockParticle(target.id)
  purchaseFeedback.value = succeeded ? '' : '资源或可用条件已变化，请查看当前购买条件。'
}

async function openCondensation(): Promise<void> {
  if (transition.value) return
  showParticles.value = false
  await nextTick()
  if (!transition.value) viewport.value?.parentElement?.querySelector<HTMLElement>('#condense-one:not(:disabled)')?.focus()
}

function downloadText(text: string, filename: string): void {
  const blob = new Blob([text], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

function timestampSuffix(): string {
  return new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')
}

function handleExport(): void {
  downloadText(store.exportSaveJson(), `physics-game-save-${timestampSuffix()}.json`)
}

function handleBackupOriginal(): void {
  const text = store.exportOriginalSaveText()
  if (text === null) return
  downloadText(text, `physics-game-original-save-${timestampSuffix()}.json`)
}

function confirmSaveAction(): void {
  const action = pendingSave.value
  if (!action || transition.value) return
  pendingSave.value = null
  if (action.type === 'import') store.importSave(action.text)
  else if (action.type === 'overwrite') store.confirmOverwrite()
  else if (store.resetSave()) {
    showParticles.value = false
    purchaseFeedback.value = ''
    visualQuality.value = 'auto'
    scene.value?.resetView()
  }
}

function requestHardReset(): void {
  if (transition.value) return
  settings.value?.close()
  pendingSave.value = { type: 'reset' }
  saves.value?.open()
}

function changeDecimals(event: Event): void {
  const value = Number((event.target as HTMLSelectElement).value)
  if (isDecimals(value)) store.setDecimals(value)
}

function onSaveDialogClose(): void {
  if (pendingSave.value?.type === 'reset') pendingSave.value = null
}

function handleImport(text: string): void {
  const check = store.checkImport(text)
  if (!check.ok) return
  pendingSave.value = { type: 'import', text }
}
</script>

<template>
  <div class="app-shell" :class="{ 'is-transitioning': transition }">
    <header class="top-bar scene-overlay" :inert="transition !== null">
      <div class="app-header">
        <div class="brand">
          <span class="brand-mark" aria-hidden="true">✧</span>
          <h1>{{ snapshot.meta.title }}</h1>
        </div>
        <nav class="utility-bar" aria-label="游戏菜单">
          <button type="button" class="chrome-button" :aria-pressed="showParticles" @click="!transition && (showParticles = !showParticles)">
            {{ showParticles ? '宇宙场景' : NAMES.catalog }}
          </button>
          <button type="button" class="chrome-button" @click="openPanel(theory)">{{ NAMES.theory }}</button>
          <button
            type="button"
            class="chrome-button"
            :class="{ 'save-warning': loadError || !storagePersistent }"
            :aria-label="pendingSave ? '存档有待确认操作' : loadError || !storagePersistent ? '存档有提示' : '存档'"
            @click="openPanel(saves)"
          >
            <span class="menu-icon save-icon" aria-hidden="true">▫</span>
            存档<span v-if="pendingSave || loadError || !storagePersistent" class="warning-dot" aria-hidden="true"></span>
          </button>
          <button type="button" class="chrome-button" @click="openPanel(settings)">
            <span class="menu-icon" aria-hidden="true">⚙</span>设置
          </button>
          <button v-if="snapshot.dev" ref="devButton" type="button" class="chrome-button dev-link" @click="openPanel(developer)">
            开发者
          </button>
        </nav>
      </div>
      <UpgradeShop v-if="snapshot.upgrades.length" :upgrades="snapshot.upgrades" @buy="requestPurchase({ type: 'upgrade', id: $event })" />
    </header>

    <main ref="viewport" class="viewport" :aria-label="'宇宙演化与' + NAMES.catalog" tabindex="-1">
      <UniverseScene
        ref="scene"
        :visual="snapshot.visual"
        :quality="visualQuality"
        :experimental="Boolean(snapshot.dev) && visualScheme === 'B'"
        :director="Boolean(snapshot.dev) && visualScheme === 'C'"
        :cinematic="transition !== null"
        :catalog-open="showParticles"
        @transition-change="onTransitionChange"
        @experiment-status="experimentStatus = $event"
        @chapter-change="chapterVisible = $event"
        @director-caption="directorCaption = $event"
      >
        <div v-show="!showParticles" class="scene-hud">
          <div class="stage-heading scene-overlay" :inert="transition !== null">
            <div class="stage-label"><span aria-hidden="true"></span>{{ snapshot.stage.id === 'complete' ? NAMES.nextStage : '阶段 ' + snapshot.stage.id }}</div>
            <h2 id="stage-title">{{ snapshot.stage.name }}</h2>
            <p>{{ snapshot.stage.subtitle }}</p>
          </div>

          <dl class="resources scene-overlay" :inert="transition !== null" aria-label="资源与产量">
            <div v-for="resource in snapshot.resources" :key="resource.id" class="resource" :title="resource.description">
              <dt><span aria-hidden="true">{{ resource.symbol }}</span>{{ resource.name }}</dt>
              <dd class="resource-amount">{{ resource.amount }}</dd>
              <dd v-if="resource.id === 'energy'" class="resource-rate">+{{ resource.rate }} {{ NAMES.units.energy }}/秒</dd>
              <dd v-else-if="snapshot.stage.id === '0C' || snapshot.stage.id === '0D'" class="resource-rate">剩余可凝聚 {{ snapshot.manual.stringsRemaining }} 个</dd>
            </div>
          </dl>

          <div class="telemetry scene-overlay" :inert="transition !== null">
            <p v-if="snapshot.stage.eventHint" class="event-hint">{{ snapshot.stage.eventHint }}</p>
            <dl aria-label="宇宙状态">
              <div><dt>宇宙年龄</dt><dd>{{ snapshot.universe.time }}</dd></div>
              <div v-if="!snapshot.universe.stable || snapshot.stage.id === '0C'"><dt>时间流速</dt><dd>{{ snapshot.universe.timeFlow }}</dd></div>
              <div><dt>宇宙尺度 a</dt><dd>{{ snapshot.universe.scale }}</dd></div>
              <div v-if="snapshot.stage.id !== 'complete'"><dt>{{ snapshot.stage.id === '0D' ? NAMES.stages['0D'] + '单位产能' : '单位产能' }}</dt><dd>{{ snapshot.universe.energyPerPlanck }} {{ NAMES.units.energy }}/{{ NAMES.units.planckTime }}</dd></div>
              <div v-if="snapshot.universe.forces"><dt>已解锁的力</dt><dd>{{ snapshot.universe.forces }}</dd></div>
              <div v-if="snapshot.universe.stable">
                <dt>{{ NAMES.particles.darkMatter.name }}{{ snapshot.stage.id === 'complete' ? '生效' : '带入' }}</dt>
                <dd>{{ snapshot.universe.darkStock }} · +{{ snapshot.universe.darkBonus }}%</dd>
              </div>
            </dl>
          </div>

          <section v-if="snapshot.settlement" class="settlement scene-overlay" :inert="transition !== null" aria-labelledby="settlement-title">
            <h3 id="settlement-title">{{ NAMES.settlement }}</h3>
            <dl>
              <div><dt>解锁顺序首组</dt><dd>{{ snapshot.settlement.first }}</dd></div>
              <div><dt>粒子总数</dt><dd>{{ snapshot.settlement.total }}</dd></div>
              <div><dt>总耗时</dt><dd>{{ snapshot.settlement.duration }}</dd></div>
            </dl>
            <p>1A 开局等级</p>
            <ul>
              <li v-for="starter in snapshot.settlement.starterLevels" :key="starter.name">
                {{ starter.name }} <strong>Lv.{{ starter.level }}</strong>
              </li>
            </ul>
          </section>
        </div>

        <div
          v-if="transition && !chapterVisible && directorCaption !== 0 &&
            (transition.preview || transition.effect.to !== 'expansion')"
          :key="transition.effect.to + ':' + transition.preview"
          class="transition-caption"
          :class="{ 'director-caption': directorCaption !== null }"
          :style="directorCaption === null ? undefined : { opacity: directorCaption }"
          role="status"
        >
          <span>{{ transition.effect.label }}{{ transition.preview ? ' · 动画预览' : '' }}</span>
          <strong>{{ transition.effect.title }}</strong>
          <p>{{ transition.effect.narration }}</p>
        </div>
      </UniverseScene>

      <ParticleWorkspace
        v-if="showParticles"
        :snapshot="snapshot"
        @unlock="requestPurchase({ type: 'particle', id: $event })"
        @condense="openCondensation"
      />
    </main>

    <footer class="action-bar scene-overlay" :inert="transition !== null">
      <section class="stage-goal" aria-labelledby="goal-heading">
        <div class="goal-top">
          <h2 id="goal-heading" class="bar-label">{{ snapshot.stage.id === '0C' ? NAMES.stages['0D'] + '进度' : '阶段目标' }}</h2>
          <span v-if="snapshot.stage.progressText" class="goal-count">{{ snapshot.stage.progressText }}</span>
        </div>
        <p>{{ snapshot.stage.goal }}</p>
        <progress
          v-if="snapshot.stage.id !== 'complete'"
          class="goal-progress"
          aria-labelledby="goal-heading"
          :value="snapshot.stage.progress"
          max="1"
        ></progress>
      </section>

      <section class="manual-actions" aria-label="阶段操作">
        <div class="manual-copy">
          <p v-if="snapshot.stage.id === '0A'" class="manual-hint">
            {{ snapshot.manual.gravityRequired ? '先购买' + NAMES.forces.gravity : snapshot.manual.expansion.canBuy ? '已达到启动阈值' : NAMES.observations.vacuumFluctuation + '持续积累' + NAMES.resources.energy }}
          </p>
          <p v-else-if="snapshot.stage.id === '0C' || (snapshot.stage.id === '0D' && !showParticles)" class="manual-hint">
            {{ snapshot.manual.stringsRemaining ? '单次凝聚，价格随累计数量上涨' : '已达累计凝聚上限' }}
          </p>
        </div>
        <div class="manual-buttons">
          <button v-if="snapshot.stage.id === '0A'" type="button" class="action-button" :disabled="!snapshot.manual.expansion.canBuy" @click="store.buy('expansion')">
            <span class="action-icon" aria-hidden="true">↗</span>
            <span class="action-name">触发{{ NAMES.upgrades.expansion }}</span>
            <span class="action-cost">{{ snapshot.manual.expansion.cost }} {{ NAMES.units.energy }}</span>
          </button>
          <button v-else-if="snapshot.stage.id === '0C' || (snapshot.stage.id === '0D' && !showParticles)" id="condense-one"
            type="button" class="action-button secondary-action" :disabled="!snapshot.manual.canCondenseOne" @click="condense">
            凝聚 1 个 <span class="action-cost">{{ snapshot.manual.singleCost }} {{ NAMES.units.energy }}</span>
          </button>
        </div>
      </section>
    </footer>

    <aside v-if="offlineSummary || purchaseFeedback" class="game-notice scene-overlay" :inert="transition !== null" role="status">
      <div v-if="offlineSummary">
        <strong>离线收益 · {{ offlineSummary.duration }}</strong>
        <p>{{ NAMES.resources.energy }} +{{ offlineSummary.energy }} {{ NAMES.units.energy }}</p>
        <p v-if="offlineSummary.gravityBonusApplied">{{ NAMES.forces.gravity }}离线加成已生效。</p>
        <p v-if="offlineSummary.particles">粒子库存合计 +{{ offlineSummary.particles }}</p>
        <p>{{ snapshot.stage.goal }}</p>
      </div>
      <p v-else>{{ purchaseFeedback }}</p>
      <button type="button" class="chrome-button" aria-label="关闭提示" @click="offlineSummary = null; purchaseFeedback = ''">×</button>
    </aside>

    <GameDialog ref="saves" title="存档" label-id="save-dialog-title" @close="onSaveDialogClose">
      <SavePanel
        :auto-save-enabled="autoSaveEnabled"
        :last-saved-at="lastSavedAt"
        :message="saveMessage"
        :load-error="loadError"
        :persistent-storage="storagePersistent"
        :pending-action="pendingSave?.type"
        @toggle-auto-save="store.toggleAutoSave($event)"
        @save="store.saveNow()"
        @export="handleExport"
        @import="handleImport"
        @backup-original="handleBackupOriginal"
        @request-overwrite="pendingSave = { type: 'overwrite' }"
        @request-reset="pendingSave = { type: 'reset' }"
        @confirm-action="confirmSaveAction"
        @cancel-action="pendingSave = null"
      />
    </GameDialog>

    <GameDialog ref="theory" :title="NAMES.theory" label-id="theory-dialog-title">
      <section v-for="force in snapshot.theory" :key="force.id" class="card">
        <strong>{{ force.name }} · {{ force.unlocked ? '已点亮' : '未点亮' }}</strong>
        <p>{{ force.passive }}</p>
        <button v-if="force.action" type="button" class="chrome-button" :disabled="!force.action.canBuy"
          @click="requestPurchase({ type: 'upgrade', id: force.action.id })">
          购买{{ force.name }} · {{ force.action.cost }} {{ NAMES.units.energy }}
        </button>
        <small v-if="force.action?.shortfall">{{ force.action.shortfall }}</small>
      </section>
    </GameDialog>

    <GameDialog ref="settings" title="设置" label-id="settings-dialog-title">
      <section class="card settings-info" :style="{ backgroundImage: `linear-gradient(90deg, #0d0f17 25%, #0d0f17bd), url('${previousBackground}')` }">
        <h3>{{ snapshot.meta.title }}</h3>
        <p>{{ snapshot.meta.subtitle }} · {{ snapshot.meta.version }}</p>
        <p v-if="snapshot.meta.temporaryBalance">第 0 阶段使用占位数值。</p>
        <dl>
          <div><dt>游玩时间</dt><dd>{{ snapshot.meta.playTime }}</dd></div>
          <div><dt>游戏速度</dt><dd>{{ snapshot.meta.speed }}</dd></div>
        </dl>
      </section>
      <section class="card advancement-setting">
        <label for="display-decimals">数值小数位</label>
        <select id="display-decimals" :value="decimals" @change="changeDecimals">
          <option v-for="value in [2, 3, 4]" :key="value" :value="value">{{ value }} 位</option>
        </select>
      </section>
      <section class="card advancement-setting">
        <label for="visual-quality">宇宙画质</label>
        <select id="visual-quality" v-model="visualQuality">
          <option value="auto">自动</option>
          <option value="low">低</option>
          <option value="medium">中</option>
          <option value="high">高</option>
        </select>
        <small>自动档会在设备持续绘制缓慢时降低画质。</small>
      </section>
      <BgmPlayer />
      <button type="button" class="chrome-button" @click="requestHardReset">硬重置</button>
    </GameDialog>

    <GameDialog v-if="snapshot.dev" ref="developer" title="开发者通道" label-id="dev-dialog-title">
      <DevPanel
        v-model:scheme="visualScheme"
        :experiment-status="experimentStatus"
        :comparison-locked="comparisonLocked"
        @preview="previewTransition"
        @toggle-comparison="toggleComparison"
      />
    </GameDialog>

  </div>
</template>
