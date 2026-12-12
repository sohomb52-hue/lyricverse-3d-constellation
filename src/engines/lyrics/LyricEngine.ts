import { ConstellationConnectionEngine } from './ConstellationConnectionEngine'
import {
  activeLineIndexAt,
  activeWordIndexAt,
  computeConstellationLayout,
  nextWordIndexAt,
  type ConstellationLayout,
} from './ConstellationLayoutEngine'
import { createEmptySong } from './LyricParser'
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
  private connectionEngine = new ConstellationConnectionEngine()

  setSong(song: Song) {
    this.song = song
    const hasWords = song.words.length > 0
    this.layout = computeConstellationLayout(hasWords ? song : createEmptySong())
    this.wordStarEngine.setSong(song, this.layout.targets[this.mode])
    this.connectionEngine.setData(song.words, this.layout.edges[this.mode])
  }

  setMode(mode: ConstellationMode) {
    if (this.mode === mode) return
    this.mode = mode
    this.wordStarEngine.updatePositions(this.layout.targets[mode])
    this.connectionEngine.setData(this.song.words, this.layout.edges[mode])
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

  getStanzas() {
    return this.wordStarEngine.getStanzas()
  }

  getWords(): readonly LyricWord[] {
    return this.wordStarEngine.getLyricWords()
  }

  getWord(index: number): LyricWord | null {
    return this.wordStarEngine.getWord(index)
  }

  evaluateConnectionsAt(time: number, minVisibleIndex: number, maxVisibleIndex: number) {
    return this.connectionEngine.evaluateAt(time, minVisibleIndex, maxVisibleIndex)
  }

  /**
   * Returns all words whose timestamps match `currentTime` (`startTime <= currentTime < endTime`).
   */
  getActiveLyrics(currentTime: number): LyricWord[] {
    if (this.song.words.length === 0) return []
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
    if (this.song.words.length === 0) {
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

    const {
      activeWords,
      visibleStars,
      renderedStarCount,
      minVisibleIndex,
      maxVisibleIndex,
    } = this.wordStarEngine.evaluateAt(this.song, time)
    const connections =
      maxVisibleIndex >= minVisibleIndex
        ? this.connectionEngine.evaluateAt(time, minVisibleIndex, maxVisibleIndex)
        : { visibleConnections: [], completedConnectionCount: 0, activeConnectionCount: 0 }

    return {
      currentWordIndex: activeWordIndexAt(this.song, time),
      nextWordIndex: nextWordIndexAt(this.song, time),
      activeLineIndex: activeLineIndexAt(this.song, time),
      activeWords,
      visibleStars,
      renderedStarCount,
      connectionCount: connections.completedConnectionCount + connections.activeConnectionCount,
      failedWordCount: this.song.failedWordCount ?? 0,
    }
  }
}

export const lyricEngine = new LyricEngine()
