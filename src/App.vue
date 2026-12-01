<script setup lang="ts">
import { storeToRefs } from 'pinia'
import { onMounted, onUnmounted } from 'vue'
import BgmPlayer from './components/BgmPlayer.vue'
import DevPanel from './components/DevPanel.vue'
import ManualExciter from './components/ManualExciter.vue'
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
        <span v-if="snapshot.meta.temporaryBalance" class="tag tag-warn">临时数值</span>
        <span v-if="snapshot.dev" class="tag tag-dev">DEV</span>
      </div>
    </header>

    <main class="layout">
      <section class="column">
        <StageBanner :stage="snapshot.stage" />
        <ResourcePanel :resources="snapshot.resources" />
        <ManualExciter
          :gain="snapshot.click.gain"
          :hint="snapshot.click.hint"
          @excite="store.excite()"
        />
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
            <h3>运行信息</h3>
          </header>
          <dl class="info-list">
            <div>
              <dt>游玩时间</dt>
              <dd>{{ snapshot.meta.playTime }}</dd>
            </div>
            <div>
              <dt>游戏速度</dt>
              <dd>{{ snapshot.meta.speed }}</dd>
            </div>
            <div>
              <dt>数值状态</dt>
              <dd>{{ snapshot.meta.temporaryBalance ? '临时联调数据' : '正式数值' }}</dd>
            </div>
          </dl>
        </section>
      </aside>
    </main>

    <footer class="app-footer">
      <p v-if="snapshot.meta.temporaryBalance" class="muted">
        当前所有价格、产量与阶段目标均为临时联调数据，不代表正式策划，请勿用于平衡讨论。
      </p>
      <p class="muted">首版终局为「点燃第一颗恒星」；本原型仅覆盖最小可玩循环。</p>
      <p class="muted">关闭自动保存后，仅在手动保存时写入进度；导出存档不会覆盖本地存档。</p>
      <BgmPlayer />
    </footer>
  </div>
</template>
