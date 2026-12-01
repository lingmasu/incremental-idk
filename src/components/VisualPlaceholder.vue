<script setup lang="ts">
import { computed } from 'vue'
import type { StageSnapshot, VisualSnapshot } from '../game/snapshot'

const props = defineProps<{
  stage: StageSnapshot
  visual: VisualSnapshot
}>()

const WIDTH = 400
const HEIGHT = 300
const CENTER_X = WIDTH / 2
const CENTER_Y = HEIGHT / 2

const amplitude = computed(() => 10 + props.visual.energyIntensity * 30)

const wavePath = computed(() => {
  const steps = 96
  const cycles = 4
  const amp = amplitude.value
  const points: string[] = []
  for (let i = 0; i <= steps; i += 1) {
    const x = (i / steps) * WIDTH
    const y = CENTER_Y + Math.sin((i / steps) * Math.PI * 2 * cycles) * amp
    points.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`)
  }
  return points.join(' ')
})

const particles = computed(() =>
  Array.from({ length: props.visual.particleCount }, (_, index) => {
    const angle = index * 2.399963
    const radius = 34 + ((index * 23) % 96)
    return {
      id: index,
      cx: CENTER_X + Math.cos(angle) * radius,
      cy: CENTER_Y + Math.sin(angle) * radius * 0.55,
      r: 1.5 + ((index * 7) % 10) / 6,
      delay: `${((index * 0.37) % 3).toFixed(2)}s`,
    }
  }),
)

const glareRadius = computed(() => 34 + props.visual.energyIntensity * 42)
</script>

<template>
  <section class="card visual-card">
    <header class="card-head">
      <h3>可视化场景</h3>
      <span class="tag">{{ stage.name }}</span>
    </header>

    <svg
      class="visual-svg"
      :viewBox="`0 0 ${WIDTH} ${HEIGHT}`"
      role="img"
      :aria-label="`可视化占位：阶段 ${stage.index} ${stage.name}，粒子 ${visual.particleCount} 个`"
    >
      <defs>
        <radialGradient id="string-core-glow">
          <stop offset="0%" stop-color="#b7d4ff" stop-opacity="0.85" />
          <stop offset="45%" stop-color="#7b8cff" stop-opacity="0.25" />
          <stop offset="100%" stop-color="#7b8cff" stop-opacity="0" />
        </radialGradient>
        <linearGradient id="string-stroke" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="#6ea8ff" stop-opacity="0.2" />
          <stop offset="50%" stop-color="#cfe1ff" />
          <stop offset="100%" stop-color="#a97bff" stop-opacity="0.2" />
        </linearGradient>
      </defs>

      <circle
        class="core-glow"
        :cx="CENTER_X"
        :cy="CENTER_Y"
        :r="glareRadius"
        fill="url(#string-core-glow)"
      />

      <g class="string-group">
        <path class="string-path" :d="wavePath" />
      </g>

      <circle
        v-for="particle in particles"
        :key="particle.id"
        class="particle-dot"
        :cx="particle.cx"
        :cy="particle.cy"
        :r="particle.r"
        :style="{ animationDelay: particle.delay }"
      />

      <text class="stage-label" :x="CENTER_X" y="32" text-anchor="middle">
        阶段 {{ stage.index }} · {{ stage.name }}
      </text>
    </svg>

    <p class="visual-caption muted">占位表现：弦振动与粒子示意，最终风格待设计确认。</p>
  </section>
</template>

<style scoped>
.visual-svg {
  width: 100%;
  height: auto;
  border-radius: var(--radius-sm);
  background:
    radial-gradient(circle at 50% 45%, rgba(91, 132, 255, 0.16), transparent 62%),
    rgba(5, 9, 18, 0.7);
  border: 1px solid var(--border);
}

.core-glow {
  animation: core-breathe 5s ease-in-out infinite;
  transform-origin: center;
}

.string-group {
  animation: string-drift 6s ease-in-out infinite;
}

.string-path {
  fill: none;
  stroke: url(#string-stroke);
  stroke-width: 2.4;
  stroke-linecap: round;
  filter: drop-shadow(0 0 6px rgba(160, 190, 255, 0.8));
}

.particle-dot {
  fill: #cfe1ff;
  animation: particle-pulse 2.4s ease-in-out infinite;
}

.stage-label {
  fill: rgba(206, 221, 255, 0.7);
  font-size: 12px;
  letter-spacing: 0.14em;
}

.visual-caption {
  margin: 0.65rem 0 0;
  font-size: 0.78rem;
}

@keyframes core-breathe {
  0%,
  100% {
    opacity: 0.65;
    transform: scale(1);
  }
  50% {
    opacity: 1;
    transform: scale(1.08);
  }
}

@keyframes string-drift {
  0%,
  100% {
    transform: translateY(0);
  }
  50% {
    transform: translateY(-4px);
  }
}

@keyframes particle-pulse {
  0%,
  100% {
    opacity: 0.25;
    transform: scale(0.8);
  }
  50% {
    opacity: 0.95;
    transform: scale(1.15);
  }
}
</style>
