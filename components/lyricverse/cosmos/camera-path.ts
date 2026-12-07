import { sectionAtTime } from '@/src/engines/lyrics/LyricTimeline'
import { activeLineIndex } from '@/lib/lyricverse/timeline'
import type { Song } from '@/lib/lyricverse/types'

export interface CameraMoment {
  lineIndex: number
  /** Added to the mode's framing distance: negative pushes in, positive pulls back. */
  distance: number
  /** 1 while the camera drifts on its orbit (instrumental), 0 while it frames lyrics. */
  orbit: number
  followLine: boolean
}

const INTRO_DOLLY = 5.4
const FIRST_WORD_PUSH = 1.4
const FIRST_WORD_WINDOW = 2.4
const CHORUS_PULLBACK = 3.6
const BURST_PUSH = 2.0
const BURST_SECONDS = 2.6
const INSTRUMENTAL_DISTANCE = 0.8
const OUTRO_RETREAT = 6.8
const OUTRO_SECONDS = 8

/** Pure function of song time so seeking lands the camera cleanly in the right shot. */
export function cameraMomentAt(song: Song, time: number): CameraMoment {
  const firstWord = song.words[0]
  const lastLine = song.lines[song.lines.length - 1]
  if (!firstWord || !lastLine) {
    return { lineIndex: -1, distance: 0, orbit: 1, followLine: false }
  }

  if (time < firstWord.start) {
    const progress = easeInOut(clamp01(time / Math.max(firstWord.start, 0.5)))
    return { lineIndex: -1, distance: INTRO_DOLLY * (1 - progress), orbit: 0.45, followLine: false }
  }

  if (time >= lastLine.end) {
    const progress = easeInOut(clamp01((time - lastLine.end) / OUTRO_SECONDS))
    return { lineIndex: -1, distance: OUTRO_RETREAT * progress, orbit: 0.25 * progress, followLine: false }
  }

  const lineIndex = activeLineIndex(song, time)
  const chorusPull = sectionAtTime(song, time)?.kind === 'chorus' ? CHORUS_PULLBACK : 0
  const firstWordAge = time - firstWord.start
  const firstWordPush =
    firstWordAge >= 0 && firstWordAge < FIRST_WORD_WINDOW
      ? -FIRST_WORD_PUSH * Math.sin((firstWordAge / FIRST_WORD_WINDOW) * Math.PI)
      : 0

  if (lineIndex < 0) {
    return { lineIndex, distance: INSTRUMENTAL_DISTANCE + chorusPull, orbit: 1, followLine: false }
  }

  const line = song.lines[lineIndex]
  const burstPush = line.burst ? -BURST_PUSH * (1 - clamp01((time - line.start) / BURST_SECONDS)) : 0
  return {
    lineIndex,
    distance: chorusPull + burstPush + firstWordPush,
    orbit: 0,
    followLine: true,
  }
}

function clamp01(value: number) {
  return Math.min(Math.max(value, 0), 1)
}

function easeInOut(t: number) {
  return t * t * (3 - 2 * t)
}
