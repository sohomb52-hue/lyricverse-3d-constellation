import { createRng, hashString } from '@/lib/lyricverse/rng'
import type { ConstellationMode, LyricWord, Song } from './types'

export const CONSTELLATION_MODES: ConstellationMode[] = ['organic', 'galaxy', 'wave', 'sequential']

const MIN_2D_SEPARATION = 3.6
const LABEL_CLEAR_X = 3.5
const LABEL_CLEAR_Y = 1.9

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
      confidence: word.confidence ?? 1,
      position: [positions[o] ?? 0, positions[o + 1] ?? 0, 0],
      opacity: 0,
      glow: 0,
      particleSize: 0.28,
    }
  })
}

/**
 * ConstellationLayoutEngine computes flat 2D star coordinates (`z = 0`) for all
 * 4 modes while preserving exact chronological word order and sequential edges [i-1, i].
 *
 * Modes (all strictly 2D on the z=0 plane):
 * - organic: Meandering 2D celestial trail flowing across the starfield
 * - galaxy: Expanding 2D Archimedean spiral in chronological order
 * - wave: Flowing 2D sine ribbon wave across sweeps
 * - sequential: Compact 2D cluster expanding radially into an open galaxy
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

    // 1. ORGANIC CONSTELLATION (2D): Spacious meandering celestial path on XY plane
    let orgX = -4.0
    let orgY = 1.4
    let orgHeading = 0.18
    let lastLine = -1

    for (let index = 0; index < wordCount; index++) {
      const word = song.words[index]
      const o = index * 3
      const l = word.lineIndex

      if (index === 0) {
        targets.organic[o] = orgX
        targets.organic[o + 1] = orgY
        targets.organic[o + 2] = 0
      } else {
        const lineChanged = l !== lastLine
        if (lineChanged) {
          // Turn gracefully into a new phrase row below previous words
          const baseDir = l % 2 === 0 ? 0.12 : Math.PI - 0.12
          orgHeading = baseDir + (rng() - 0.5) * 0.36
          orgY -= 3.4 + rng() * 0.6
          orgX += Math.cos(orgHeading) * 3.8
        } else {
          orgHeading += (rng() - 0.5) * 0.34
          const stepLen = 3.9 + rng() * 0.75
          orgX += Math.cos(orgHeading) * stepLen
          orgY += Math.sin(orgHeading) * stepLen * 0.45 - 0.35
        }

        // Gently curve back toward central X corridor if trail wanders too wide
        if (orgX > 18) orgHeading = Math.PI - 0.28 + (rng() - 0.5) * 0.25
        if (orgX < -18) orgHeading = 0.28 + (rng() - 0.5) * 0.25

        targets.organic[o] = orgX
        targets.organic[o + 1] = orgY
        targets.organic[o + 2] = 0
      }
      lastLine = l

      // 2. SPIRAL GALAXY (2D): Clean flat 2D spiral expanding chronologically
      const spiralAngle = index * 0.72
      const spiralRadius = 3.2 + Math.pow(index, 0.78) * 1.18
      targets.galaxy[o] = Math.cos(spiralAngle) * spiralRadius
      targets.galaxy[o + 1] = Math.sin(spiralAngle) * spiralRadius
      targets.galaxy[o + 2] = 0

      // 3. WAVE CONSTELLATION (2D): Spacious 6-word serpentine wave rows on XY plane
      const colsPerSweep = 6
      const sweepIndex = Math.floor(index / colsPerSweep)
      const colInSweep = index % colsPerSweep
      const dir = sweepIndex % 2 === 0 ? 1 : -1
      const normCol = colInSweep - (colsPerSweep - 1) / 2
      targets.wave[o] = dir * normCol * 4.2
      targets.wave[o + 1] = Math.sin(index * 0.75) * 1.25 + (3.2 - sweepIndex * 3.8)
      targets.wave[o + 2] = 0

      // 4. EXPANDING GALAXY (`sequential`, 2D): Golden-angle radial expansion on XY plane
      const expandRadius = 2.6 + Math.pow(index, 0.74) * 1.35
      const goldenAngle = index * 2.399963229728653
      targets.sequential[o] = Math.cos(goldenAngle) * expandRadius
      targets.sequential[o + 1] = Math.sin(goldenAngle) * expandRadius
      targets.sequential[o + 2] = 0
    }

    centerPositions2D(targets.organic, wordCount)
    centerPositions2D(targets.wave, wordCount)

    for (const mode of CONSTELLATION_MODES) {
      deconflictPositions2D(targets[mode], wordCount)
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

function centerPositions2D(positions: Float32Array, count: number) {
  if (count === 0) return
  let sx = 0
  let sy = 0
  for (let i = 0; i < count; i++) {
    const o = i * 3
    sx += positions[o]
    sy += positions[o + 1]
    positions[o + 2] = 0
  }
  const cx = sx / count
  const cy = sy / count
  for (let i = 0; i < count; i++) {
    const o = i * 3
    positions[o] -= cx
    positions[o + 1] -= cy
  }
}

/**
 * Separates nearby stars on the 2D XY plane (`z = 0`) using accumulated symmetric
 * repulsion forces so neither stars nor horizontal word labels ever overlap.
 */
function deconflictPositions2D(positions: Float32Array, count: number) {
  if (count < 2) return
  const minSq = MIN_2D_SEPARATION * MIN_2D_SEPARATION
  const dispX = new Float32Array(count)
  const dispY = new Float32Array(count)

  for (let pass = 0; pass < 32; pass++) {
    dispX.fill(0)
    dispY.fill(0)
    let anyOverlap = false

    for (let i = 0; i < count; i++) {
      const ix = i * 3
      for (let j = i + 1; j < count; j++) {
        const jx = j * 3
        let dx = positions[jx] - positions[ix]
        let dy = positions[jx + 1] - positions[ix + 1]
        let dSq = dx * dx + dy * dy

        const overlapsBox = Math.abs(dx) < LABEL_CLEAR_X && Math.abs(dy) < LABEL_CLEAR_Y
        if (dSq < minSq || overlapsBox) {
          anyOverlap = true
          if (dSq < 0.0004) {
            dx = (i + j) % 2 === 0 ? 1.0 : -1.0
            dy = 0.75
            dSq = dx * dx + dy * dy
          }
          const dist = Math.sqrt(dSq)
          const radialDeficit = Math.max(0, MIN_2D_SEPARATION - dist)
          const boxDeficit = overlapsBox
            ? Math.min(LABEL_CLEAR_X - Math.abs(dx), LABEL_CLEAR_Y - Math.abs(dy))
            : 0
          const push = Math.max(radialDeficit, boxDeficit) * 0.52
          const nx = dx / dist
          const ny = dy / dist
          dispX[i] -= nx * push
          dispY[i] -= ny * push
          dispX[j] += nx * push
          dispY[j] += ny * push
        }
      }
    }

    if (!anyOverlap) break
    for (let i = 0; i < count; i++) {
      const o = i * 3
      positions[o] += dispX[i]
      positions[o + 1] += dispY[i]
      positions[o + 2] = 0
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
