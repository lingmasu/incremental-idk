<script setup lang="ts">
import { storeToRefs } from 'pinia'
import { nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import type { ParticleId, UpgradeId } from './config'
import BgmPlayer from './components/BgmPlayer.vue'
import DevPanel from './components/DevPanel.vue'
import GameDialog from './components/GameDialog.vue'
import ParticleWorkspace from './components/ParticleWorkspace.vue'
import SavePanel from './components/SavePanel.vue'
import UniverseScene from './components/UniverseScene.vue'
import UpgradeShop from './components/UpgradeShop.vue'
import { expansionTransition, stageTransitions, type StageTransition } from './components/universeScene'
import type { PurchaseSnapshot } from './game/snapshot'
import { useGameStore } from './stores/game'

const store = useGameStore()
const { snapshot, autoSaveEnabled, lastSavedAt, saveMessage, loadError, storagePersistent, advancementMode,
  offlineSummary, phaseTransition } =
  storeToRefs(store)

const scene = ref<InstanceType<typeof UniverseScene> | null>(null)
const saves = ref<InstanceType<typeof GameDialog> | null>(null)
const settings = ref<InstanceType<typeof GameDialog> | null>(null)
const developer = ref<InstanceType<typeof GameDialog> | null>(null)
const purchase = ref<InstanceType<typeof GameDialog> | null>(null)
const devButton = ref<HTMLButtonElement | null>(null)
const viewport = ref<HTMLElement | null>(null)
const showParticles = ref(false)
const transition = ref<{ effect: StageTransition; preview: boolean } | null>(null)
let requestedEffect = expansionTransition
type PurchaseTarget = { type: 'upgrade'; id: UpgradeId } | { type: 'particle'; id: ParticleId }
const pendingPurchase = ref<{ target: PurchaseTarget; offer: PurchaseSnapshot; name: string } | null>(null)
const purchaseFeedback = ref('')
const previousBackground = `${import.meta.env.BASE_URL}gojo%20vs%20sunuo.jpg`

onMounted(() => store.start())
onUnmounted(() => store.stop())

watch(phaseTransition, event => {
  if (!event || event.to === '0A') return
  showParticles.value = false
  requestedEffect = stageTransitions[event.to]
  scene.value?.playTransition(requestedEffect, false, event.sourceEnergy)
})

function previewExpansion(): void {
  developer.value?.close()
  showParticles.value = false
  requestedEffect = expansionTransition
  scene.value?.playTransition(expansionTransition, true)
}

function onTransitionChange(playing: boolean, preview: boolean): void {
  transition.value = playing ? { effect: requestedEffect, preview } : null
  if (!playing && !document.querySelector('dialog[open]')) {
    void nextTick(() => (preview ? devButton.value : viewport.value)?.focus())
  }
}

function executePurchase(target: PurchaseTarget, authorization?: string): boolean {
  return target.type === 'upgrade' ? store.buy(target.id, authorization) : store.buyParticle(target.id, authorization)
}

function requestPurchase(target: PurchaseTarget): void {
  purchaseFeedback.value = ''
  const offer = target.type === 'upgrade' ? store.getUpgradeOffer(target.id) : store.getParticleOffer(target.id)
  if (!offer?.canBuy) return
  if (!offer.needsTopUp) {
    executePurchase(target)
    return
  }
  const name = target.type === 'upgrade'
    ? snapshot.value.upgrades.find(item => item.id === target.id)?.name
    : snapshot.value.particles.find(item => item.id === target.id)?.name
  pendingPurchase.value = { target, offer, name: name ?? '购买' }
  void nextTick(() => purchase.value?.open())
}

function confirmPurchase(): void {
  const pending = pendingPurchase.value
  if (!pending) return
  const succeeded = executePurchase(pending.target, pending.offer.authorizedEnergy)
  purchase.value?.close()
  pendingPurchase.value = null
  if (!succeeded) purchaseFeedback.value = '余额或可用条件已变化，请查看当前价格。'
}

function changeAdvancementMode(event: Event): void {
  const mode = (event.target as HTMLSelectElement).value === 'manual' ? 'manual' : 'auto'
  if (mode === 'auto' && snapshot.value.stage.breakthroughReady) settings.value?.close()
  store.setAdvancementMode(mode)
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

function handleConfirmOverwrite(): void {
  if (!window.confirm('将用当前进度覆盖无法恢复的原存档，确定继续吗？')) return
  store.confirmOverwrite()
}

function handleImport(text: string): void {
  const check = store.checkImport(text)
  if (!check.ok) return
  if (!window.confirm('导入存档会覆盖当前进度，确定继续吗？')) return
  store.importSave(text)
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
          <button type="button" class="chrome-button" :aria-pressed="showParticles" @click="showParticles = !showParticles">
            {{ showParticles ? '宇宙场景' : '基本粒子' }}
          </button>
          <button
            type="button"
            class="chrome-button"
            :class="{ 'save-warning': loadError || !storagePersistent }"
            :aria-label="loadError || !storagePersistent ? '存档有提示' : '存档'"
            @click="saves?.open()"
          >
            <span class="menu-icon save-icon" aria-hidden="true">▫</span>
            存档<span v-if="loadError || !storagePersistent" class="warning-dot" aria-hidden="true"></span>
          </button>
          <button type="button" class="chrome-button" @click="settings?.open()">
            <span class="menu-icon" aria-hidden="true">⚙</span>设置
          </button>
          <button v-if="snapshot.dev" ref="devButton" type="button" class="chrome-button dev-link" @click="developer?.open()">
            开发者
          </button>
        </nav>
      </div>
      <UpgradeShop v-if="snapshot.upgrades.length" :upgrades="snapshot.upgrades" @buy="requestPurchase({ type: 'upgrade', id: $event })" />
    </header>

    <main ref="viewport" class="viewport" aria-label="宇宙演化与基本粒子" tabindex="-1">
      <UniverseScene v-show="!showParticles" ref="scene" :visual="snapshot.visual" :cinematic="transition !== null" @transition-change="onTransitionChange">
        <div class="viewport-corners" aria-hidden="true"></div>
        <div class="stage-heading scene-overlay" :inert="transition !== null">
          <div class="stage-label"><span aria-hidden="true"></span>{{ snapshot.stage.id === 'complete' ? '第 1 阶段' : '阶段 ' + snapshot.stage.id }}</div>
          <h2 id="stage-title">{{ snapshot.stage.name }}</h2>
          <p>{{ snapshot.stage.subtitle }}</p>
        </div>

        <dl class="resources scene-overlay" :inert="transition !== null" aria-label="资源与产量">
          <div v-for="resource in snapshot.resources" :key="resource.id" class="resource" :title="resource.description">
            <dt><span aria-hidden="true">{{ resource.symbol }}</span>{{ resource.name }}</dt>
            <dd class="resource-amount">{{ resource.amount }}</dd>
            <dd v-if="resource.id === 'energy'" class="resource-rate">+{{ resource.rate }} Eₚ/秒</dd>
            <dd v-else-if="snapshot.stage.id === '0D'" class="resource-rate">产能折算 {{ resource.rate }}/秒</dd>
            <dd v-else-if="snapshot.stage.id !== 'complete'" class="resource-rate">凝聚上限 {{ resource.rate }}/秒</dd>
          </div>
        </dl>

        <div class="telemetry scene-overlay" :inert="transition !== null">
          <p v-if="snapshot.stage.eventHint" class="event-hint">{{ snapshot.stage.eventHint }}</p>
          <dl aria-label="宇宙状态">
            <div><dt>宇宙年龄</dt><dd>{{ snapshot.universe.time }}</dd></div>
            <div v-if="!snapshot.universe.stable || snapshot.stage.id === '0C'"><dt>时间流速</dt><dd>{{ snapshot.universe.timeFlow }}</dd></div>
            <div><dt>宇宙尺度</dt><dd>{{ snapshot.universe.scale }}</dd></div>
            <div v-if="snapshot.stage.id !== 'complete'"><dt>{{ snapshot.stage.id === '0D' ? '再加热单位产能' : '单位产能' }}</dt><dd>{{ snapshot.universe.energyPerPlanck }} Eₚ/tₚ</dd></div>
            <div v-if="snapshot.universe.forces"><dt>已解锁的力</dt><dd>{{ snapshot.universe.forces }}</dd></div>
            <div v-if="snapshot.universe.stable">
              <dt>暗物质{{ snapshot.stage.id === 'complete' ? '生效' : '带入' }}</dt>
              <dd>{{ snapshot.universe.darkStock }} · +{{ snapshot.universe.darkBonus }}%</dd>
            </div>
          </dl>
        </div>

        <section v-if="snapshot.settlement" class="settlement scene-overlay" :inert="transition !== null" aria-labelledby="settlement-title">
          <h3 id="settlement-title">第 0 阶段结算</h3>
          <dl>
            <div><dt>首个有效粒子</dt><dd>{{ snapshot.settlement.first }}</dd></div>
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

        <div v-if="transition" class="transition-caption" role="status">
          <span>{{ transition.effect.label }}{{ transition.preview ? ' · 动画预览' : '' }}</span>
          <strong>{{ transition.effect.title }}</strong>
        </div>
      </UniverseScene>

      <ParticleWorkspace v-if="showParticles" :snapshot="snapshot" @buy="requestPurchase({ type: 'particle', id: $event })" />
    </main>

    <footer class="action-bar scene-overlay" :inert="transition !== null">
      <section class="stage-goal" aria-labelledby="goal-heading">
        <div class="goal-top">
          <h2 id="goal-heading" class="bar-label">{{ snapshot.stage.id === '0C' ? '再加热进度' : '阶段目标' }}</h2>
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
            {{ snapshot.manual.gravityRequired ? '先购买引力' : snapshot.manual.expansion.canBuy ? '已达到启动阈值' : '真空涨落持续积累能量' }}
          </p>
          <p v-else-if="snapshot.stage.id === '0B'" class="manual-hint">
            弦模每秒 −{{ snapshot.universe.stringLossRate }}%
          </p>
          <label v-else-if="snapshot.stage.id === '0C'" class="condense-toggle">
            <input type="checkbox" :checked="snapshot.manual.autoCondense" @change="store.setAutoCondense(($event.target as HTMLInputElement).checked)" />
            自动凝聚
            <small>持续消耗能量，可能影响升级</small>
          </label>
          <p v-else-if="snapshot.stage.id === '0D'" class="manual-hint">首次产生每种粒子需要 1 弦模</p>
        </div>
        <div class="manual-buttons">
          <button v-if="snapshot.stage.id === '0A'" type="button" class="action-button" :disabled="!snapshot.manual.expansion.canBuy" @click="store.buy('expansion')">
            <span class="action-icon" aria-hidden="true">↗</span>
            <span class="action-name">触发宇宙膨胀</span>
            <span class="action-cost">{{ snapshot.manual.expansion.cost }} Eₚ</span>
          </button>
          <template v-else-if="snapshot.stage.id === '0B' || snapshot.stage.id === '0C'">
            <button type="button" class="action-button secondary-action" :disabled="!snapshot.manual.canCondenseOne" @click="store.condense(1)">凝聚 1 个 <span class="action-cost">{{ snapshot.manual.singleCost }} Eₚ</span></button>
            <button type="button" class="action-button" :disabled="!snapshot.manual.canCondenseTen" @click="store.condense(10)">凝聚 10 个 <span class="action-cost">{{ snapshot.manual.batchCost }} Eₚ</span></button>
          </template>
          <button v-else-if="snapshot.stage.breakthroughReady && advancementMode === 'manual'" type="button" class="action-button" @click="store.breakthrough()">
            阶段突破
          </button>
          <button v-else-if="snapshot.stage.id === '0D' && !showParticles" type="button" class="action-button" @click="showParticles = true">
            前往基本粒子
          </button>
        </div>
      </section>
    </footer>

    <aside v-if="offlineSummary || purchaseFeedback" class="game-notice" role="status">
      <div v-if="offlineSummary">
        <strong>离线收益 · {{ offlineSummary.duration }}</strong>
        <p>能量 +{{ offlineSummary.energy }} Eₚ<span v-if="offlineSummary.stringsLost"> · 弦模 −{{ offlineSummary.stringsLost }}</span></p>
        <p>{{ snapshot.stage.goal }}</p>
        <p v-if="offlineSummary.stringsLost">弦模不足时，可在购买时补齐差额。</p>
      </div>
      <p v-else>{{ purchaseFeedback }}</p>
      <button type="button" class="chrome-button" aria-label="关闭提示" @click="offlineSummary = null; purchaseFeedback = ''">×</button>
    </aside>

    <GameDialog ref="saves" title="存档" label-id="save-dialog-title">
      <SavePanel
        :auto-save-enabled="autoSaveEnabled"
        :last-saved-at="lastSavedAt"
        :message="saveMessage"
        :load-error="loadError"
        :persistent-storage="storagePersistent"
        @toggle-auto-save="store.toggleAutoSave($event)"
        @save="store.saveNow()"
        @export="handleExport"
        @import="handleImport"
        @backup-original="handleBackupOriginal"
        @confirm-overwrite="handleConfirmOverwrite"
      />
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
      <label class="card advancement-setting">
        <strong>大阶段推进方式</strong>
        <select :value="advancementMode" @change="changeAdvancementMode">
          <option value="auto">自动推进</option>
          <option value="manual">手动推进</option>
        </select>
        <small>仅影响阶段交接。手动模式达标后可继续积累与购买。</small>
      </label>
      <BgmPlayer />
    </GameDialog>

    <GameDialog v-if="snapshot.dev" ref="developer" title="开发者通道" label-id="dev-dialog-title">
      <DevPanel @preview="previewExpansion" />
    </GameDialog>

    <GameDialog ref="purchase" title="补齐弦模差额" label-id="purchase-dialog-title">
      <div v-if="pendingPurchase" class="card purchase-confirmation">
        <strong>{{ pendingPurchase.name }}</strong>
        <p>当前缺 {{ pendingPurchase.offer.missingStrings }} 弦模，补齐需 {{ pendingPurchase.offer.topUpEnergy }} Eₚ。预计合计 {{ pendingPurchase.offer.total }} Eₚ。</p>
        <p v-if="!snapshot.universe.stable" class="muted">按确认时的差额结算，最多 {{ pendingPurchase.offer.maximumTotal }} Eₚ。</p>
        <button type="button" class="action-button" @click="confirmPurchase">补齐并购买</button>
      </div>
    </GameDialog>
  </div>
</template>
