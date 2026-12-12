import { createRng, hashString } from '@/lib/lyricverse/rng'
import { computeStanzas, type StanzaWindow } from './WordStarEngine'
import type { ConstellationMode, LyricWord, Song } from './types'

export const CONSTELLATION_MODES: ConstellationMode[] = ['organic', 'galaxy', 'wave', 'sequential']

const MIN_NORM_SEPARATION = 0.24
const LABEL_CLEAR_NORM_X = 0.26
const LABEL_CLEAR_NORM_Y = 0.19
const MAX_NORM_X = 0.84
const MAX_NORM_Y = 0.68

export interface ConstellationLayout {
  targets: Record<ConstellationMode, Float32Array>
  edges: Record<ConstellationMode, Uint32Array>
  stanzas: StanzaWindow[]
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
      particleSize: 0.085,
    }
  })
}

/**
 * ConstellationLayoutEngine computes bounded single-page 2D star-chart coordinates
 * (`x in [-0.84, 0.84]`, `y in [-0.68, 0.68]`, `z = 0`) independently per active stanza.
 * Completed stanzas vanish rather than scrolling or drifting off-screen, so every active
 * constellation stays cleanly framed inside one viewport across desktop and mobile.
 */
export class ConstellationLayoutEngine {
  compute(song: Song): ConstellationLayout {
    const wordCount = song.words.length
    const rng = createRng(hashString(song.id))
    const stanzas = computeStanzas(song)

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
        stanzas: [],
        maxEdges: 0,
      }
    }

    for (const stanza of stanzas) {
      const start = stanza.wordStart
      const end = stanza.wordEnd
      const count = end - start + 1
      const hasTwoLines = stanza.lineEnd > stanza.lineStart

      // Split words per line within stanza
      const linesInStanza: number[][] = []
      let currentLineId = -1
      for (let i = start; i <= end; i++) {
        const lineId = song.words[i].lineIndex
        if (lineId !== currentLineId) {
          linesInStanza.push([i])
          currentLineId = lineId
        } else {
          linesInStanza[linesInStanza.length - 1].push(i)
        }
      }

      // 1. ORGANIC STAR-CHART (2D normalized): gentle flowing star trail
      const verticalSpread = hasTwoLines ? 0.56 : 0.24
      for (let row = 0; row < linesInStanza.length; row++) {
        const rowWords = linesInStanza[row]
        const rowCenterY =
          linesInStanza.length === 1 ? 0 : (row / (linesInStanza.length - 1) - 0.5) * verticalSpread
        const direction = row % 2 === 0 ? 1 : -1
        for (let k = 0; k < rowWords.length; k++) {
          const idx = rowWords[k]
          const o = idx * 3
          const t = rowWords.length === 1 ? 0.5 : k / (rowWords.length - 1)
          const rawX = direction * ((t - 0.5) * 1.48) + (rng() - 0.5) * 0.08
          const arcY = Math.sin(t * Math.PI) * (row % 2 === 0 ? -0.14 : 0.14)
          const jitterY = (rng() - 0.5) * 0.16
          targets.organic[o] = rawX
          targets.organic[o + 1] = rowCenterY + arcY + jitterY
          targets.organic[o + 2] = 0
        }
      }

      // 2. SPIRAL STAR-CHART (2D normalized): open clockwise single-turn spiral
      for (let local = 0; local < count; local++) {
        const idx = start + local
        const o = idx * 3
        const frac = count === 1 ? 0 : local / (count - 1)
        const angle = -Math.PI * 0.8 + frac * Math.PI * 1.95
        const radius = count === 1 ? 0 : 0.18 + frac * 0.58
        targets.galaxy[o] = Math.cos(angle) * radius * 1.12
        targets.galaxy[o + 1] = Math.sin(angle) * radius * 0.84
        targets.galaxy[o + 2] = 0
      }

      // 3. WAVE STAR-CHART (2D normalized): crisp serpentine celestial wave
      for (let row = 0; row < linesInStanza.length; row++) {
        const rowWords = linesInStanza[row]
        const baseY = linesInStanza.length === 1 ? 0 : row === 0 ? -0.24 : 0.24
        for (let k = 0; k < rowWords.length; k++) {
          const idx = rowWords[k]
          const o = idx * 3
          const t = rowWords.length === 1 ? 0.5 : k / (rowWords.length - 1)
          const dir = row % 2 === 0 ? 1 : -1
          targets.wave[o] = dir * ((t - 0.5) * 1.52)
          targets.wave[o + 1] = baseY + Math.sin(t * Math.PI * 2 + row * 1.1) * 0.18
          targets.wave[o + 2] = 0
        }
      }

      // 4. RADIAL / CLUSTER STAR-CHART (sequential, 2D normalized): golden-angle ephemeris
      for (let local = 0; local < count; local++) {
        const idx = start + local
        const o = idx * 3
        if (count === 1) {
          targets.sequential[o] = 0
          targets.sequential[o + 1] = 0
          targets.sequential[o + 2] = 0
        } else {
          const frac = (local + 0.5) / count
          const radius = 0.16 + Math.sqrt(frac) * 0.6
          const angle = local * 2.399963229728653 - Math.PI * 0.35
          targets.sequential[o] = Math.cos(angle) * radius * 1.1
          targets.sequential[o + 1] = Math.sin(angle) * radius * 0.86
          targets.sequential[o + 2] = 0
        }
      }

      // Deconflict + clamp strictly within [-0.84, 0.84] x [-0.68, 0.68] per stanza
      for (const mode of CONSTELLATION_MODES) {
        normalizeAndDeconflictStanza2D(targets[mode], start, end)
      }
    }

    const edgesPerStanza = buildStanzaChronologicalEdges(stanzas)
    const edges = {
      organic: edgesPerStanza,
      galaxy: edgesPerStanza,
      wave: edgesPerStanza,
      sequential: edgesPerStanza,
    } satisfies Record<ConstellationMode, Uint32Array>

    return {
      targets,
      edges,
      stanzas,
      maxEdges: edgesPerStanza.length / 2,
    }
  }
}

export const constellationLayoutEngine = new ConstellationLayoutEngine()

export function computeConstellationLayout(song: Song): ConstellationLayout {
  return constellationLayoutEngine.compute(song)
}

function normalizeAndDeconflictStanza2D(positions: Float32Array, start: number, end: number) {
  const count = end - start + 1
  if (count <= 0) return

  if (count === 1) {
    const o = start * 3
    positions[o] = 0
    positions[o + 1] = 0
    positions[o + 2] = 0
    return
  }

  const dispX = new Float32Array(count)
  const dispY = new Float32Array(count)
  const minSq = MIN_NORM_SEPARATION * MIN_NORM_SEPARATION

  for (let pass = 0; pass < 26; pass++) {
    dispX.fill(0)
    dispY.fill(0)
    let anyOverlap = false

    for (let li = 0; li < count; li++) {
      const ix = (start + li) * 3
      for (let lj = li + 1; lj < count; lj++) {
        const jx = (start + lj) * 3
        let dx = positions[jx] - positions[ix]
        let dy = positions[jx + 1] - positions[ix + 1]
        let dSq = dx * dx + dy * dy

        const overlapsBox = Math.abs(dx) < LABEL_CLEAR_NORM_X && Math.abs(dy) < LABEL_CLEAR_NORM_Y
        if (dSq < minSq || overlapsBox) {
          anyOverlap = true
          if (dSq < 0.0001) {
            dx = (li + lj) % 2 === 0 ? 0.14 : -0.14
            dy = 0.12
            dSq = dx * dx + dy * dy
          }
          const dist = Math.sqrt(dSq)
          const radialDeficit = Math.max(0, MIN_NORM_SEPARATION - dist)
          const boxDeficit = overlapsBox
            ? Math.min(LABEL_CLEAR_NORM_X - Math.abs(dx), LABEL_CLEAR_NORM_Y - Math.abs(dy))
            : 0
          const push = Math.max(radialDeficit, boxDeficit) * 0.45
          const nx = dx / dist
          const ny = dy / dist
          dispX[li] -= nx * push
          dispY[li] -= ny * push
          dispX[lj] += nx * push
          dispY[lj] += ny * push
        }
      }
    }

    if (!anyOverlap) break
    for (let l = 0; l < count; l++) {
      const o = (start + l) * 3
      positions[o] = clamp(positions[o] + dispX[l], -MAX_NORM_X, MAX_NORM_X)
      positions[o + 1] = clamp(positions[o + 1] + dispY[l], -MAX_NORM_Y, MAX_NORM_Y)
      positions[o + 2] = 0
    }
  }

  // Center bounding box cleanly around (0, 0) within single-page normalized bounds
  let minX = Number.POSITIVE_INFINITY
  let maxX = Number.NEGATIVE_INFINITY
  let minY = Number.POSITIVE_INFINITY
  let maxY = Number.NEGATIVE_INFINITY
  for (let i = start; i <= end; i++) {
    const o = i * 3
    if (positions[o] < minX) minX = positions[o]
    if (positions[o] > maxX) maxX = positions[o]
    if (positions[o + 1] < minY) minY = positions[o + 1]
    if (positions[o + 1] > maxY) maxY = positions[o + 1]
  }

  const cx = (minX + maxX) * 0.5
  const cy = (minY + maxY) * 0.5
  const halfSpanX = Math.max(0.01, (maxX - minX) * 0.5)
  const halfSpanY = Math.max(0.01, (maxY - minY) * 0.5)
  const scaleX = halfSpanX > MAX_NORM_X ? MAX_NORM_X / halfSpanX : 1
  const scaleY = halfSpanY > MAX_NORM_Y ? MAX_NORM_Y / halfSpanY : 1

  for (let i = start; i <= end; i++) {
    const o = i * 3
    positions[o] = clamp((positions[o] - cx) * scaleX, -MAX_NORM_X, MAX_NORM_X)
    positions[o + 1] = clamp((positions[o + 1] - cy) * scaleY, -MAX_NORM_Y, MAX_NORM_Y)
    positions[o + 2] = 0
  }
}

function clamp(v: number, min: number, max: number) {
  return Math.min(Math.max(v, min), max)
}

/**
 * Connects consecutive words strictly within each stanza (`word[start]->...->word[end]`).
 * Stanza boundaries never draw stray cross-screen edges to cleared previous stanzas.
 */
export function buildStanzaChronologicalEdges(stanzas: readonly StanzaWindow[]): Uint32Array {
  let edgeCount = 0
  for (const s of stanzas) {
    if (s.wordEnd > s.wordStart) edgeCount += s.wordEnd - s.wordStart
  }
  if (edgeCount === 0) return new Uint32Array(0)
  const pairs = new Uint32Array(edgeCount * 2)
  let ptr = 0
  for (const s of stanzas) {
    for (let i = s.wordStart + 1; i <= s.wordEnd; i++) {
      pairs[ptr++] = i - 1
      pairs[ptr++] = i
    }
  }
  return pairs
}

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
