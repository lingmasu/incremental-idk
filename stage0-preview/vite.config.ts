import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { defineConfig } from 'vite'

const rootDir = fileURLToPath(new URL('.', import.meta.url))
const repoRoot = join(rootDir, '..')
const threeDir = join(repoRoot, 'vfx-lab', 'vendor', 'three')

// 独立演出预览：与正式游戏、vfx-lab 既有模块隔离。
// 复用 vfx-lab 已 vendor 的 three r160（MIT）与 src/core 的分离式演出时钟。
export default defineConfig({
  root: rootDir,
  base: './',
  server: { port: 5182, host: true, fs: { allow: [repoRoot] } },
  preview: { port: 5183 },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rolldownOptions: {
      input: { deepseek: join(rootDir, 'index.html'), sol: join(rootDir, 'sol/index.html') },
    },
  },
  resolve: {
    alias: [
      { find: 'three/addons', replacement: join(threeDir, 'examples/jsm') },
      { find: 'three', replacement: join(threeDir, 'build/three.module.js') },
    ],
  },
})
