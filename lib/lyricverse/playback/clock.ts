import type { PlaybackSource } from './types'

/**
 * Imperative playback time shared with the render loop. It is read every frame,
 * so it deliberately lives outside React state; UI reads coarse snapshots instead.
 */
let activeSource: PlaybackSource | null = null

export const playbackClock = {
  setSource(source: PlaybackSource | null) {
    activeSource = source
  },
  getSource() {
    return activeSource
  },
  getTime() {
    return activeSource?.getTime() ?? 0
  },
  isPlaying() {
    return activeSource?.isPlaying() ?? false
  },
}
