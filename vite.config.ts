import vue from '@vitejs/plugin-vue'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

const pagesBasePath = process.env.PAGES_BASE_PATH ?? ''
const threeRoot = new URL('./vfx-lab/vendor/three/', import.meta.url)

// https://vite.dev/config/
export default defineConfig({
  base: pagesBasePath.endsWith('/') ? pagesBasePath : pagesBasePath + '/',
  build: { license: { fileName: 'third-party.LICENSE.md' } },
  server: { watch: { ignored: ['**/.verify/**'] } },
  resolve: {
    alias: [
      { find: 'three/addons', replacement: fileURLToPath(new URL('examples/jsm', threeRoot)) },
      { find: 'three', replacement: fileURLToPath(new URL('build/three.module.js', threeRoot)) },
    ],
  },
  // The game exposes its own tools through the isolated ?dev=1 route.
  devtools: false,
  plugins: [
    vue(),
    {
      name: 'three-license',
      apply: 'build',
      generateBundle() {
        this.emitFile({
          type: 'asset',
          fileName: 'three.LICENSE.txt',
          source: readFileSync(new URL('LICENSE', threeRoot), 'utf8'),
        })
      },
    },
  ],
})
