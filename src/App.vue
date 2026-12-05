<script setup lang="ts">
import { NAMES } from './config/names'
import { storeToRefs } from 'pinia'
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { isDecimals, type ParticleId, type UpgradeId } from './config'
import BgmPlayer from './components/BgmPlayer.vue'
import DevPanel from './components/DevPanel.vue'
import GameDialog from './components/GameDialog.vue'
import ParticleWorkspace from './components/ParticleWorkspace.vue'
import SavePanel from './components/SavePanel.vue'
import UnifiedUniverse from './components/unified/UnifiedUniverse.vue'
import VisualPreferences from './components/unified/VisualPreferences.vue'
import UpgradeShop from './components/UpgradeShop.vue'
import { useGameStore } from './stores/game'

const store = useGameStore()
const { snapshot, autoSaveEnabled, lastSavedAt, saveMessage, loadError, storagePersistent, decimals,
  offlineSummary, phaseTransition, universeRevision, visualSettings } =
  storeToRefs(store)

const scene = ref<InstanceType<typeof UnifiedUniverse> | null>(null)
const saves = ref<InstanceType<typeof GameDialog> | null>(null)
const settings = ref<InstanceType<typeof GameDialog> | null>(null)
const theory = ref<InstanceType<typeof GameDialog> | null>(null)
const developer = ref<InstanceType<typeof GameDialog> | null>(null)
const viewport = ref<HTMLElement | null>(null)
const showParticles = ref(false)
const hiddenUi = ref(false)
const transition = ref(false)
type PurchaseTarget = { type: 'upgrade'; id: UpgradeId } | { type: 'particle'; id: ParticleId }
const pendingSave = ref<{ type: 'import'; text: string } | { type: 'overwrite' | 'reset' } | null>(null)
const purchaseFeedback = ref('')
const directiveFeedback = ref<{ id: UpgradeId | 'strings'; message: string; seq: number } | null>(null)
let feedbackSeq = 0

// Progressive Particle Catalog unlock (0A–0C hidden in normal player mode; revealed smoothly after 0C→0D transition)
const isCatalogStage = (stageId: string): boolean => stageId === '0D' || stageId === 'complete'
const catalogUnlocked = ref(isCatalogStage(snapshot.value.stage.id))
const catalogUnseen = ref(false)
const catalogUnlockNotice = ref(false)
const pendingCatalogReveal = ref(false)
let prevStageId = snapshot.value.stage.id
let prevUniverseRevision = universeRevision.value
let catalogNoticeTimer: ReturnType<typeof setTimeout> | undefined

const showCatalogEntry = computed(() => snapshot.value.dev || catalogUnlocked.value)

function clearCatalogNoticeTimer(): void {
  if (catalogNoticeTimer !== undefined) {
    clearTimeout(catalogNoticeTimer)
    catalogNoticeTimer = undefined
  }
}

function dismissCatalogUnlockNotice(): void {
  clearCatalogNoticeTimer()
  catalogUnlockNotice.value = false
}

function triggerCatalogReveal(): void {
  pendingCatalogReveal.value = false
  catalogUnlocked.value = true
  catalogUnseen.value = true
  catalogUnlockNotice.value = true
  clearCatalogNoticeTimer()
  catalogNoticeTimer = setTimeout(() => {
    catalogUnlockNotice.value = false
    catalogNoticeTimer = undefined
  }, 5600)
}

function toggleParticles(): void {
  if (transition.value || !showCatalogEntry.value) return
  const opening = !showParticles.value
  showParticles.value = opening
  if (opening) {
    catalogUnseen.value = false
    dismissCatalogUnlockNotice()
  }
}

function openParticlesFromDirective(): void {
  if (transition.value || !showCatalogEntry.value) return
  showParticles.value = true
  catalogUnseen.value = false
  dismissCatalogUnlockNotice()
}

watch(
  () => [snapshot.value.stage.id, universeRevision.value] as const,
  ([stageId, rev]) => {
    if (rev !== prevUniverseRevision) {
      // Save import / hard reset / dev jump: sync silently without replaying first-time unlock toast
      prevUniverseRevision = rev
      prevStageId = stageId
      pendingCatalogReveal.value = false
      catalogUnseen.value = false
      dismissCatalogUnlockNotice()
      catalogUnlocked.value = isCatalogStage(stageId)
      if (!showCatalogEntry.value) showParticles.value = false
      return
    }
    const wasUnlockedStage = isCatalogStage(prevStageId)
    const nowUnlockedStage = isCatalogStage(stageId)
    prevStageId = stageId
    if (!wasUnlockedStage && nowUnlockedStage) {
      pendingCatalogReveal.value = true
      void nextTick(() => {
        // If no cinematic started (e.g. reduced motion), reveal immediately
        if (pendingCatalogReveal.value && !transition.value) {
          triggerCatalogReveal()
        }
      })
    } else if (!nowUnlockedStage) {
      pendingCatalogReveal.value = false
      catalogUnlocked.value = false
      catalogUnseen.value = false
      dismissCatalogUnlockNotice()
      if (!snapshot.value.dev) showParticles.value = false
    }
  },
)

const stageSubtitle = computed(() => {
  if (snapshot.value.stage.id === '0C' && snapshot.value.universeVisual.inflationPurchased) {
    return NAMES.upgrades.inflation + '进行中 · 加速迈向' + NAMES.stages['0D']
  }
  return snapshot.value.stage.subtitle
})

const distinctEventHint = computed(() => {
  const hint = snapshot.value.stage.eventHint
  if (!hint || hint === stageSubtitle.value) return ''
  return hint
})

const telemetryItemCount = computed(() => {
  const { stage, universe } = snapshot.value
  let count = 2 // 宇宙年龄 + 宇宙尺度 a
  if (!universe.stable || stage.id === '0C') count += 1 // 时间流速
  if (stage.id !== 'complete') count += 1 // 单位产能
  if (universe.forces) count += 1 // 已解锁的力
  if (universe.stable) count += 1 // 暗物质
  return count
})

onMounted(() => {
  store.start()
  window.addEventListener('keydown', onKey)
})
onUnmounted(() => {
  store.stop()
  clearCatalogNoticeTimer()
  window.removeEventListener('keydown', onKey)
})

function onKey(event: KeyboardEvent): void {
  if (event.defaultPrevented || event.repeat || event.altKey || event.ctrlKey || event.metaKey ||
      document.querySelector('dialog[open]') || showParticles.value ||
      (event.target instanceof HTMLElement && event.target.matches('input, select, textarea, [contenteditable]'))) return
  if (event.key === '0') scene.value?.resetView()
  if (event.key.toLowerCase() === 'h' && !transition.value) hiddenUi.value = !hiddenUi.value
  if (event.key.toLowerCase() === 'f') void fullscreen()
}

async function fullscreen(): Promise<void> {
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  } catch {
    purchaseFeedback.value = '浏览器未能切换全屏。'
  }
}

function openPanel(panel: InstanceType<typeof GameDialog> | null): void {
  if (!transition.value) panel?.open()
}

function condense(): void {
  if (transition.value) return
  if (store.condense()) {
    feedbackSeq += 1
    directiveFeedback.value = {
      id: 'strings',
      seq: feedbackSeq,
      message: '已凝聚 1 ' + NAMES.resources.stringModes + ' · 当前持有 ' + snapshot.value.universeVisual.stringModesHeld + ' 个',
    }
  }
}

function onTransitionChange(active: boolean): void {
  transition.value = active
  if (active) {
    showParticles.value = false
    for (const panel of [saves, settings, theory, developer]) panel.value?.close()
  } else {
    if (pendingCatalogReveal.value && isCatalogStage(snapshot.value.stage.id)) {
      triggerCatalogReveal()
    }
    void nextTick(() => {
      if (!transition.value && !document.querySelector('dialog[open]')) viewport.value?.focus({ preventScroll: true })
    })
  }
}

function requestPurchase(target: PurchaseTarget): void {
  if (transition.value) return
  const succeeded = target.type === 'upgrade' ? store.buy(target.id) : store.unlockParticle(target.id)
  purchaseFeedback.value = succeeded ? '' : '资源或可用条件已变化，请查看当前购买条件。'
  if (succeeded && target.type === 'upgrade') {
    feedbackSeq += 1
    directiveFeedback.value = {
      id: target.id,
      seq: feedbackSeq,
      message: target.id === 'spacetimeCurvature'
        ? NAMES.upgrades.spacetimeCurvature + '已升至 Lv.' + snapshot.value.universeVisual.curvatureLevel
        : NAMES.upgrades[target.id] + (target.id === 'gravity' || target.id === 'strongForce' ? '已点亮' : '已启动'),
    }
  }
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
  }
}

function requestHardReset(): void {
  if (transition.value) return
  settings.value?.close()
  pendingSave.value = { type: 'reset' }
  saves.value?.open()
}

function selectDecimals(value: number): void {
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
  <div class="app-shell" :class="{ 'is-transitioning': transition }"
    :data-tone="visualSettings.toneMode" :data-chroma="visualSettings.chromaLevel">
    <header v-show="!hiddenUi" class="top-bar scene-overlay" :inert="transition">
      <div class="app-header">
        <div class="brand">
          <span class="brand-mark" aria-hidden="true">✧</span>
          <h1>{{ snapshot.meta.title }}</h1>
        </div>
        <nav class="utility-bar" aria-label="游戏菜单">
          <Transition name="nav-slot-reveal">
            <span v-if="showCatalogEntry" class="nav-catalog-slot">
              <span class="nav-catalog-inner">
                <button
                  type="button"
                  class="chrome-button"
                  :class="{
                    'is-catalog-unseen': catalogUnseen && !showParticles,
                    'is-dev-early': snapshot.dev && !catalogUnlocked,
                  }"
                  :aria-pressed="showParticles"
                  :title="snapshot.dev && !catalogUnlocked ? '开发者模式提前查看' : undefined"
                  @click="toggleParticles"
                >
                  <i v-if="catalogUnseen && !showParticles" class="catalog-unseen-dot" aria-hidden="true"></i>
                  {{ showParticles ? '返回宇宙' : NAMES.catalog }}
                </button>
              </span>
            </span>
          </Transition>
          <button type="button" class="chrome-button" @click="openPanel(theory)">{{ NAMES.theory }}</button>
          <button
            type="button"
            class="chrome-button"
            :class="{ 'save-warning': loadError || !storagePersistent }"
            :aria-label="pendingSave ? '存档有待确认操作' : loadError || !storagePersistent ? '存档有提示' : '存档'"
            @click="openPanel(saves)"
          >
            存档<span v-if="pendingSave || loadError || !storagePersistent" class="warning-dot" aria-hidden="true"></span>
          </button>
          <button type="button" class="chrome-button" @click="openPanel(settings)">设置</button>
          <span class="nav-divider" aria-hidden="true"></span>
          <button
            type="button"
            class="chrome-button observation-control"
            :disabled="showParticles"
            @click="scene?.resetView()"
          >
            复位视角
          </button>
          <button
            type="button"
            class="chrome-button observation-control"
            :disabled="showParticles"
            @click="hiddenUi = true"
          >
            纯净
          </button>
          <button type="button" class="chrome-button observation-control" @click="fullscreen">全屏</button>
          <button v-if="snapshot.dev" type="button" class="chrome-button dev-link" @click="openPanel(developer)">
            开发者
          </button>
        </nav>
      </div>
    </header>

    <main ref="viewport" class="viewport" :aria-label="'宇宙演化与' + NAMES.catalog" tabindex="-1">
      <UnifiedUniverse
        ref="scene"
        :visual="snapshot.universeVisual"
        :preferences="visualSettings"
        :event="phaseTransition"
        :revision="universeRevision"
        :catalog-open="showParticles"
        :dev="snapshot.dev"
        @transition="onTransitionChange"
        @settings="settings?.open()"
      />

      <div v-show="!showParticles && !hiddenUi" class="scene-hud" :inert="transition">
        <div class="stage-heading scene-overlay">
          <div class="stage-label">
            <span aria-hidden="true"></span>
            {{ snapshot.stage.id === 'complete' ? NAMES.nextStage : 'EPOCH ' + snapshot.stage.id }}
          </div>
          <h2 id="stage-title">{{ snapshot.stage.name }}</h2>
          <p>{{ stageSubtitle }}</p>
        </div>

        <dl class="resources scene-overlay" aria-label="资源与产量">
          <div v-for="resource in snapshot.resources" :key="resource.id" class="resource" :title="resource.description">
            <dt>
              <span class="resource-name">{{ resource.name }}</span>
              <span class="res-sym" aria-hidden="true">{{ resource.symbol }}</span>
            </dt>
            <dd class="resource-amount">{{ resource.amount }}</dd>
            <dd v-if="resource.id === 'energy'" class="resource-rate">
              <i class="resource-rate-dot" aria-hidden="true"></i>+{{ resource.rate }} {{ NAMES.units.energy }}/秒
            </dd>
            <dd v-else-if="snapshot.stage.id === '0C' || snapshot.stage.id === '0D'" class="resource-rate is-muted-rate">
              剩余可凝聚 {{ snapshot.manual.stringsRemaining }} 个
            </dd>
            <dd v-if="resource.id === 'stringModes' && snapshot.universe.stable" class="string-pips" aria-hidden="true">
              <i
                v-for="slot in snapshot.universe.totalTypes"
                :key="slot"
                :class="
                  slot <= snapshot.universeVisual.unlockedParticles.length
                    ? 'spent'
                    : slot <= snapshot.universeVisual.unlockedParticles.length + snapshot.universeVisual.stringModesHeld
                      ? 'held'
                      : ''
                "
              ></i>
            </dd>
          </div>
        </dl>

        <div class="telemetry scene-overlay">
          <Transition name="observation-hint" mode="out-in">
            <p v-if="distinctEventHint" :key="distinctEventHint" class="event-hint">
              <i aria-hidden="true"></i>{{ distinctEventHint }}
            </p>
          </Transition>
          <div class="telemetry-panel">
            <dl aria-label="宇宙状态" :class="{ 'is-compact-grid': telemetryItemCount <= 4 }">
              <div><dt>宇宙年龄</dt><dd>{{ snapshot.universe.time }}</dd></div>
              <div v-if="!snapshot.universe.stable || snapshot.stage.id === '0C'"><dt>时间流速</dt><dd>{{ snapshot.universe.timeFlow }}</dd></div>
              <div><dt>宇宙尺度 a</dt><dd class="is-scale-val">{{ snapshot.universe.scale }}</dd></div>
              <div v-if="snapshot.stage.id !== 'complete'">
                <dt>{{ snapshot.stage.id === '0D' ? NAMES.stages['0D'] + '单位产能' : '单位产能' }}</dt>
                <dd>{{ snapshot.universe.energyPerPlanck }} {{ NAMES.units.energy }}/{{ NAMES.units.planckTime }}</dd>
              </div>
              <div v-if="snapshot.universe.forces"><dt>已解锁的力</dt><dd class="is-forces-val">{{ snapshot.universe.forces }}</dd></div>
              <div v-if="snapshot.universe.stable">
                <dt>{{ NAMES.particles.darkMatter.name }}{{ snapshot.stage.id === 'complete' ? '生效' : '带入' }}</dt>
                <dd class="is-accent-val">{{ snapshot.universe.darkStock }} · +{{ snapshot.universe.darkBonus }}%</dd>
              </div>
            </dl>
          </div>
        </div>

        <Transition name="settlement-rise">
          <section v-if="snapshot.settlement" class="settlement scene-overlay" aria-labelledby="settlement-title">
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
        </Transition>

        <UpgradeShop
          v-if="snapshot.stage.id !== 'complete'"
          :snapshot="snapshot"
          :feedback="directiveFeedback"
          @buy="requestPurchase({ type: 'upgrade', id: $event })"
          @condense="condense"
          @catalog="openParticlesFromDirective"
        />
      </div>

      <Transition name="workspace-fade">
        <ParticleWorkspace
          v-if="showParticles"
          :snapshot="snapshot"
          @unlock="requestPurchase({ type: 'particle', id: $event })"
          @condense="condense"
        />
      </Transition>
    </main>

    <footer v-show="!hiddenUi" class="action-bar scene-overlay" :inert="transition">
      <section class="stage-goal" aria-labelledby="goal-heading">
        <div class="goal-top">
          <h2 id="goal-heading" class="bar-label">{{ snapshot.stage.id === '0C' ? NAMES.stages['0D'] + '进度' : '阶段目标' }}</h2>
          <span v-if="snapshot.stage.progressText" class="goal-count">{{ snapshot.stage.progressText }}</span>
        </div>
        <p>{{ snapshot.stage.goal }}</p>
        <div v-if="snapshot.stage.id !== 'complete'" class="goal-track" role="progressbar"
          aria-labelledby="goal-heading" :aria-valuenow="Math.round(snapshot.stage.progress * 100)" aria-valuemin="0" aria-valuemax="100">
          <div class="goal-fill" :style="{ width: Math.max(0, Math.min(1, snapshot.stage.progress)) * 100 + '%' }"></div>
        </div>
      </section>
    </footer>

    <button v-if="hiddenUi && !transition" type="button" class="chrome-button is-primary-btn restore-hud" @click="hiddenUi = false">
      恢复界面
    </button>

    <Transition name="notice-slide">
      <aside
        v-if="!hiddenUi && catalogUnlockNotice && !offlineSummary && !purchaseFeedback"
        class="catalog-unlock-toast scene-overlay"
        :inert="transition"
        role="status"
      >
        <i class="catalog-unlock-spark" aria-hidden="true">✧</i>
        <span>已开放「{{ NAMES.catalog }}」图鉴 · 可查看并析出基本粒子</span>
        <button type="button" class="catalog-unlock-link" @click="openParticlesFromDirective">查看</button>
        <button type="button" class="catalog-unlock-close" aria-label="关闭解锁提示" @click="dismissCatalogUnlockNotice">×</button>
      </aside>
    </Transition>

    <Transition name="notice-slide">
      <aside v-if="!hiddenUi && (offlineSummary || purchaseFeedback)" class="game-notice scene-overlay" :inert="transition" role="status">
        <div class="game-notice-content">
          <template v-if="offlineSummary">
            <strong>离线收益 · {{ offlineSummary.duration }}</strong>
            <p>{{ NAMES.resources.energy }} +{{ offlineSummary.energy }} {{ NAMES.units.energy }}</p>
            <p v-if="offlineSummary.gravityBonusApplied">{{ NAMES.forces.gravity }}离线加成已生效。</p>
            <p v-if="offlineSummary.particles">粒子库存合计 +{{ offlineSummary.particles }}</p>
            <p>{{ snapshot.stage.goal }}</p>
          </template>
          <p v-else>{{ purchaseFeedback }}</p>
        </div>
        <button type="button" class="chrome-button notice-close" aria-label="关闭提示" @click="offlineSummary = null; purchaseFeedback = ''">×</button>
      </aside>
    </Transition>

    <GameDialog ref="saves" title="存档管理" subtitle="本地自动持久化 · 支持导出与迁移" label-id="save-dialog-title" @close="onSaveDialogClose">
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

    <GameDialog ref="theory" :title="NAMES.theory" subtitle="基本相互作用与宇宙演化法则" label-id="theory-dialog-title">
      <section v-for="force in snapshot.theory" :key="force.id" class="card theory-card" :class="{ 'is-unlocked': force.unlocked }">
        <div class="theory-card-head">
          <strong>{{ force.name }}</strong>
          <span class="theory-status-badge" :class="{ 'is-on': force.unlocked }">
            <i aria-hidden="true"></i>{{ force.unlocked ? '已点亮' : '未点亮' }}
          </span>
        </div>
        <p>{{ force.passive }}</p>
        <div v-if="force.action" class="theory-card-footer">
          <button
            type="button"
            class="action-button"
            :disabled="!force.action.canBuy"
            @click="requestPurchase({ type: 'upgrade', id: force.action.id })"
          >
            购买{{ force.name }} · {{ force.action.cost }} {{ NAMES.units.energy }}
          </button>
          <small v-if="force.action?.shortfall" class="theory-shortfall">{{ force.action.shortfall }}</small>
        </div>
      </section>
    </GameDialog>

    <GameDialog ref="settings" title="画面与观测设置" subtitle="视觉与观测偏好自动本地保存" label-id="settings-dialog-title">
      <section class="card settings-info">
        <div class="settings-info-head">
          <h3>{{ snapshot.meta.title }}</h3>
          <span class="settings-version">{{ snapshot.meta.version }}</span>
        </div>
        <p>{{ snapshot.meta.subtitle }}<template v-if="snapshot.meta.temporaryBalance"> · 第 0 阶段占位数值</template></p>
        <dl>
          <div><dt>累计游玩时间</dt><dd>{{ snapshot.meta.playTime }}</dd></div>
          <div><dt>当前演化倍率</dt><dd>{{ snapshot.meta.speed }}</dd></div>
        </dl>
      </section>

      <section class="card advancement-setting">
        <div class="advancement-setting-meta">
          <span class="advancement-setting-title">数值小数位</span>
          <span class="advancement-setting-hint">科学计数与资源读数精度</span>
        </div>
        <div class="segmented-chips" role="radiogroup" aria-label="数值小数位">
          <button
            v-for="value in [2, 3, 4]"
            :key="value"
            type="button"
            class="setting-chip"
            :class="{ 'is-active': decimals === value }"
            :aria-pressed="decimals === value"
            @click="selectDecimals(value)"
          >
            {{ value }} 位
          </button>
        </div>
      </section>

      <VisualPreferences :model-value="visualSettings" @update:model-value="store.setVisualSettings" />
      <BgmPlayer />

      <div class="settings-danger-row">
        <span>清空进度并从 0A 重新开始</span>
        <button type="button" class="chrome-button is-danger-btn" @click="requestHardReset">硬重置存档</button>
      </div>
    </GameDialog>

    <GameDialog v-if="snapshot.dev" ref="developer" title="开发者通道" subtitle="DEV ONLY · 正式版普通模式隐藏" label-id="dev-dialog-title">
      <DevPanel @preview="scene?.preview($event)" />
    </GameDialog>
  </div>
</template>
