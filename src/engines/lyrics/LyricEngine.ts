import { createEmptySong } from './LyricParser'
import {
  activeLineIndexAt,
  activeWordIndexAt,
  computeConstellationLayout,
  nextWordIndexAt,
  type ConstellationLayout,
} from './ConstellationLayoutEngine'
import {
  STATE_GLOW,
  STATE_HALO,
  STATE_LABEL,
  STATE_SETTLED,
  WORD_STATE_STRIDE,
  WordStarEngine,
  sampleWordState,
  smoothstep,
  type WordStar,
} from './WordStarEngine'
import type { ConstellationMode, LyricWord, Song } from './types'

export {
  STATE_GLOW,
  STATE_HALO,
  STATE_LABEL,
  STATE_SETTLED,
  WORD_STATE_STRIDE,
  WordStarEngine,
  sampleWordState,
  smoothstep,
  type WordStar,
}

export interface EngineEvaluation {
  currentWordIndex: number
  nextWordIndex: number
  activeLineIndex: number
  activeWords: LyricWord[]
  visibleStars: WordStar[]
  renderedStarCount: number
  connectionCount: number
  failedWordCount: number
}

export class LyricEngine {
  private song: Song = createEmptySong()
  private mode: ConstellationMode = 'organic'
  private layout: ConstellationLayout = computeConstellationLayout(this.song)
  private wordStarEngine = new WordStarEngine()

  setSong(song: Song) {
    this.song = song
    const isWordLevel = song.words.length > 0 && song.timestampType !== 'line'
    this.layout = computeConstellationLayout(isWordLevel ? song : createEmptySong())
    this.wordStarEngine.setSong(song, this.layout.targets[this.mode])
  }

  setMode(mode: ConstellationMode) {
    if (this.mode === mode) return
    this.mode = mode
    this.wordStarEngine.updatePositions(this.layout.targets[mode])
  }

  getMode(): ConstellationMode {
    return this.mode
  }

  getSong(): Song {
    return this.song
  }

  getLayout(): ConstellationLayout {
    return this.layout
  }

  getStars(): readonly WordStar[] {
    return this.wordStarEngine.getStars()
  }

  getWords(): readonly LyricWord[] {
    return this.wordStarEngine.getLyricWords()
  }

  getWord(index: number): LyricWord | null {
    return this.wordStarEngine.getWord(index)
  }

  /**
   * Returns all words whose timestamps match `currentTime` (`startTime <= currentTime < endTime`).
   * Never fabricates word-level matches when only line-level timing exists.
   */
  getActiveLyrics(currentTime: number): LyricWord[] {
    if (this.song.timestampType === 'line') return []
    const words = this.wordStarEngine.getLyricWords()
    const active: LyricWord[] = []
    for (let i = 0; i < words.length; i++) {
      const w = words[i]
      if (currentTime >= w.startTime && currentTime < w.endTime) {
        active.push(w)
      }
    }
    return active
  }

  evaluateAt(time: number): EngineEvaluation {
    const isLineOnly = this.song.timestampType === 'line'
    if (isLineOnly) {
      return {
        currentWordIndex: -1,
        nextWordIndex: -1,
        activeLineIndex: activeLineIndexAt(this.song, time),
        activeWords: [],
        visibleStars: [],
        renderedStarCount: 0,
        connectionCount: 0,
        failedWordCount: this.song.failedWordCount ?? 0,
      }
    }

    const { activeWords, visibleStars, renderedStarCount } = this.wordStarEngine.evaluateAt(this.song, time)
    const wordRecords = this.song.words
    const pairs = this.layout.edges[this.mode]
    const totalEdges = pairs.length / 2
    let connectionCount = 0
    for (let e = 0; e < totalEdges; e++) {
      const a = pairs[e * 2]
      const b = pairs[e * 2 + 1]
      const higher = Math.max(a, b)
      const start = wordRecords[higher]?.start ?? Infinity
      if (time >= start) connectionCount++
    }

    return {
      currentWordIndex: activeWordIndexAt(this.song, time),
      nextWordIndex: nextWordIndexAt(this.song, time),
      activeLineIndex: activeLineIndexAt(this.song, time),
      activeWords,
      visibleStars,
      renderedStarCount,
      connectionCount,
      failedWordCount: this.song.failedWordCount ?? 0,
    }
  }
}

export const lyricEngine = new LyricEngine()
