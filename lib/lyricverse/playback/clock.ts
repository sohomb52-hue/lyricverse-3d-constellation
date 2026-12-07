import { lyricSynchronizer } from '@/src/engines/lyrics/LyricSynchronizer'
import type { PlaybackSource } from './types'

export const playbackClock = {
  setSource(source: PlaybackSource | null) {
    // Source attachment is coordinated by lyricSynchronizer; kept for compatibility.
    void source
  },
  getSource() {
    return lyricSynchronizer.getSource()
  },
  getTime() {
    return lyricSynchronizer.getTime()
  },
  isPlaying() {
    return lyricSynchronizer.isPlaying()
  },
}
