import type { Song } from '../types'

export type CosmicEvent =
  | { kind: 'word-start'; index: number; lineIndex: number }
  | { kind: 'line-start'; lineIndex: number }
  | { kind: 'supernova'; reason: 'chorus' | 'burst'; lineIndex: number }

/** A jump larger than this (seek, tab wake-up) is treated as a reset, not a backlog of events. */
const MAX_STEP_SECONDS = 1.5

/**
 * Turns the lyric timeline into discrete cosmic events by watching which
 * timestamps the playback clock crossed since the previous poll.
 */
export class CosmicEventTracker {
  private previous: number | null = null
  private readonly pending: CosmicEvent[] = []

  constructor(private readonly song: Song) {}

  poll(time: number): CosmicEvent[] {
    const previous = this.previous
    this.previous = time
    this.pending.length = 0

    if (previous === null || time < previous || time - previous > MAX_STEP_SECONDS) {
      return this.pending
    }

    for (const word of this.song.words) {
      if (crossed(word.start, previous, time)) {
        this.pending.push({ kind: 'word-start', index: word.index, lineIndex: word.lineIndex })
      }
    }

    this.song.lines.forEach((line, lineIndex) => {
      if (!crossed(line.start, previous, time)) return
      this.pending.push({ kind: 'line-start', lineIndex })
      if (line.burst) this.pending.push({ kind: 'supernova', reason: 'burst', lineIndex })
    })

    for (const section of this.song.sections ?? []) {
      if (section.kind !== 'chorus' || !crossed(section.start, previous, time)) continue
      const lineIndex = this.song.lines.findIndex((line) => line.start >= section.start)
      this.pending.push({ kind: 'supernova', reason: 'chorus', lineIndex })
    }

    return this.pending
  }

  reset() {
    this.previous = null
  }
}

function crossed(point: number, previous: number, time: number) {
  return point > previous && point <= time
}
