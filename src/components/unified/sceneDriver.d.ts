import type { VisualSettings } from '../../config/visualSettings'
import type { UniverseVisual } from '../../game/snapshot'

export interface Film {
  id: '0A-0B' | '0B-0C' | '0C-0D'
  from: '0A' | '0B' | '0C'
  to: '0B' | '0C' | '0D'
  duration: number
  title: string
}

export interface Caption { kicker: string; title: string; sub: string; alpha: number }
export const films: readonly Film[]

export class UniverseDriver {
  constructor(canvas: HTMLCanvasElement, visual: UniverseVisual, settings: VisualSettings)
  synchronize(visual: UniverseVisual, settings: VisualSettings, immediate?: boolean): void
  start(film: Film, source: UniverseVisual, destination: UniverseVisual, settings: VisualSettings, preview?: boolean): boolean
  end(visual: UniverseVisual, settings: VisualSettings): void
  render(dt: number, visual: UniverseVisual, settings: VisualSettings, dragging: boolean, reduced: boolean): {
    caption: Caption | null; progress: number | null; finished: boolean
  }
  reset(): void
  look(dx: number, dy: number, settings: VisualSettings, strafe: boolean): void
  zoom(delta: number, settings: VisualSettings): void
  dispose(): void
}
