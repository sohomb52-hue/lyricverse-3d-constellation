import { createRng, hashString } from '@/lib/lyricverse/rng'
import type { ConstellationMode, LyricWord, Song } from './types'

export const CONSTELLATION_MODES: ConstellationMode[] = ['sequential', 'organic', 'wave', 'galaxy']

const EDGE_THRESHOLD: Record<ConstellationMode, number> = {
  sequential: 2.1,
  organic: 2.6,
  wave: 2.0,
  galaxy: 2.3,
}

const NEIGHBOUR_WINDOW = 90
const NEIGHBOURS_PER_WORD = 2
const MIN_WORD_SEPARATION = 0.95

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
      particleSize: 0.35,
    }
  })
}

export function computeConstellationLayout(song: Song): ConstellationLayout {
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
    const spread = (k - (n - 1) / 2) * 1.05 + Math.sin(k * 1.3 + l) * 0.14

    targets.sequential[i] = Math.sin(l * 0.9) * 2.4 + spread
    targets.sequential[i + 1] = 3.6 - l * 1.38 - (k - (n - 1) / 2) ** 2 * 0.05 + Math.cos(k * 0.9 + l * 0.5) * 0.28
    targets.sequential[i + 2] = Math.sin(l * 0.6) * 0.95 + Math.sin(k * 0.7) * 0.35

    if (l !== previousLine) {
      walk = { angle: rng() * Math.PI * 2, ...anchors[l] }
      previousLine = l
    }
    const anchor = anchors[l]
    walk.angle += (rng() - 0.5) * 1.5
    let nextX = walk.x + Math.cos(walk.angle) * 0.95
    let nextY = walk.y + Math.sin(walk.angle) * 0.95
    const reachX = nextX - anchor.x
    const reachY = nextY - anchor.y
    if (Math.hypot(reachX, reachY) > 2.4) {
      nextX = anchor.x + reachX * 0.62
      nextY = anchor.y + reachY * 0.62
    }
    walk.x = nextX
    walk.y = nextY
    walk.z += (rng() - 0.5) * 0.55
    targets.organic[i] = walk.x
    targets.organic[i + 1] = walk.y
    targets.organic[i + 2] = walk.z

    targets.wave[i] = spread * 1.08
    targets.wave[i + 1] = Math.sin(spread * 0.45 + l * 0.7) * 1.05 + 1.6 - l * 0.98
    targets.wave[i + 2] = -l * 0.85 + 1.5 + Math.cos(spread * 0.3 + l) * 0.55

    const arm = l % 4
    const ring = Math.floor(l / 4)
    const base = arm * (Math.PI / 2) + ring * 0.55
    const radius = (1.2 + k * 0.56 + ring * 0.28) * (1 + 0.05 * Math.sin(l * 3 + k))
    const angle = base + k * 0.32
    targets.galaxy[i] = Math.cos(angle) * radius
    targets.galaxy[i + 1] = Math.sin(k * 0.8 + l) * 0.38 + ring * 0.22
    targets.galaxy[i + 2] = Math.sin(angle) * radius * 0.6
  }

  for (const mode of CONSTELLATION_MODES) {
    deconflictPositions(targets[mode], wordCount)
  }

  const edges = {} as Record<ConstellationMode, Uint32Array>
  let maxEdges = 0
  for (const mode of CONSTELLATION_MODES) {
    edges[mode] = buildEdges(song, targets[mode], EDGE_THRESHOLD[mode])
    maxEdges = Math.max(maxEdges, edges[mode].length / 2)
  }

  return { targets, edges, maxEdges }
}

/** Gently separates nearby stars in 3D space so labels never overlap unreadably. */
function deconflictPositions(positions: Float32Array, count: number) {
  const minSq = MIN_WORD_SEPARATION * MIN_WORD_SEPARATION
  for (let i = 1; i < count; i++) {
    const ix = i * 3
    const windowStart = Math.max(0, i - 28)
    for (let j = windowStart; j < i; j++) {
      const jx = j * 3
      const dx = positions[ix] - positions[jx]
      const dy = positions[ix + 1] - positions[jx + 1]
      const dz = positions[ix + 2] - positions[jx + 2]
      const dSq = dx * dx + dy * dy + dz * dz
      if (dSq < minSq) {
        const d = Math.max(Math.sqrt(dSq), 0.01)
        const push = (MIN_WORD_SEPARATION - d) * 0.55
        positions[ix] += (dx / d) * push
        positions[ix + 1] += (dy / d) * push + 0.14
        positions[ix + 2] += (dz / d) * push
      }
    }
  }
}

function organicAnchors(lineCount: number, rng: () => number) {
  const anchors: { x: number; y: number; z: number }[] = []
  for (let l = 0; l < lineCount; l++) {
    let candidate = { x: 0, y: 0, z: 0 }
    for (let attempt = 0; attempt < 40; attempt++) {
      candidate = {
        x: (rng() * 2 - 1) * 7.8,
        y: (rng() * 2 - 1) * 4.4,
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
