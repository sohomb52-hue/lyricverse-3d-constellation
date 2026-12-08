import { createRng, hashString } from '@/lib/lyricverse/rng'
import type { ConstellationMode, LyricWord, Song } from './types'

export const CONSTELLATION_MODES: ConstellationMode[] = ['organic', 'galaxy', 'wave', 'sequential']

const MIN_WORD_SEPARATION = 3.6
const MIN_SCREEN_PLANE_SEPARATION = 2.9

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

    // 1. ORGANIC CONSTELLATION: Wide natural stepping from word[i-1] -> word[i]
    let orgX = -2.4
    let orgY = 0.8
    let orgZ = 0.4
    let orgHeading = 0.32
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
          orgHeading += (rng() > 0.5 ? 1 : -1) * (0.6 + rng() * 0.45)
          orgPitch = (rng() - 0.5) * 0.42
        } else {
          orgHeading += (rng() - 0.5) * 0.42
          orgPitch = Math.max(-0.4, Math.min(0.4, orgPitch + (rng() - 0.5) * 0.22))
        }

        const stepLen = lineChanged ? 4.4 + rng() * 0.8 : 3.4 + rng() * 0.65
        orgX += Math.cos(orgHeading) * Math.cos(orgPitch) * stepLen
        orgY += Math.sin(orgPitch) * stepLen * 0.85 + (lineChanged ? -0.95 : (rng() - 0.5) * 0.55)
        orgZ += Math.sin(orgHeading) * Math.cos(orgPitch) * stepLen * 0.52

        const radial = Math.hypot(orgX, orgY, orgZ)
        if (radial > 18) {
          orgHeading = Math.atan2(-orgZ, -orgX) + (rng() - 0.5) * 0.7
        }

        targets.organic[o] = orgX
        targets.organic[o + 1] = orgY
        targets.organic[o + 2] = orgZ
      }
      lastLine = l

      // 2. SPIRAL GALAXY: Wide chronological 3D spiral with clean label spacing
      const spiralProgress = index / Math.max(wordCount - 1, 1)
      const spiralAngle = index * 0.82
      const spiralRadius = 3.2 + Math.pow(index, 0.74) * 0.92
      targets.galaxy[o] = Math.cos(spiralAngle) * spiralRadius
      targets.galaxy[o + 1] = Math.sin(spiralAngle * 0.55) * 2.2 + (spiralProgress - 0.5) * -4.5
      targets.galaxy[o + 2] = Math.sin(spiralAngle) * spiralRadius * 0.7

      // 3. WAVE CONSTELLATION: Spacious 6-word serpentine ribbon matching visible window
      const colsPerSweep = 6
      const sweepIndex = Math.floor(index / colsPerSweep)
      const colInSweep = index % colsPerSweep
      const dir = sweepIndex % 2 === 0 ? 1 : -1
      const normCol = colInSweep - (colsPerSweep - 1) / 2
      const waveX = dir * normCol * 3.85
      const waveY =
        Math.sin(index * 0.62) * 2.2 + (2.4 - sweepIndex * 2.8) + Math.cos(index * 0.25) * 0.5
      const waveZ = -sweepIndex * 2.6 + 2.2 + Math.cos(index * 0.44) * 0.9
      targets.wave[o] = waveX
      targets.wave[o + 1] = waveY
      targets.wave[o + 2] = waveZ

      // 4. GALAXY EXPANSION (`sequential`): Spacious golden-angle expansion
      const expansionT = index / Math.max(wordCount - 1, 1)
      const expandRadius = 2.8 + Math.pow(index, 0.72) * 1.05
      const goldenAngle = index * 2.399963229728653
      const elevation = ((index % 5) - 2) * 0.9 + Math.sin(index * 0.5) * 1.1
      targets.sequential[o] = Math.cos(goldenAngle) * expandRadius
      targets.sequential[o + 1] = elevation * (0.65 + expansionT * 0.75)
      targets.sequential[o + 2] = Math.sin(goldenAngle) * expandRadius * 0.72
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

/** Gently separates nearby stars in 3D space and XY plane so word labels never overlap. */
function deconflictPositions(positions: Float32Array, count: number) {
  const minSq = MIN_WORD_SEPARATION * MIN_WORD_SEPARATION
  const minPlaneSq = MIN_SCREEN_PLANE_SEPARATION * MIN_SCREEN_PLANE_SEPARATION
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 1; i < count; i++) {
      const ix = i * 3
      const windowStart = Math.max(0, i - 12)
      for (let j = windowStart; j < i; j++) {
        const jx = j * 3
        let dx = positions[ix] - positions[jx]
        let dy = positions[ix + 1] - positions[jx + 1]
        const dz = positions[ix + 2] - positions[jx + 2]
        const dSq = dx * dx + dy * dy + dz * dz
        let planeSq = dx * dx + dy * dy
        if (dSq < minSq || planeSq < minPlaneSq) {
          if (planeSq < 0.0004) {
            dx = i % 2 === 0 ? 1.0 : -1.0
            dy = 0.65
            planeSq = dx * dx + dy * dy
          }
          const planeD = Math.sqrt(planeSq)
          const d3 = Math.sqrt(dSq)
          const push = Math.max(MIN_WORD_SEPARATION - d3, MIN_SCREEN_PLANE_SEPARATION - planeD) * 1.05
          positions[ix] += (dx / planeD) * push
          positions[ix + 1] += (dy / planeD) * push + (Math.abs(dy) < 0.8 ? 0.45 : 0)
          positions[ix + 2] += dz * 0.25
        }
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
