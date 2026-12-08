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
    this.pending.length = 0
    const previous = this.previous

    // First poll: if playback starts near 0s, catch words scheduled at t=0.00 cleanly
    if (previous === null) {
      this.previous = time
      if (time >= 0 && time <= 0.35) {
        return this.collectRange(-0.001, time)
      }
      return this.pending
    }

    // Ignore micro backward jitter (< 0.25s) while holding high-water mark so events are neither duplicated nor skipped
    if (time < previous && previous - time < 0.25) {
      return this.pending
    }

    this.previous = time

    // True backward seek or large forward jump resets without firing stale backlog
    if (time < previous || time - previous > MAX_STEP_SECONDS) {
      return this.pending
    }

    return this.collectRange(previous, time)
  }

  private collectRange(previous: number, time: number): CosmicEvent[] {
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
