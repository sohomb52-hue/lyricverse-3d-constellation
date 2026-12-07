import type { Palette } from '@/lib/lyricverse/constellation/palettes'
import type { QualityProfile } from '@/lib/lyricverse/quality'
import type { FocusedWord } from '@/lib/lyricverse/state'
import type { ConstellationMode, EffectSettings, Song } from '@/lib/lyricverse/types'
import type { ConstellationModel } from './constellation-buffers'

export interface CosmosSettings {
  song: Song
  model: ConstellationModel | null
  mode: ConstellationMode
  palette: Palette
  quality: QualityProfile
  effects: EffectSettings
  reduceMotion: boolean
  labelsVisible: boolean
  cameraIntensity: number
  animationIntensity: number
  focused: FocusedWord | null
}

/** Pointer and touch input read by the render loop without causing React renders. */
export interface GestureState {
  zoomTarget: number
  dragX: number
  dragY: number
}

export function createGestureState(): GestureState {
  return { zoomTarget: 0, dragX: 0, dragY: 0 }
}
