import vue from '@vitejs/plugin-vue'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

const pagesBasePath = process.env.PAGES_BASE_PATH ?? ''
const threeRoot = new URL('./vfx-lab/vendor/three/', import.meta.url)

// https://vite.dev/config/
export default defineConfig({
  base: pagesBasePath.endsWith('/') ? pagesBasePath : pagesBasePath + '/',
  resolve: {
    alias: [
      { find: 'three/addons', replacement: fileURLToPath(new URL('examples/jsm', threeRoot)) },
      { find: 'three', replacement: fileURLToPath(new URL('build/three.module.js', threeRoot)) },
    ],
  },
  devtools: {
    // Remove this `apply` property to enable devtools for build as well
    apply: 'serve',
  },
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
