import type { LyricWord, Song, WordRecord } from './types'

export const WORD_STATE_STRIDE = 4

export const STATE_LABEL = 0
export const STATE_GLOW = 1
export const STATE_HALO = 2
export const STATE_SETTLED = 3

export const VISIBLE_WORD_WINDOW = 6

const IGNITE_LEAD_SECONDS = 0.04
const APPEAR_SECONDS = 0.13
const HALO_ATTACK = 0.05
const HALO_RELEASE = 0.36

export interface WordStar {
  id: number
  index: number
  text: string
  startTime: number
  endTime: number
  lineId: number
  confidence: number
  position: [number, number, number]
  glowIntensity: number
  starSize: number
  appearance: number
  prevWordId: number | null
}

export function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = Math.min(Math.max((value - edge0) / (edge1 - edge0), 0), 1)
  return t * t * (3 - 2 * t)
}

export function latestStartedWordIndexAt(words: readonly WordRecord[], time: number): number {
  let latest = -1
  for (let i = 0; i < words.length; i++) {
    if (time >= words[i].start - IGNITE_LEAD_SECONDS) latest = i
    else break
  }
  return latest
}

/**
 * Returns the active phrase focus window [minVisibleIndex..latestIdx] used by
 * CameraRig to frame the active 5-6 words clearly without hiding completed stars.
 */
export function computeWindowFade(words: readonly WordRecord[], latestIdx: number, _time: number): {
  minVisibleIndex: number
  trailingFade: number
} {
  if (latestIdx < 0 || words.length === 0) {
    return { minVisibleIndex: 0, trailingFade: 0 }
  }
  const minVisibleIndex = Math.max(0, latestIdx - VISIBLE_WORD_WINDOW + 1)
  return { minVisibleIndex, trailingFade: 1 }
}

/**
 * Deterministic light/size sampler that keeps ALL started stars and completed
 * words visible on the 2D constellation while keeping the current word brightest
 * and softly dimming distant earlier labels so nothing visually clashes.
 */
export function sampleWordWindowState(
  words: readonly WordRecord[],
  index: number,
  latestIdx: number,
  time: number,
  out: Float32Array,
  offset: number,
) {
  const word = words[index]
  if (!word || latestIdx < 0 || index > latestIdx) {
    out[offset + STATE_LABEL] = 0
    out[offset + STATE_GLOW] = 0
    out[offset + STATE_HALO] = 0
    out[offset + STATE_SETTLED] = 0
    return
  }

  const { start, end } = word
  const appear = smoothstep(start - IGNITE_LEAD_SECONDS, start - IGNITE_LEAD_SECONDS + APPEAR_SECONDS, time)
  const halo =
    appear *
    smoothstep(start - IGNITE_LEAD_SECONDS, start + HALO_ATTACK, time) *
    (1 - smoothstep(end, end + HALO_RELEASE, time))

  const distanceBehind = Math.max(0, latestIdx - index)
  const inRecentFocus = distanceBehind < VISIBLE_WORD_WINDOW
  const labelWeight = inRecentFocus ? Math.max(0.76, 1 - distanceBehind * 0.045) : 0.34
  const glowWeight = inRecentFocus ? Math.max(0.68, 1 - distanceBehind * 0.06) : 0.42

  out[offset + STATE_LABEL] = appear * labelWeight
  out[offset + STATE_GLOW] = appear * (glowWeight * 0.8 + halo * 1.35)
  out[offset + STATE_HALO] = halo
  out[offset + STATE_SETTLED] = smoothstep(end, end + 0.8, time)
}

/** Single-word compatibility sampler. */
export function sampleWordState(word: WordRecord, time: number, out: Float32Array, offset: number) {
  const { start, end } = word
  const appear = smoothstep(start - IGNITE_LEAD_SECONDS, start - IGNITE_LEAD_SECONDS + APPEAR_SECONDS, time)
  const halo =
    appear *
    smoothstep(start - IGNITE_LEAD_SECONDS, start + HALO_ATTACK, time) *
    (1 - smoothstep(end, end + HALO_RELEASE, time))
  const settle = smoothstep(end, end + 4.0, time)
  out[offset + STATE_LABEL] = appear * (1 - settle * 0.55)
  out[offset + STATE_GLOW] = appear * (1 - settle * 0.52 + halo * 1.25)
  out[offset + STATE_HALO] = halo
  out[offset + STATE_SETTLED] = smoothstep(end, end + 0.8, time)
}

export class WordStarEngine {
  private stars: WordStar[] = []
  private lyricWords: LyricWord[] = []
  private scratch = new Float32Array(WORD_STATE_STRIDE)

  setSong(song: Song, positions: Float32Array) {
    if (song.words.length === 0) {
      this.stars = []
      this.lyricWords = []
      return
    }

    this.stars = song.words.map((word, idx) => {
      const o = word.index * 3
      return {
        id: word.index + 1,
        index: word.index,
        text: word.text,
        startTime: word.start,
        endTime: word.end,
        lineId: word.lineIndex + 1,
        confidence: word.confidence ?? 1,
        position: [positions[o] ?? 0, positions[o + 1] ?? 0, positions[o + 2] ?? 0],
        glowIntensity: 0,
        starSize: 0.28,
        appearance: 0,
        prevWordId: idx > 0 ? idx : null,
      }
    })

    this.lyricWords = this.stars.map((star) => ({
      id: star.id,
      text: star.text,
      startTime: star.startTime,
      endTime: star.endTime,
      lineId: star.lineId,
      confidence: star.confidence,
      position: [...star.position] as [number, number, number],
      opacity: 0,
      glow: 0,
      particleSize: 0.28,
    }))
  }

  updatePositions(positions: Float32Array) {
    for (let i = 0; i < this.stars.length; i++) {
      const o = i * 3
      const x = positions[o] ?? 0
      const y = positions[o + 1] ?? 0
      const z = positions[o + 2] ?? 0
      this.stars[i].position[0] = x
      this.stars[i].position[1] = y
      this.stars[i].position[2] = z
      if (this.lyricWords[i]) {
        this.lyricWords[i].position[0] = x
        this.lyricWords[i].position[1] = y
        this.lyricWords[i].position[2] = z
      }
    }
  }

  getStars(): readonly WordStar[] {
    return this.stars
  }

  getLyricWords(): readonly LyricWord[] {
    return this.lyricWords
  }

  getWord(index: number): LyricWord | null {
    return index >= 0 && index < this.lyricWords.length ? this.lyricWords[index] : null
  }

  evaluateAt(song: Song, time: number): {
    activeWords: LyricWord[]
    visibleStars: WordStar[]
    renderedStarCount: number
    minVisibleIndex: number
    latestWordIndex: number
  } {
    const activeWords: LyricWord[] = []
    const visibleStars: WordStar[] = []
    const latestWordIndex = latestStartedWordIndexAt(song.words, time)
    const { minVisibleIndex } = computeWindowFade(song.words, latestWordIndex, time)
    let renderedStarCount = 0

    for (let i = 0; i < song.words.length; i++) {
      const record = song.words[i]
      sampleWordWindowState(song.words, i, latestWordIndex, time, this.scratch, 0)
      const label = this.scratch[STATE_LABEL]
      const glow = this.scratch[STATE_GLOW]
      const halo = this.scratch[STATE_HALO]
      const appearance = smoothstep(record.start - IGNITE_LEAD_SECONDS, record.start - IGNITE_LEAD_SECONDS + APPEAR_SECONDS, time)
      const starSize = 0.28 + glow * 0.85 + halo * 0.6

      const star = this.stars[i]
      if (star) {
        star.appearance = appearance
        star.glowIntensity = glow
        star.starSize = starSize
        if (i <= latestWordIndex && glow > 0.005) {
          visibleStars.push(star)
        }
      }

      const word = this.lyricWords[i]
      if (word) {
        word.opacity = label
        word.glow = glow
        word.particleSize = starSize
        if (time >= word.startTime - IGNITE_LEAD_SECONDS && time < word.endTime) {
          activeWords.push(word)
        }
      }

      if (i <= latestWordIndex && glow > 0.005) {
        renderedStarCount++
      }
    }

    return { activeWords, visibleStars, renderedStarCount, minVisibleIndex, latestWordIndex }
  }
}
