export const visualQualityOptions = { low: '省显存', medium: '均衡', high: '电影级' } as const
export const visualToneOptions = { natural: '自然冷暖', cool: '冷色', warm: '暖色' } as const
export const visualChromaOptions = { soft: '柔和', standard: '标准', vivid: '鲜艳' } as const

export interface VisualSettings {
  quality: keyof typeof visualQualityOptions
  toneMode: keyof typeof visualToneOptions
  chromaLevel: keyof typeof visualChromaOptions
  cameraSensitivity: number
  autoCruise: boolean
  horizonBank: boolean
  invertY: boolean
  showFps: boolean
  showCaptions: boolean
}

export const DEFAULT_VISUAL_SETTINGS: Readonly<VisualSettings> = Object.freeze({
  quality: 'medium', toneMode: 'natural', chromaLevel: 'soft', cameraSensitivity: 1,
  autoCruise: true, horizonBank: true, invertY: false, showFps: true, showCaptions: true,
})

function option<T extends string>(value: unknown, choices: Record<T, string>, fallback: T): T {
  return typeof value === 'string' && Object.hasOwn(choices, value) ? value as T : fallback
}

export function normalizeVisualSettings(value: unknown): VisualSettings {
  const input = value && typeof value === 'object' ? value as Partial<VisualSettings> : {}
  const defaults = DEFAULT_VISUAL_SETTINGS
  return {
    quality: option(input.quality, visualQualityOptions, defaults.quality),
    toneMode: option(input.toneMode, visualToneOptions, defaults.toneMode),
    chromaLevel: option(input.chromaLevel, visualChromaOptions, defaults.chromaLevel),
    cameraSensitivity: typeof input.cameraSensitivity === 'number' && Number.isFinite(input.cameraSensitivity)
      ? Math.max(.5, Math.min(2, input.cameraSensitivity)) : defaults.cameraSensitivity,
    autoCruise: typeof input.autoCruise === 'boolean' ? input.autoCruise : defaults.autoCruise,
    horizonBank: typeof input.horizonBank === 'boolean' ? input.horizonBank : defaults.horizonBank,
    invertY: typeof input.invertY === 'boolean' ? input.invertY : defaults.invertY,
    showFps: typeof input.showFps === 'boolean' ? input.showFps : defaults.showFps,
    showCaptions: typeof input.showCaptions === 'boolean' ? input.showCaptions : defaults.showCaptions,
  }
}
