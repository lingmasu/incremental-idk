import { fileURLToPath } from 'node:url'
import { cpSync, mkdirSync, readFileSync, existsSync, statSync } from 'node:fs'
import { join, normalize, extname } from 'node:path'
import { defineConfig, type Plugin } from 'vite'

const rootDir = fileURLToPath(new URL('.', import.meta.url))

// ports/ 必须以原始文件服务（importmap 由浏览器原生解析）。
// 若走 Vite 的 HTML 转换，bare import "three" 会被 import-analysis 拦截报错。
// vendor/three 的 JS 例外：交给 Vite 转换，bare import 由 resolve.alias 重写，
// 捆绑代码（模块 13）与移植页 importmap 两种加载方式都能解析。
function serveRawPorts(): Plugin {
  const MIME: Record<string, string> = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.md': 'text/markdown; charset=utf-8',
    '.txt': 'text/plain; charset=utf-8',
  }
  return {
    name: 'vfx-lab-serve-raw',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const raw = req.url ?? ''
        const [pathPart, query = ''] = raw.split('?')
        if (!pathPart.startsWith('/ports/') && !pathPart.startsWith('/vendor/')) return next()
        if (pathPart.startsWith('/vendor/three/')) return next()
        // ?raw / ?import 等是 Vite 的资源导入请求，交还给 Vite 处理
        if (/(?:^|&)(raw|import|url|worker)(?:&|=|$)/.test(query)) return next()
        const rel = normalize(decodeURIComponent(pathPart)).replace(/^[/\\]+/, '')
        const file = join(rootDir, rel)
        if (!file.startsWith(rootDir) || !existsSync(file) || !statSync(file).isFile()) return next()
        res.setHeader('Content-Type', MIME[extname(file).toLowerCase()] ?? 'application/octet-stream')
        res.setHeader('Cache-Control', 'no-cache')
        res.end(readFileSync(file))
      })
    },
  }
}

// 移植页面与本地 three 依赖通过 importmap/iframe 以原始 URL 加载，
// 不走 bundle，因此构建时原样复制到 dist（保留许可证文件）。
function copyPorts(): Plugin {
  return {
    name: 'vfx-lab-copy-ports',
    apply: 'build',
    closeBundle() {
      const dist = join(rootDir, 'dist')
      cpSync(join(rootDir, 'ports'), join(dist, 'ports'), { recursive: true })
      cpSync(join(rootDir, 'vendor', 'three'), join(dist, 'vendor', 'three'), { recursive: true })
      for (const f of [
        ['vendor/danlex-particles/LICENSE', 'vendor/danlex-particles/LICENSE'],
        ['vendor/danlex-particles/README.md', 'vendor/danlex-particles/README.md'],
        ['vendor/echoes-shader-atlas/LICENSE', 'vendor/echoes-shader-atlas/LICENSE'],
        ['vendor/echoes-shader-atlas/THIRD_PARTY_NOTICES.md', 'vendor/echoes-shader-atlas/THIRD_PARTY_NOTICES.md'],
      ]) {
        const dest = join(dist, f[1])
        mkdirSync(join(dest, '..'), { recursive: true })
        cpSync(join(rootDir, f[0]), dest)
      }
    },
  }
}

// 独立实验室配置：不触碰正式游戏的 vite.config.ts / index.html / src。
// 启动：在仓库根目录执行 npx vite --config vfx-lab/vite.config.ts
export default defineConfig({
  root: rootDir,
  base: './',
  server: { port: 5180, host: true },
  preview: { port: 5181 },
  build: { outDir: 'dist', emptyOutDir: true },
  // 模块 13 的捆绑代码复用本地 vendor/three（与移植页 importmap 同一份依赖，MIT）
  resolve: {
    alias: [
      { find: 'three/addons', replacement: join(rootDir, 'vendor/three/examples/jsm') },
      { find: 'three', replacement: join(rootDir, 'vendor/three/build/three.module.js') },
    ],
  },
  plugins: [serveRawPorts(), copyPorts()],
})