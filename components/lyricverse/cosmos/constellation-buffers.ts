import * as THREE from 'three'
import { buildWordAtlas, type WordAtlas } from '@/lib/lyricverse/constellation/atlas'
import { CosmicEventTracker } from '@/lib/lyricverse/constellation/events'
import { computeLayout, MODES, type ConstellationLayout } from '@/lib/lyricverse/constellation/layout'
import { RippleField } from '@/lib/lyricverse/constellation/ripples'
import { WORD_STATE_STRIDE } from '@/lib/lyricverse/constellation/word-state'
import { sectionAt } from '@/lib/lyricverse/song'
import type { ConstellationMode, Song } from '@/lib/lyricverse/types'

export const LABEL_FONT_FAMILY = '"Manrope", sans-serif'
const LABEL_HEIGHT = 0.58
const RIPPLE_CAPACITY = 14

export interface EdgeBuffers {
  geometry: THREE.BufferGeometry
  /** Two vertices per edge, rewritten from the displaced star positions every frame. */
  positions: Float32Array
  /** Word index pairs, lower index first. */
  pairs: Uint32Array
  count: number
}

export interface WordRange {
  from: number
  to: number
}

export interface ConstellationModel {
  wordCount: number
  layout: ConstellationLayout
  atlas: WordAtlas
  /** Stars glide from their current place toward the active mode's targets. */
  positions: Float32Array
  /** Positions after gravitational ripples, which is what gets drawn. */
  displaced: Float32Array
  /** Per-word light state, WORD_STATE_STRIDE floats each. */
  states: Float32Array
  /** Per-word RGB, recomputed from the halo state each frame. */
  colors: Float32Array
  inChorus: Uint8Array
  labelCells: Float32Array
  labelSizes: Float32Array
  lineRanges: WordRange[]
  ripples: RippleField
  tracker: CosmicEventTracker
  edges: Record<ConstellationMode, EdgeBuffers>
}

export function createConstellationModel(song: Song): ConstellationModel {
  const wordCount = song.words.length
  const layout = computeLayout(song)
  const atlas = buildWordAtlas(
    song.words.map((word) => word.text),
    LABEL_FONT_FAMILY,
  )

  const labelCells = new Float32Array(wordCount * 4)
  const labelSizes = new Float32Array(wordCount * 2)
  const inChorus = new Uint8Array(wordCount)
  const lineRanges: WordRange[] = song.lines.map(() => ({ from: Number.POSITIVE_INFINITY, to: -1 }))

  for (const word of song.words) {
    const i = word.index
    const cell = atlas.cells.get(word.text)
    labelCells.set([cell?.u0 ?? 0, cell?.v0 ?? 0, cell?.u1 ?? 0, cell?.v1 ?? 0], i * 4)
    labelSizes[i * 2] = (cell?.aspect ?? 1) * LABEL_HEIGHT
    labelSizes[i * 2 + 1] = LABEL_HEIGHT
    inChorus[i] = sectionAt(song, word.start)?.kind === 'chorus' ? 1 : 0

    const range = lineRanges[word.lineIndex]
    if (range) {
      range.from = Math.min(range.from, i)
      range.to = Math.max(range.to, i)
    }
  }

  const edges = {} as Record<ConstellationMode, EdgeBuffers>
  for (const mode of MODES) {
    edges[mode] = createEdgeBuffers(song, layout.edges[mode])
  }

  return {
    wordCount,
    layout,
    atlas,
    positions: layout.targets.organic.slice(),
    displaced: new Float32Array(wordCount * 3),
    states: new Float32Array(wordCount * WORD_STATE_STRIDE),
    colors: new Float32Array(wordCount * 3),
    inChorus,
    labelCells,
    labelSizes,
    lineRanges,
    ripples: new RippleField(RIPPLE_CAPACITY),
    tracker: new CosmicEventTracker(song),
    edges,
  }
}

export function disposeConstellationModel(model: ConstellationModel) {
  for (const mode of MODES) {
    model.edges[mode].geometry.dispose()
  }
}

function createEdgeBuffers(song: Song, rawPairs: Uint32Array): EdgeBuffers {
  const count = rawPairs.length / 2
  const pairs = new Uint32Array(rawPairs.length)
  const positions = new Float32Array(count * 6)
  const starts = new Float32Array(count * 2)
  const along = new Float32Array(count * 2)
  const fromIndices = new Float32Array(count * 2)

  for (let e = 0; e < count; e++) {
    const a = rawPairs[e * 2]
    const b = rawPairs[e * 2 + 1]
    const lower = Math.min(a, b)
    const higher = Math.max(a, b)
    pairs[e * 2] = lower
    pairs[e * 2 + 1] = higher
    starts[e * 2] = starts[e * 2 + 1] = song.words[higher]?.start ?? 0
    fromIndices[e * 2] = fromIndices[e * 2 + 1] = lower
    along[e * 2] = 0
    along[e * 2 + 1] = 1
  }

  const geometry = new THREE.BufferGeometry()
  const positionAttribute = new THREE.BufferAttribute(positions, 3)
  positionAttribute.setUsage(THREE.DynamicDrawUsage)
  geometry.setAttribute('position', positionAttribute)
  geometry.setAttribute('aStart', new THREE.BufferAttribute(starts, 1))
  geometry.setAttribute('aAlong', new THREE.BufferAttribute(along, 1))
  geometry.setAttribute('aFromIndex', new THREE.BufferAttribute(fromIndices, 1))

  return { geometry, positions, pairs, count }
}
