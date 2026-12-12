import type { WordRecord } from './types'

export interface SequentialConnection {
  index: number
  fromWordIndex: number
  toWordIndex: number
  startTime: number
  revealDuration: number
  progress: number
  completed: boolean
  visible: boolean
}

export interface ConnectionEvaluation {
  visibleConnections: SequentialConnection[]
  completedConnectionCount: number
  activeConnectionCount: number
}

const LEAD_IN_SECONDS = 0.22
const BEAM_DURATION_SECONDS = 0.20

/**
 * ConstellationConnectionEngine manages strictly chronological word-to-word
 * connections (`word[0]->word[1]->word[2]->...`). Never creates random edges
 * or shortcuts between non-adjacent words.
 */
export class ConstellationConnectionEngine {
  private pairs: Uint32Array = new Uint32Array(0)
  private words: readonly WordRecord[] = []

  setData(words: readonly WordRecord[], pairs: Uint32Array) {
    this.words = words
    this.pairs = pairs
  }

  getPairs(): Uint32Array {
    return this.pairs
  }

  evaluateAt(
    time: number,
    minVisibleIndex = 0,
    maxVisibleIndex = Number.POSITIVE_INFINITY,
  ): ConnectionEvaluation {
    const total = this.pairs.length / 2
    const visibleConnections: SequentialConnection[] = []
    let completedConnectionCount = 0
    let activeConnectionCount = 0

    for (let e = 0; e < total; e++) {
      const a = this.pairs[e * 2]
      const b = this.pairs[e * 2 + 1]
      const fromWordIndex = Math.min(a, b)
      const toWordIndex = Math.max(a, b)
      if (fromWordIndex < minVisibleIndex || toWordIndex > maxVisibleIndex) continue
      const targetWord = this.words[toWordIndex]
      if (!targetWord) continue

      const beamStart = Math.max(0, targetWord.start - LEAD_IN_SECONDS)
      if (time < beamStart) continue

      const age = time - beamStart
      const progress = Math.min(1, Math.max(0, age / BEAM_DURATION_SECONDS))
      const completed = progress >= 1
      if (completed) completedConnectionCount++
      else activeConnectionCount++

      visibleConnections.push({
        index: e,
        fromWordIndex,
        toWordIndex,
        startTime: targetWord.start,
        revealDuration: BEAM_DURATION_SECONDS,
        progress,
        completed,
        visible: true,
      })
    }

    return {
      visibleConnections,
      completedConnectionCount,
      activeConnectionCount,
    }
  }
}

export const constellationConnectionEngine = new ConstellationConnectionEngine()
