import type { LyricWord, Song, WordRecord } from './types'

export const WORD_STATE_STRIDE = 4

export const STATE_LABEL = 0
export const STATE_GLOW = 1
export const STATE_HALO = 2
export const STATE_SETTLED = 3

const APPEAR_SECONDS = 0.2
const HALO_ATTACK = 0.08
const HALO_RELEASE = 0.42
const SETTLE_SECONDS = 5.0
const SETTLE_LABEL = 0.62
const SETTLE_GLOW = 0.42

export interface WordStar {
  id: number
  index: number
  text: string
  startTime: number
  endTime: number
  lineId: number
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

/**
 * Deterministic light/size sampler for a single word at `time`.
 * Starts as a tiny point of light (`appear` rising smoothly), expands into a bright
 * starburst (`halo` + peak `glow`), then settles into a permanently visible constellation star.
 * Guarantees exact star, glow, and label restoration on forward/backward seek.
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
  const glow = appear * (1 - settle * (1 - SETTLE_GLOW) + halo * 1.15)

  out[offset + STATE_LABEL] = label
  out[offset + STATE_GLOW] = glow
  out[offset + STATE_HALO] = halo
  out[offset + STATE_SETTLED] = smoothstep(end, end + 1.2, time)
}

export class WordStarEngine {
  private stars: WordStar[] = []
  private lyricWords: LyricWord[] = []
  private scratch = new Float32Array(WORD_STATE_STRIDE)

  setSong(song: Song, positions: Float32Array) {
    const isWordLevel = song.words.length > 0 && song.timestampType !== 'line'
    if (!isWordLevel) {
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
  } {
    const activeWords: LyricWord[] = []
    const visibleStars: WordStar[] = []
    let renderedStarCount = 0

    for (let i = 0; i < song.words.length; i++) {
      const record = song.words[i]
      sampleWordState(record, time, this.scratch, 0)
      const label = this.scratch[STATE_LABEL]
      const glow = this.scratch[STATE_GLOW]
      const halo = this.scratch[STATE_HALO]
      const appearance = smoothstep(record.start, record.start + APPEAR_SECONDS, time)
      const starSize = 0.28 + glow * 0.85 + halo * 0.6

      const star = this.stars[i]
      if (star) {
        star.appearance = appearance
        star.glowIntensity = glow
        star.starSize = starSize
        if (time >= star.startTime) {
          visibleStars.push(star)
        }
      }

      const word = this.lyricWords[i]
      if (word) {
        word.opacity = label
        word.glow = glow
        word.particleSize = starSize
        if (time >= word.startTime && time < word.endTime) {
          activeWords.push(word)
        }
      }

      if (time >= record.start) {
        renderedStarCount++
      }
    }

    return { activeWords, visibleStars, renderedStarCount }
  }
}
