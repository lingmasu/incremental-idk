import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'

const pagesBasePath = process.env.PAGES_BASE_PATH ?? ''

// https://vite.dev/config/
export default defineConfig({
  base: pagesBasePath.endsWith('/') ? pagesBasePath : pagesBasePath + '/',
  devtools: {
    // Remove this `apply` property to enable devtools for build as well
    apply: 'serve',
  },
  plugins: [vue()],
})
