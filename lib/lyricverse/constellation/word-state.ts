import type { WordRecord } from '../types'

export const WORD_STATE_STRIDE = 4

export const STATE_LABEL = 0
export const STATE_GLOW = 1
export const STATE_HALO = 2
export const STATE_SETTLED = 3

const APPEAR_SECONDS = 0.35
const HALO_ATTACK = 0.08
const HALO_RELEASE = 0.25
const SETTLE_SECONDS = 10
const SETTLE_LABEL = 0.6
const SETTLE_GLOW = 0.42

export function smoothstep(edge0: number, edge1: number, value: number) {
  const t = Math.min(Math.max((value - edge0) / (edge1 - edge0), 0), 1)
  return t * t * (3 - 2 * t)
}

/**
 * Writes the light state of one word at `time` into `out`:
 * label alpha, star glow, current-word halo and settled (completed) weight.
 * Previous words fade toward a readable floor instead of disappearing.
 */
export function sampleWord(word: WordRecord, time: number, out: Float32Array, offset: number) {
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
