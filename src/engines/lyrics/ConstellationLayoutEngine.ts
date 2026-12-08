import { createRng, hashString } from '@/lib/lyricverse/rng'
import type { ConstellationMode, LyricWord, Song } from './types'

export const CONSTELLATION_MODES: ConstellationMode[] = ['organic', 'galaxy', 'wave', 'sequential']

const MIN_WORD_SEPARATION = 1.05

export interface ConstellationLayout {
  targets: Record<ConstellationMode, Float32Array>
  edges: Record<ConstellationMode, Uint32Array>
  maxEdges: number
}

export function activeLineIndexAt(song: Song, time: number): number {
  return song.lines.findIndex((line) => time >= line.start && time < line.end)
}

export function activeWordIndexAt(song: Song, time: number): number {
  const words = song.words
  for (let i = 0; i < words.length; i++) {
    const w = words[i]
    if (time >= w.start && time < w.end) return i
  }
  return -1
}

export function nextWordIndexAt(song: Song, time: number): number {
  const words = song.words
  for (let i = 0; i < words.length; i++) {
    if (words[i].start > time) return i
  }
  return -1
}

export function previousLineStartAt(song: Song, time: number): number {
  let target = 0
  for (const line of song.lines) {
    if (line.start < time - 1) target = line.start
  }
  return target
}

export function nextLineStartAt(song: Song, time: number): number | null {
  return song.lines.find((line) => line.start > time + 0.1)?.start ?? null
}

export function sectionAtTime(song: Song, time: number) {
  return song.sections?.find((section) => time >= section.start && time < section.end)
}

export function buildLyricWords(song: Song, positions: Float32Array): LyricWord[] {
  return song.words.map((word) => {
    const o = word.index * 3
    return {
      id: word.index + 1,
      text: word.text,
      startTime: word.start,
      endTime: word.end,
      lineId: word.lineIndex + 1,
      position: [positions[o] ?? 0, positions[o + 1] ?? 0, positions[o + 2] ?? 0],
      opacity: 0,
      glow: 0,
      particleSize: 0.28,
    }
  })
}

/**
 * ConstellationLayoutEngine computes 3D star coordinates for all 4 geometric modes
 * while preserving exact chronological word ordering and strictly sequential edges [i-1, i].
 *
 * Modes:
 * - organic: Organic Constellation — flowing continuous cosmic trail from previous star
 * - galaxy: Spiral Galaxy — continuously expanding 3D spiral in chronological order
 * - wave: Wave Constellation — flowing ribbon wave path (animated live along Y)
 * - sequential: Galaxy Expansion — compact core cluster expanding radially outward over the song
 */
export class ConstellationLayoutEngine {
  compute(song: Song): ConstellationLayout {
    const wordCount = song.words.length
    const rng = createRng(hashString(song.id))

    const targets = {
      organic: new Float32Array(wordCount * 3),
      galaxy: new Float32Array(wordCount * 3),
      wave: new Float32Array(wordCount * 3),
      sequential: new Float32Array(wordCount * 3),
    } satisfies Record<ConstellationMode, Float32Array>

    if (wordCount === 0) {
      const emptyEdges = new Uint32Array(0)
      return {
        targets,
        edges: { organic: emptyEdges, galaxy: emptyEdges, wave: emptyEdges, sequential: emptyEdges },
        maxEdges: 0,
      }
    }

    // 1. ORGANIC CONSTELLATION: Continuous natural stepping from word[i-1] -> word[i]
    let orgX = -1.2
    let orgY = 0.6
    let orgZ = 0.4
    let orgHeading = 0.35
    let orgPitch = 0.08
    let lastLine = -1

    for (let index = 0; index < wordCount; index++) {
      const word = song.words[index]
      const o = index * 3
      const l = word.lineIndex

      if (index === 0) {
        targets.organic[o] = orgX
        targets.organic[o + 1] = orgY
        targets.organic[o + 2] = orgZ
      } else {
        const lineChanged = l !== lastLine
        if (lineChanged) {
          // Gentle cosmic turn at a new phrase without disconnecting from the previous star
          orgHeading += (rng() > 0.5 ? 1 : -1) * (0.65 + rng() * 0.55)
          orgPitch = (rng() - 0.5) * 0.45
        } else {
          orgHeading += (rng() - 0.5) * 0.52
          orgPitch = Math.max(-0.45, Math.min(0.45, orgPitch + (rng() - 0.5) * 0.25))
        }

        const stepLen = lineChanged ? 2.15 + rng() * 0.45 : 1.65 + rng() * 0.38
        orgX += Math.cos(orgHeading) * Math.cos(orgPitch) * stepLen
        orgY += Math.sin(orgPitch) * stepLen * 0.85 + (lineChanged ? -0.42 : (rng() - 0.5) * 0.25)
        orgZ += Math.sin(orgHeading) * Math.cos(orgPitch) * stepLen * 0.65

        // Soft inward steering when drifting too far from cosmic center so composition stays balanced
        const radial = Math.hypot(orgX, orgY, orgZ)
        if (radial > 11.5) {
          orgHeading = Math.atan2(-orgZ, -orgX) + (rng() - 0.5) * 0.8
        }

        targets.organic[o] = orgX
        targets.organic[o + 1] = orgY
        targets.organic[o + 2] = orgZ
      }
      lastLine = l

      // 2. SPIRAL GALAXY: Single continuous chronological expanding 3D spiral
      const spiralProgress = index / Math.max(wordCount - 1, 1)
      const spiralAngle = index * 0.52
      const spiralRadius = 1.15 + Math.pow(index, 0.72) * 0.56
      targets.galaxy[o] = Math.cos(spiralAngle) * spiralRadius
      targets.galaxy[o + 1] = Math.sin(spiralAngle * 0.5) * 1.15 + (spiralProgress - 0.5) * -2.6
      targets.galaxy[o + 2] = Math.sin(spiralAngle) * spiralRadius * 0.85

      // 3. WAVE CONSTELLATION: Continuous serpentine wave path flowing through depth
      const colsPerSweep = 10
      const sweepIndex = Math.floor(index / colsPerSweep)
      const colInSweep = index % colsPerSweep
      const dir = sweepIndex % 2 === 0 ? 1 : -1
      const normCol = colInSweep - (colsPerSweep - 1) / 2
      const waveX = dir * normCol * 1.75
      const waveY =
        Math.sin(index * 0.58) * 1.45 + (1.8 - sweepIndex * 1.15) + Math.cos(index * 0.23) * 0.35
      const waveZ = -sweepIndex * 1.35 + 2.2 + Math.cos(index * 0.44) * 0.65
      targets.wave[o] = waveX
      targets.wave[o + 1] = waveY
      targets.wave[o + 2] = waveZ

      // 4. GALAXY EXPANSION (`sequential`): Compact core cluster that expands radially outward
      const expansionT = index / Math.max(wordCount - 1, 1)
      const expandRadius = 0.75 + Math.pow(expansionT, 0.85) * 9.8
      const goldenAngle = index * 2.399963229728653 // Golden angle keeps chronological hops readable
      const elevation = ((index % 7) - 3) * 0.28 + Math.sin(index * 0.4) * 0.55
      targets.sequential[o] = Math.cos(goldenAngle) * expandRadius
      targets.sequential[o + 1] = elevation * (0.45 + expansionT * 0.85)
      targets.sequential[o + 2] = Math.sin(goldenAngle) * expandRadius * 0.78
    }

    // Center organic cloud around origin so framing stays natural regardless of length
    centerPositions(targets.organic, wordCount)

    for (const mode of CONSTELLATION_MODES) {
      deconflictPositions(targets[mode], wordCount)
    }

    const chronologicalEdges = buildChronologicalEdges(wordCount)
    const edges = {
      organic: chronologicalEdges,
      galaxy: chronologicalEdges,
      wave: chronologicalEdges,
      sequential: chronologicalEdges,
    } satisfies Record<ConstellationMode, Uint32Array>

    return {
      targets,
      edges,
      maxEdges: chronologicalEdges.length / 2,
    }
  }
}

export const constellationLayoutEngine = new ConstellationLayoutEngine()

export function computeConstellationLayout(song: Song): ConstellationLayout {
  return constellationLayoutEngine.compute(song)
}

function centerPositions(positions: Float32Array, count: number) {
  if (count === 0) return
  let sx = 0
  let sy = 0
  let sz = 0
  for (let i = 0; i < count; i++) {
    const o = i * 3
    sx += positions[o]
    sy += positions[o + 1]
    sz += positions[o + 2]
  }
  const cx = sx / count
  const cy = sy / count
  const cz = sz / count
  for (let i = 0; i < count; i++) {
    const o = i * 3
    positions[o] -= cx
    positions[o + 1] -= cy
    positions[o + 2] -= cz
  }
}

/** Gently separates nearby stars in 3D space so labels and stars never overlap. */
function deconflictPositions(positions: Float32Array, count: number) {
  const minSq = MIN_WORD_SEPARATION * MIN_WORD_SEPARATION
  for (let i = 1; i < count; i++) {
    const ix = i * 3
    const windowStart = Math.max(0, i - 36)
    for (let j = windowStart; j < i; j++) {
      const jx = j * 3
      const dx = positions[ix] - positions[jx]
      const dy = positions[ix + 1] - positions[jx + 1]
      const dz = positions[ix + 2] - positions[jx + 2]
      const dSq = dx * dx + dy * dy + dz * dz
      if (dSq < minSq) {
        const d = Math.max(Math.sqrt(dSq), 0.01)
        const push = (MIN_WORD_SEPARATION - d) * 0.6
        positions[ix] += (dx / d) * push
        positions[ix + 1] += (dy / d) * push + 0.16
        positions[ix + 2] += (dz / d) * push
      }
    }
  }
}

/**
 * Strictly chronological edge list: connects word[0]->word[1]->word[2]->...
 * Never creates shortcuts or random connections between non-adjacent words.
 */
export function buildChronologicalEdges(wordCount: number): Uint32Array {
  if (wordCount < 2) return new Uint32Array(0)
  const pairs = new Uint32Array((wordCount - 1) * 2)
  for (let i = 1; i < wordCount; i++) {
    const o = (i - 1) * 2
    pairs[o] = i - 1
    pairs[o + 1] = i
  }
  return pairs
}
