import { createEmptySong } from './LyricParser'
import {
  activeLineIndexAt,
  activeWordIndexAt,
  buildLyricWords,
  computeConstellationLayout,
  nextWordIndexAt,
  type ConstellationLayout,
} from './LyricTimeline'
import type { ConstellationMode, LyricWord, Song, WordRecord } from './types'

export const WORD_STATE_STRIDE = 4

export const STATE_LABEL = 0
export const STATE_GLOW = 1
export const STATE_HALO = 2
export const STATE_SETTLED = 3

const APPEAR_SECONDS = 0.35
const HALO_ATTACK = 0.08
const HALO_RELEASE = 0.25
const SETTLE_SECONDS = 10
const SETTLE_LABEL = 0.62
const SETTLE_GLOW = 0.44

export function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = Math.min(Math.max((value - edge0) / (edge1 - edge0), 0), 1)
  return t * t * (3 - 2 * t)
}

/**
 * Deterministic light/size sampler for a single word at `time`.
 * Guarantees exact star & label restoration on forward/backward seek.
 */
export function sampleWordState(word: WordRecord, time: number, out: Float32Array, offset: number) {
  const { start, end } = word
  const appear = smoothstep(start, start + APPEAR_SECONDS, time)
  const halo =
    appear *
    smoothstep(start - 0.02, start + HALO_ATTACK, time) *
    (1 - smoothstep(end, end + HALO_RELEASE, time))
  const settle = smoothstep(end, end + SETTLE_SECONDS, time)
  const label = appear * (1 - settle * (1 - SETTLE_LABEL))
  const glow = appear * (1 - settle * (1 - SETTLE_GLOW) + halo * 0.9)

  out[offset + STATE_LABEL] = label
  out[offset + STATE_GLOW] = glow
  out[offset + STATE_HALO] = halo
  out[offset + STATE_SETTLED] = smoothstep(end, end + 1.2, time)
}

export interface EngineEvaluation {
  currentWordIndex: number
  nextWordIndex: number
  activeLineIndex: number
  activeWords: LyricWord[]
  renderedStarCount: number
  connectionCount: number
  failedWordCount: number
}

export class LyricEngine {
  private song: Song = createEmptySong()
  private mode: ConstellationMode = 'sequential'
  private layout: ConstellationLayout = computeConstellationLayout(this.song)
  private words: LyricWord[] = []
  private scratchState = new Float32Array(4)

  setSong(song: Song) {
    this.song = song
    const isWordLevel = song.words.length > 0 && song.timestampType !== 'line'
    this.layout = computeConstellationLayout(isWordLevel ? song : createEmptySong())
    this.words = isWordLevel ? buildLyricWords(song, this.layout.targets[this.mode]) : []
  }

  setMode(mode: ConstellationMode) {
    if (this.mode === mode) return
    this.mode = mode
    const positions = this.layout.targets[mode]
    for (let i = 0; i < this.words.length; i++) {
      const o = i * 3
      this.words[i].position[0] = positions[o] ?? 0
      this.words[i].position[1] = positions[o + 1] ?? 0
      this.words[i].position[2] = positions[o + 2] ?? 0
    }
  }

  getSong(): Song {
    return this.song
  }

  getLayout(): ConstellationLayout {
    return this.layout
  }

  getWords(): readonly LyricWord[] {
    return this.words
  }

  getWord(index: number): LyricWord | null {
    return index >= 0 && index < this.words.length ? this.words[index] : null
  }

  /**
   * Returns all words whose timestamps match `currentTime` (`startTime <= currentTime < endTime`).
   * Never fabricates word-level matches when only line-level timing exists.
   */
  getActiveLyrics(currentTime: number): LyricWord[] {
    if (this.song.timestampType === 'line') return []
    const active: LyricWord[] = []
    for (let i = 0; i < this.words.length; i++) {
      const w = this.words[i]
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
        renderedStarCount: 0,
        connectionCount: 0,
        failedWordCount: this.song.failedWordCount ?? 0,
      }
    }

    let renderedStarCount = 0
    const wordRecords = this.song.words
    const activeWords: LyricWord[] = []

    for (let i = 0; i < wordRecords.length; i++) {
      const record = wordRecords[i]
      sampleWordState(record, time, this.scratchState, 0)
      const opacity = this.scratchState[STATE_LABEL]
      const glow = this.scratchState[STATE_GLOW]
      const halo = this.scratchState[STATE_HALO]
      const particleSize = 0.35 + glow * 0.9 + halo * 0.45

      const word = this.words[i]
      if (word) {
        word.opacity = opacity
        word.glow = glow
        word.particleSize = particleSize
        if (time >= word.startTime && time < word.endTime) {
          activeWords.push(word)
        }
      }
      if (time >= record.start) {
        renderedStarCount++
      }
    }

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
      renderedStarCount,
      connectionCount,
      failedWordCount: this.song.failedWordCount ?? 0,
    }
  }
}

export const lyricEngine = new LyricEngine()
