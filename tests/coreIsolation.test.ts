import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const projectRoot = join(dirname(fileURLToPath(import.meta.url)), '..')
const CORE_DIRS = ['src/game', 'src/config', 'src/utils']

function collectTsFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const fullPath = join(dir, entry.name)
    if (entry.isDirectory()) return collectTsFiles(fullPath)
    return entry.name.endsWith('.ts') ? [fullPath] : []
  })
}

const coreFiles = CORE_DIRS.flatMap((dir) => collectTsFiles(join(projectRoot, dir)))

describe('核心层与界面解耦', () => {
  it('扫描到核心源码', () => {
    expect(coreFiles.length).toBeGreaterThan(0)
  })

  it('核心层不导入 Vue、Pinia 或 .vue 组件', () => {
    for (const file of coreFiles) {
      const source = readFileSync(file, 'utf8')
      const label = relative(projectRoot, file)
      expect(source, label).not.toMatch(/from\s+['"](vue|pinia)['"]/)
      expect(source, label).not.toMatch(/from\s+['"]@vue\/[^'"]+['"]/)
      expect(source, label).not.toMatch(/from\s+['"][^'"]*\.vue['"]/)
    }
  })

  it('核心层不访问浏览器全局与动画接口', () => {
    const forbidden =
      /\b(window|document|localStorage|sessionStorage|requestAnimationFrame|cancelAnimationFrame|navigator|performance)\b/
    for (const file of coreFiles) {
      const source = readFileSync(file, 'utf8')
      expect(source, relative(projectRoot, file)).not.toMatch(forbidden)
    }
  })
})
