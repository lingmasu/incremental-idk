<script setup lang="ts">
import { storeToRefs } from 'pinia'
import { onMounted, onUnmounted } from 'vue'
import BgmPlayer from './components/BgmPlayer.vue'
import DevPanel from './components/DevPanel.vue'
import ResourcePanel from './components/ResourcePanel.vue'
import SavePanel from './components/SavePanel.vue'
import StageBanner from './components/StageBanner.vue'
import UpgradeShop from './components/UpgradeShop.vue'
import VisualPlaceholder from './components/VisualPlaceholder.vue'
import { useGameStore } from './stores/game'

const store = useGameStore()
const { snapshot, autoSaveEnabled, lastSavedAt, saveMessage, loadError, storagePersistent } =
  storeToRefs(store)

onMounted(() => store.start())
onUnmounted(() => store.stop())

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
  <div class="app-shell">
    <header class="app-header">
      <div class="title-block">
        <h1>{{ snapshot.meta.title }}</h1>
        <p class="muted">{{ snapshot.meta.subtitle }}</p>
      </div>
      <div class="header-badges">
        <span class="tag">{{ snapshot.meta.version }}</span>
        <span v-if="snapshot.meta.temporaryBalance" class="tag tag-warn">占位数值</span>
        <span v-if="snapshot.dev" class="tag tag-dev">DEV</span>
      </div>
    </header>

    <main class="layout">
      <section class="column">
        <StageBanner :stage="snapshot.stage" />
        <ResourcePanel :resources="snapshot.resources" />

        <!-- 0A: 手动激发（有产出时）+ 膨胀触发 -->
        <section v-if="!snapshot.universe.expansionTriggered" class="card action-card">
          <button
            v-if="snapshot.click.gain !== '0'"
            class="action-button"
            type="button"
            @click="store.excite()"
          >
            <span class="action-main">激发弦</span>
            <span class="action-gain">+{{ snapshot.click.gain }} Eₚ</span>
          </button>
          <button
            class="action-button action-expand"
            type="button"
            :disabled="!snapshot.stage.reached"
            @click="store.triggerExpansion()"
          >
            <span class="action-main">触发宇宙膨胀</span>
            <span class="action-gain">消耗 100 Eₚ</span>
          </button>
          <p class="hint muted">
            {{
              snapshot.stage.reached
                ? '能量已足够，可以触发膨胀！'
                : snapshot.click.gain !== '0'
                  ? snapshot.click.hint
                  : '真空涨落正在自动积累能量'
            }}
          </p>
        </section>

        <!-- 0B: 弦模生成（0C 待开发阶段不开放新操作） -->
        <section v-else class="card action-card">
          <button
            v-if="snapshot.stage.id === 1"
            class="action-button"
            type="button"
            @click="store.generateStringMode()"
          >
            <span class="action-main">生成弦模</span>
            <span class="action-gain">消耗 25 Eₚ</span>
          </button>
          <p class="hint muted">
            {{ snapshot.universe.stringModesStable ? '弦模已稳定' : '弦模不稳定，正在衰减（强力解锁后停止）' }}
          </p>
        </section>

        <UpgradeShop :upgrades="snapshot.upgrades" @buy="store.buy($event)" />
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
        <DevPanel v-if="snapshot.dev" />
      </section>

      <aside class="column">
        <VisualPlaceholder :stage="snapshot.stage" :visual="snapshot.visual" />

        <section class="card">
          <header class="card-head">
            <h3>宇宙状态</h3>
          </header>
          <dl class="info-list">
            <div>
              <dt>宇宙时间</dt>
              <dd>{{ snapshot.universe.timeDisplay }}</dd>
            </div>
            <div>
              <dt>时间流速</dt>
              <dd>{{ snapshot.universe.timeFlowDisplay }}</dd>
            </div>
            <div>
              <dt>宇宙尺度</dt>
              <dd>{{ snapshot.universe.scaleDisplay }}</dd>
            </div>
            <div>
              <dt>游玩时间</dt>
              <dd>{{ snapshot.meta.playTime }}</dd>
            </div>
            <div>
              <dt>游戏速度</dt>
              <dd>{{ snapshot.meta.speed }}</dd>
            </div>
          </dl>
          <p v-if="snapshot.universe.eventHint" class="event-hint">{{ snapshot.universe.eventHint }}</p>
        </section>
      </aside>
    </main>

    <footer class="app-footer">
      <p v-if="snapshot.meta.temporaryBalance" class="muted">
        当前数值为第0阶段占位数据（设计文档§六），不代表最终平衡。
      </p>
      <p class="muted">第0阶段覆盖奇点至再加热；本轮实现 0A（奇点）与 0B（膨胀启动）。</p>
      <BgmPlayer />
    </footer>
  </div>
</template>

<style scoped>
.action-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.65rem;
}

.action-button {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.2rem;
  width: min(100%, 320px);
  padding: 1rem 1.5rem;
  border: none;
  border-radius: 999px;
  cursor: pointer;
  color: #06101f;
  background: linear-gradient(130deg, #7db4ff, #b28dff 55%, #7db4ff);
  background-size: 200% 200%;
  box-shadow: 0 12px 30px rgba(110, 168, 255, 0.35);
  transition:
    transform 120ms ease,
    box-shadow 160ms ease,
    background-position 400ms ease;
}

.action-button:hover {
  background-position: 100% 50%;
  box-shadow: 0 16px 36px rgba(140, 160, 255, 0.45);
}

.action-button:active {
  transform: scale(0.97);
}

.action-button:disabled {
  opacity: 0.4;
  cursor: not-allowed;
  transform: none;
}

.action-expand {
  background: linear-gradient(130deg, #ffcf6b, #ff9d6b 55%, #ffcf6b);
  background-size: 200% 200%;
  box-shadow: 0 12px 30px rgba(255, 180, 100, 0.3);
}

.action-main {
  font-size: 1.15rem;
  font-weight: 700;
  letter-spacing: 0.16em;
}

.action-gain {
  font-size: 0.85rem;
  opacity: 0.8;
  font-variant-numeric: tabular-nums;
}

.hint {
  margin: 0;
  font-size: 0.8rem;
}

.event-hint {
  margin: 0.75rem 0 0;
  padding: 0.5rem 0.75rem;
  border-radius: var(--radius-sm);
  background: rgba(87, 214, 162, 0.1);
  border: 1px solid rgba(87, 214, 162, 0.3);
  color: var(--ok);
  font-size: 0.82rem;
}
</style>
