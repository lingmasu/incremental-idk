import { createPinia } from 'pinia'
import { createApp } from 'vue'
import App from './App.vue'
import { NAMES } from './config/names'
import './style.css'
import './components/observatory.css'

document.title = NAMES.game
document.querySelector('meta[name="description"]')?.setAttribute('content', NAMES.description)
createApp(App).use(createPinia()).mount('#app')
