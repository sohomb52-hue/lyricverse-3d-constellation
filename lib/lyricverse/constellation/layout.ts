import { createRng, hashString } from '../rng'
import type { ConstellationMode, Song } from '../types'

export const MODES: ConstellationMode[] = ['sequential', 'organic', 'wave', 'galaxy']

/** Invisible gravitational centres. Each lyric line orbits one of them. */
export const GRAVITY_CENTRES: readonly [number, number, number][] = [
  [-3.6, 1.2, -4],
  [4.2, -1.4, -6],
  [0.4, 3.4, -9],
]

const EDGE_THRESHOLD: Record<ConstellationMode, number> = {
  sequential: 2.1,
  organic: 2.6,
  wave: 2.0,
  galaxy: 2.3,
}

const NEIGHBOUR_WINDOW = 90
const NEIGHBOURS_PER_WORD = 2

export interface ConstellationLayout {
  /** Target xyz per word for each mode, flattened as [x0, y0, z0, x1, ...]. */
  targets: Record<ConstellationMode, Float32Array>
  /** Constellation line segments per mode, flattened as word index pairs. */
  edges: Record<ConstellationMode, Uint32Array>
  maxEdges: number
}

export function computeLayout(song: Song): ConstellationLayout {
  const wordCount = song.words.length
  const lineCount = song.lines.length
  const rng = createRng(hashString(song.id))

  const lineSizes = new Array<number>(lineCount).fill(0)
  const slot = new Array<number>(wordCount)
  for (const word of song.words) {
    slot[word.index] = lineSizes[word.lineIndex]++
  }

  const anchors = organicAnchors(lineCount, rng)
  const targets = {
    sequential: new Float32Array(wordCount * 3),
    organic: new Float32Array(wordCount * 3),
    wave: new Float32Array(wordCount * 3),
    galaxy: new Float32Array(wordCount * 3),
  } satisfies Record<ConstellationMode, Float32Array>

  let walk = { angle: 0, x: 0, y: 0, z: 0 }
  let previousLine = -1

  for (const word of song.words) {
    const l = word.lineIndex
    const k = slot[word.index]
    const n = lineSizes[l]
    const i = word.index * 3
    const spread = (k - (n - 1) / 2) * 0.92 + Math.sin(k * 1.3 + l) * 0.12

    targets.sequential[i] = Math.sin(l * 0.9) * 2.4 + spread
    targets.sequential[i + 1] = 3.6 - l * 1.35 - (k - (n - 1) / 2) ** 2 * 0.05 + Math.cos(k * 0.9 + l * 0.5) * 0.25
    targets.sequential[i + 2] = Math.sin(l * 0.6) * 0.9 + Math.sin(k * 0.7) * 0.3

    if (l !== previousLine) {
      walk = { angle: rng() * Math.PI * 2, ...anchors[l] }
      previousLine = l
    }
    const anchor = anchors[l]
    walk.angle += (rng() - 0.5) * 1.6
    let nextX = walk.x + Math.cos(walk.angle) * 0.82
    let nextY = walk.y + Math.sin(walk.angle) * 0.82
    const reachX = nextX - anchor.x
    const reachY = nextY - anchor.y
    if (Math.hypot(reachX, reachY) > 2.2) {
      nextX = anchor.x + reachX * 0.6
      nextY = anchor.y + reachY * 0.6
    }
    walk.x = nextX
    walk.y = nextY
    walk.z += (rng() - 0.5) * 0.5
    targets.organic[i] = walk.x
    targets.organic[i + 1] = walk.y
    targets.organic[i + 2] = walk.z

    targets.wave[i] = spread * 1.05
    targets.wave[i + 1] = Math.sin(spread * 0.45 + l * 0.7) * 1.0 + 1.6 - l * 0.95
    targets.wave[i + 2] = -l * 0.85 + 1.5 + Math.cos(spread * 0.3 + l) * 0.5

    const arm = l % 4
    const ring = Math.floor(l / 4)
    const base = arm * (Math.PI / 2) + ring * 0.55
    const radius = (1.1 + k * 0.5 + ring * 0.25) * (1 + 0.05 * Math.sin(l * 3 + k))
    const angle = base + k * 0.3
    targets.galaxy[i] = Math.cos(angle) * radius
    targets.galaxy[i + 1] = Math.sin(k * 0.8 + l) * 0.35 + ring * 0.2
    targets.galaxy[i + 2] = Math.sin(angle) * radius * 0.6
  }

  const edges = {} as Record<ConstellationMode, Uint32Array>
  let maxEdges = 0
  for (const mode of MODES) {
    edges[mode] = buildEdges(song, targets[mode], EDGE_THRESHOLD[mode])
    maxEdges = Math.max(maxEdges, edges[mode].length / 2)
  }

  return { targets, edges, maxEdges }
}

function organicAnchors(lineCount: number, rng: () => number) {
  const anchors: { x: number; y: number; z: number }[] = []
  for (let l = 0; l < lineCount; l++) {
    let candidate = { x: 0, y: 0, z: 0 }
    for (let attempt = 0; attempt < 40; attempt++) {
      candidate = {
        x: (rng() * 2 - 1) * 7.5,
        y: (rng() * 2 - 1) * 4.2,
        z: -rng() * 6 + 1.5,
      }
      const crowded = anchors.slice(-16).some((other) => distance(candidate, other) < 3.4)
      if (!crowded) break
    }
    anchors.push(candidate)
  }
  return anchors
}

function distance(a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
}

/**
 * Builds constellation lines from the actual target geometry: each word links to
 * its predecessor in the same line, plus its nearest stars from other lines.
 */
function buildEdges(song: Song, positions: Float32Array, threshold: number): Uint32Array {
  const pairs: number[] = []
  const thresholdSq = threshold * threshold
  const words = song.words

  for (let i = 1; i < words.length; i++) {
    if (words[i].lineIndex === words[i - 1].lineIndex) pairs.push(i - 1, i)
  }

  for (let i = 0; i < words.length; i++) {
    const candidates: { j: number; d: number }[] = []
    for (let j = Math.max(0, i - NEIGHBOUR_WINDOW); j < i; j++) {
      if (words[j].lineIndex === words[i].lineIndex) continue
      const dx = positions[i * 3] - positions[j * 3]
      const dy = positions[i * 3 + 1] - positions[j * 3 + 1]
      const dz = positions[i * 3 + 2] - positions[j * 3 + 2]
      const d = dx * dx + dy * dy + dz * dz
      if (d <= thresholdSq) candidates.push({ j, d })
    }
    candidates.sort((a, b) => a.d - b.d)
    for (const { j } of candidates.slice(0, NEIGHBOURS_PER_WORD)) pairs.push(j, i)
  }

  return Uint32Array.from(pairs)
}
