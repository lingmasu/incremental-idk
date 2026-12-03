import './style.css'
import { MODULES, moduleById } from './effects'
import type { ParamDef, Params, VfxInstance, VfxModule } from './core/types'
import { defaultsFor, sanitizeParams } from './core/params'
import {
  buildPreset,
  downloadPreset,
  loadSaved,
  parsePreset,
  persistSaved,
  type SavedPreset,
} from './core/presets'
import { clamp } from './core/math'

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (cls) node.className = cls
  if (text !== undefined) node.textContent = text
  return node
}

const app = document.getElementById('app')!
app.className = 'lab'

/* ---------- 顶栏 ---------- */
const header = el('header', 'top')
const brand = el('div', 'brand')
brand.append(el('span', 'brand-mark'), el('span', 'brand-name', 'VFX LAB'))
brand.append(el('span', 'brand-sub', '万象有灵 · 视觉特效实验室'))
const stats = el('div', 'top-stats')
const fpsEl = el('span', 'stat stat-fps', '-- FPS')
const resEl = el('span', 'stat', '')
stats.append(fpsEl, resEl)
const topActions = el('div', 'top-actions')
const btnExport = el('button', 'btn', '导出 JSON')
const btnCopy = el('button', 'btn', '复制 JSON')
const btnImport = el('button', 'btn', '导入文件')
const btnPaste = el('button', 'btn btn-accent', '粘贴导入')
topActions.append(btnExport, btnCopy, btnImport, btnPaste)
header.append(brand, stats, topActions)

const fileInput = el('input')
fileInput.type = 'file'
fileInput.accept = '.json,application/json'
fileInput.style.display = 'none'

/* ---------- 主体三栏 ---------- */
const body = el('div', 'body')
const rail = el('nav', 'rail')
const stageCol = el('main', 'stage-col')
const stageHead = el('div', 'stage-head')
const stageTitle = el('h1', 'stage-title')
const stageSub = el('p', 'stage-sub')
const stageTech = el('span', 'tech-badge')
stageHead.append(stageTitle, stageSub, stageTech)
const stageWrap = el('div', 'stage-wrap')
const hintEl = el('div', 'stage-hint')
const pausedEl = el('div', 'stage-paused', '已暂停 · 按 P 继续')
pausedEl.style.display = 'none'
const errorEl = el('div', 'stage-error')
errorEl.style.display = 'none'
stageWrap.append(hintEl, pausedEl, errorEl)

const transport = el('div', 'transport')
const btnReplay = el('button', 'btn btn-primary', '重新播放')
const btnPause = el('button', 'btn', '暂停')
const timeEl = el('span', 'time-readout', '0.0s')
const transportNote = el('span', 'transport-note', 'R 重播 · P 暂停 · 1-9/0 切换特效')
transport.append(btnReplay, btnPause, timeEl, transportNote)
stageCol.append(stageHead, stageWrap, transport)

const panel = el('aside', 'panel')
const panelScroll = el('div', 'panel-scroll')
panel.append(panelScroll)
body.append(rail, stageCol, panel)
app.append(header, body, fileInput)

const toastRoot = el('div', 'toast-root')
app.append(toastRoot)

/* ---------- 状态 ---------- */
let current: VfxModule = MODULES[0]
let params: Params = defaultsFor(current)
let canvas: HTMLCanvasElement | null = null
let instance: VfxInstance | null = null
let paused = false
let startTime = performance.now() / 1000
let pauseStarted = 0
let fpsEma = 60
let statTimer = 0
let fatal = false
let saved: SavedPreset[] = loadSaved()

const ACCENTS = ['#37e6ff', '#ff3fa4', '#9d7bff', '#5b9dff', '#ffb347', '#3ddc84', '#8ab4ff', '#c792ea', '#ff8f5e', '#7bd88f', '#67e8f9', '#2dd4bf', '#e879f9', '#5ad7ff', '#8ad8ff']

/* ---------- 提示 ---------- */
function toast(msg: string, kind: 'info' | 'ok' | 'error' = 'info') {
  const t = el('div', `toast toast-${kind}`, msg)
  toastRoot.append(t)
  requestAnimationFrame(() => t.classList.add('show'))
  setTimeout(() => {
    t.classList.remove('show')
    setTimeout(() => t.remove(), 300)
  }, 2600)
}

/* ---------- 渲染实例管理 ---------- */
function resetClock() {
  startTime = performance.now() / 1000
  paused = false
  pauseStarted = 0
  pausedEl.style.display = 'none'
  btnPause.textContent = '暂停'
  instance?.setPaused?.(false)
}

function resize() {
  if (!canvas || !instance) return
  const rect = stageWrap.getBoundingClientRect()
  const w = Math.max(80, rect.width)
  const h = Math.max(80, rect.height)
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  canvas.style.width = `${w}px`
  canvas.style.height = `${h}px`
  instance.resize(w, h, dpr)
  resEl.textContent = `${Math.round(w)}×${Math.round(h)} @${dpr.toFixed(1)}x`
}

function rebuildInstance() {
  fatal = false
  errorEl.style.display = 'none'
  instance?.dispose()
  instance = null
  canvas?.remove()
  canvas = el('canvas', 'stage-canvas')
  stageWrap.prepend(canvas)
  try {
    instance = current.create(canvas, params)
  } catch (err) {
    console.error('[vfx-lab] create failed', err)
    fatal = true
    errorEl.textContent = '特效初始化失败，详情见控制台'
    errorEl.style.display = 'grid'
    return
  }
  resize()
  resetClock()
  instance.replay()
  bindCanvasEvents(canvas)
}

function bindCanvasEvents(cv: HTMLCanvasElement) {
  const pos = (e: PointerEvent) => {
    const r = cv.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }
  cv.addEventListener('pointerdown', (e) => {
    cv.setPointerCapture(e.pointerId)
    const { x, y } = pos(e)
    instance?.pointer?.(x, y, 'down')
  })
  cv.addEventListener('pointermove', (e) => {
    const { x, y } = pos(e)
    instance?.pointer?.(x, y, 'move')
  })
  cv.addEventListener('pointerup', (e) => {
    const { x, y } = pos(e)
    instance?.pointer?.(x, y, 'up')
  })
  cv.addEventListener('wheel', (e) => {
    if (!instance?.wheel) return
    e.preventDefault()
    instance.wheel(e.deltaY)
  }, { passive: false })
}

function switchModule(mod: VfxModule, keep?: Params) {
  current = mod
  params = keep ?? defaultsFor(mod)
  stageTitle.textContent = `${mod.index} · ${mod.title}`
  stageSub.textContent = mod.subtitle
  stageTech.textContent = mod.tech
  hintEl.textContent = mod.hint
  document.documentElement.style.setProperty('--accent', ACCENTS[MODULES.indexOf(mod)] ?? '#37e6ff')
  rail.querySelectorAll('.rail-card').forEach((c) => {
    c.classList.toggle('active', (c as HTMLElement).dataset.id === mod.id)
  })
  rebuildInstance()
  buildPanel()
  renderPresetList()
}

/* ---------- 左侧特效导航 ---------- */
MODULES.forEach((mod, i) => {
  const card = el('button', 'rail-card')
  card.dataset.id = mod.id
  card.style.setProperty('--card-accent', ACCENTS[i])
  const idx = el('span', 'rail-index', mod.index)
  const name = el('span', 'rail-name', mod.title)
  const tech = el('span', 'rail-tech', mod.tech.split('·')[0].trim())
  card.append(idx, name, tech)
  card.addEventListener('click', () => switchModule(mod))
  rail.append(card)
})

/* ---------- 参数面板 ---------- */
function buildPanel() {
  panelScroll.replaceChildren()
  const groups: { name: string; defs: ParamDef[] }[] = []
  for (const d of current.params) {
    if (d.tunedOnly && params.variant !== 'tuned') continue
    const g = d.group ?? '参数'
    let bucket = groups.find((x) => x.name === g)
    if (!bucket) {
      bucket = { name: g, defs: [] }
      groups.push(bucket)
    }
    bucket.defs.push(d)
  }
  for (const g of groups) {
    const sec = el('section', 'param-group')
    sec.append(el('h2', 'param-group-title', g.name))
    for (const d of g.defs) sec.append(buildControl(d))
    panelScroll.append(sec)
  }

  if (current.actions?.length) {
    const sec = el('section', 'param-group')
    sec.append(el('h2', 'param-group-title', '镜头动作'))
    const grid = el('div', 'action-grid')
    for (const a of current.actions) {
      const b = el('button', 'btn btn-action', a.label)
      b.addEventListener('click', () => instance?.action?.(a.id))
      grid.append(b)
    }
    sec.append(grid)
    panelScroll.append(sec)
  }

  const resetRow = el('div', 'reset-row')
  const btnReset = el('button', 'btn btn-wide', '恢复默认值')
  btnReset.addEventListener('click', () => {
    params = defaultsFor(current)
    rebuildInstance()
    buildPanel()
    renderPresetList()
    toast('已恢复默认参数', 'ok')
  })
  resetRow.append(btnReset)
  panelScroll.append(resetRow)

  panelScroll.append(buildPresetSection())
}

function buildControl(d: ParamDef): HTMLElement {
  const row = el('div', `ctrl ctrl-${d.kind}`)
  const head = el('div', 'ctrl-head')
  head.append(el('label', 'ctrl-label', d.label))
  row.append(head)

  if (d.kind === 'range') {
    const value = el('span', 'ctrl-value')
    const fmt = (v: number) => `${d.step >= 1 ? v.toFixed(0) : v.toFixed(2)}${d.unit ? ' ' + d.unit : ''}`
    value.textContent = fmt(params[d.key] as number)
    head.append(value)
    const line = el('div', 'ctrl-line')
    const slider = el('input', 'slider')
    slider.type = 'range'
    slider.min = String(d.min)
    slider.max = String(d.max)
    slider.step = String(d.step)
    slider.value = String(params[d.key])
    const box = el('input', 'numbox')
    box.type = 'number'
    box.min = String(d.min)
    box.max = String(d.max)
    box.step = String(d.step)
    box.value = String(params[d.key])
    const apply = (raw: number) => {
      const v = clamp(Number.isFinite(raw) ? raw : d.default, d.min, d.max)
      params[d.key] = v
      slider.value = String(v)
      box.value = String(v)
      value.textContent = fmt(v)
      instance?.setParams?.(params)
    }
    slider.addEventListener('input', () => apply(parseFloat(slider.value)))
    box.addEventListener('change', () => apply(parseFloat(box.value)))
    line.append(slider, box)
    row.append(line)
  } else if (d.kind === 'color') {
    const picker = el('input', 'colorpick')
    picker.type = 'color'
    picker.value = String(params[d.key])
    const hex = el('span', 'ctrl-value mono', String(params[d.key]))
    head.append(hex)
    picker.addEventListener('input', () => {
      params[d.key] = picker.value
      hex.textContent = picker.value
      instance?.setParams?.(params)
    })
    row.append(picker)
  } else if (d.kind === 'select') {
    const sel = el('select', 'select')
    for (const o of d.options) {
      const opt = el('option', undefined, o.label)
      opt.value = o.value
      sel.append(opt)
    }
    sel.value = String(params[d.key])
    sel.addEventListener('change', () => {
      params[d.key] = sel.value
      if (d.key === 'variant') {
        rebuildInstance()
        buildPanel()
        renderPresetList()
        toast('已切换实现方式', 'info')
      } else {
        instance?.setParams?.(params)
      }
    })
    row.append(sel)
  } else {
    const wrap = el('label', 'switch')
    const cb = el('input')
    cb.type = 'checkbox'
    cb.checked = params[d.key] === true
    const track = el('span', 'switch-track')
    cb.addEventListener('change', () => {
      params[d.key] = cb.checked
      instance?.setParams?.(params)
    })
    wrap.append(cb, track)
    row.append(wrap)
    row.classList.add('ctrl-toggle-row')
  }
  return row
}

/* ---------- 预设库 ---------- */
function buildPresetSection(): HTMLElement {
  const sec = el('section', 'param-group preset-section')
  sec.append(el('h2', 'param-group-title', '预设库（本地保存）'))
  const saveRow = el('div', 'preset-save-row')
  const nameInput = el('input', 'text-input')
  nameInput.type = 'text'
  nameInput.placeholder = '预设名称…'
  nameInput.maxLength = 40
  const btnSave = el('button', 'btn btn-accent', '保存')
  btnSave.addEventListener('click', () => {
    const name = nameInput.value.trim() || `${current.index} ${current.title} #${saved.length + 1}`
    saved.unshift({ name, effect: current.id, params: { ...params }, savedAt: Date.now() })
    persistSaved(saved)
    nameInput.value = ''
    renderPresetList()
    toast(`预设「${name}」已保存`, 'ok')
  })
  saveRow.append(nameInput, btnSave)
  sec.append(saveRow)
  const list = el('div', 'preset-list')
  list.dataset.role = 'preset-list'
  sec.append(list)
  return sec
}

function renderPresetList() {
  const list = panelScroll.querySelector('[data-role="preset-list"]')
  if (!list) return
  list.replaceChildren()
  if (saved.length === 0) {
    list.append(el('p', 'preset-empty', '暂无保存的预设。调出满意效果后点击「保存」。'))
    return
  }
  for (const p of saved) {
    const item = el('div', 'preset-item')
    const mod = moduleById(p.effect)
    const meta = el('div', 'preset-meta')
    meta.append(el('span', 'preset-name', p.name))
    meta.append(el('span', 'preset-effect', mod ? `${mod.index} ${mod.title}` : p.effect))
    const ops = el('div', 'preset-ops')
    const btnLoad = el('button', 'btn btn-mini', '加载')
    btnLoad.addEventListener('click', () => {
      const target = moduleById(p.effect)
      if (!target) {
        toast('预设对应的特效模块不存在', 'error')
        return
      }
      switchModule(target, sanitizeParams(target, p.params))
      toast(`已加载预设「${p.name}」`, 'ok')
    })
    const btnDel = el('button', 'btn btn-mini btn-danger', '删除')
    let armed = false
    btnDel.addEventListener('click', () => {
      if (!armed) {
        armed = true
        btnDel.textContent = '确认?'
        setTimeout(() => {
          armed = false
          btnDel.textContent = '删除'
        }, 2500)
        return
      }
      saved = saved.filter((x) => x !== p)
      persistSaved(saved)
      renderPresetList()
      toast('预设已删除', 'info')
    })
    ops.append(btnLoad, btnDel)
    item.append(meta, ops)
    list.append(item)
  }
}

/* ---------- 导入 / 导出 ---------- */
function applyImport(text: string) {
  try {
    const preset = parsePreset(text)
    const mod = moduleById(preset.effect)
    if (!mod) {
      toast(`未知特效 ID：${preset.effect}`, 'error')
      return
    }
    switchModule(mod, sanitizeParams(mod, preset.params))
    toast(`已导入 ${mod.index} 预设，参数已净化到安全范围`, 'ok')
  } catch (err) {
    toast(err instanceof Error ? err.message : '导入失败', 'error')
  }
}

btnExport.addEventListener('click', () => {
  downloadPreset(buildPreset(current.id, params))
  toast('预设 JSON 已下载', 'ok')
})
btnCopy.addEventListener('click', async () => {
  const text = JSON.stringify(buildPreset(current.id, params), null, 2)
  try {
    await navigator.clipboard.writeText(text)
    toast('预设 JSON 已复制到剪贴板', 'ok')
  } catch {
    openPasteDialog(text, '复制失败，可手动全选复制：')
  }
})
btnImport.addEventListener('click', () => fileInput.click())
fileInput.addEventListener('change', async () => {
  const f = fileInput.files?.[0]
  fileInput.value = ''
  if (!f) return
  applyImport(await f.text())
})
btnPaste.addEventListener('click', () => openPasteDialog('', '粘贴预设 JSON 文本：'))

function openPasteDialog(initial: string, title: string) {
  const scrim = el('div', 'dialog-scrim')
  const dialog = el('div', 'dialog')
  dialog.append(el('h3', 'dialog-title', title))
  const ta = el('textarea', 'dialog-textarea')
  ta.value = initial
  ta.spellcheck = false
  const ops = el('div', 'dialog-ops')
  const btnCancel = el('button', 'btn', initial ? '关闭' : '取消')
  const btnOk = el('button', 'btn btn-primary', '导入')
  btnCancel.addEventListener('click', () => scrim.remove())
  btnOk.addEventListener('click', () => {
    scrim.remove()
    applyImport(ta.value)
  })
  ops.append(btnCancel, btnOk)
  dialog.append(ta, ops)
  scrim.append(dialog)
  scrim.addEventListener('click', (e) => {
    if (e.target === scrim) scrim.remove()
  })
  app.append(scrim)
  ta.focus()
}

/* ---------- 播放控制 ---------- */
function replay() {
  if (fatal) return
  resetClock()
  instance?.replay()
}
function togglePause() {
  if (fatal) return
  const now = performance.now() / 1000
  if (!paused) {
    paused = true
    pauseStarted = now
    pausedEl.style.display = 'grid'
    btnPause.textContent = '继续'
  } else {
    startTime += now - pauseStarted
    paused = false
    pausedEl.style.display = 'none'
    btnPause.textContent = '暂停'
  }
  instance?.setPaused?.(paused)
}
btnReplay.addEventListener('click', replay)
btnPause.addEventListener('click', togglePause)

window.addEventListener('keydown', (e) => {
  const tag = (e.target as HTMLElement | null)?.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
  if (e.key === 'r' || e.key === 'R') replay()
  else if (e.key === 'p' || e.key === 'P' || e.key === ' ') {
    e.preventDefault()
    togglePause()
  } else if ((e.key >= '1' && e.key <= '9') || e.key === '0') {
    const idx = e.key === '0' ? 9 : Number(e.key) - 1
    const mod = MODULES[idx]
    if (mod) switchModule(mod)
  }
})

/* ---------- 主循环 ---------- */
let lastMs = performance.now()
function tick(nowMs: number) {
  requestAnimationFrame(tick)
  const rawDt = (nowMs - lastMs) / 1000
  lastMs = nowMs
  if (rawDt > 0 && rawDt < 1) fpsEma = fpsEma * 0.92 + (1 / rawDt) * 0.08
  const dt = Math.min(0.05, rawDt)
  if (instance && !paused && !fatal) {
    const t = nowMs / 1000 - startTime
    try {
      instance.frame(t, dt)
    } catch (err) {
      console.error('[vfx-lab] frame error', err)
      fatal = true
      errorEl.textContent = '渲染运行时错误，详情见控制台；可尝试切换实现方式或恢复默认值'
      errorEl.style.display = 'grid'
    }
    timeEl.textContent = `${t.toFixed(1)}s`
  }
  statTimer += rawDt
  if (statTimer > 0.25) {
    statTimer = 0
    fpsEl.textContent = `${Math.round(fpsEma)} FPS`
    fpsEl.classList.toggle('stat-warn', fpsEma < 30)
  }
}

new ResizeObserver(() => resize()).observe(stageWrap)
switchModule(MODULES[0])
requestAnimationFrame(tick)