import { activeLineIndexAt, activeWordIndexAt, sectionAtTime } from '@/src/engines/lyrics/LyricTimeline'
import type { Song } from '@/lib/lyricverse/types'

export type CameraTargetMode = 'intro' | 'first-word' | 'active-word' | 'instrumental' | 'full-constellation'

export interface CameraMoment {
  lineIndex: number
  wordIndex: number
  targetMode: CameraTargetMode
  /** Lateral pan impulse when advancing across lyric lines. */
  lateralShift: number
  /** Added to the mode's framing distance: negative pushes in, positive pulls back. */
  distance: number
  /** 1 while the camera drifts on its orbit (instrumental), 0 while it frames lyrics. */
  orbit: number
  followLine: boolean
}

const INTRO_DOLLY = 5.4
const FIRST_WORD_PUSH = 2.6
const FIRST_WORD_WINDOW = 2.8
const CHORUS_PULLBACK = 4.0
const BURST_PUSH = 2.3
const BURST_SECONDS = 2.6
const INSTRUMENTAL_DISTANCE = 1.4
const OUTRO_RETREAT = 7.4
const OUTRO_SECONDS = 8

/** Pure function of song time so seeking lands the camera cleanly in the right shot. */
export function cameraMomentAt(song: Song, time: number): CameraMoment {
  const firstWord = song.words[0]
  const lastLine = song.lines[song.lines.length - 1]
  if (!firstWord || !lastLine) {
    return {
      lineIndex: -1,
      wordIndex: -1,
      targetMode: 'intro',
      lateralShift: 0,
      distance: 0,
      orbit: 1,
      followLine: false,
    }
  }

  // Before first word: slow intro drift waiting for ignition
  if (time < firstWord.start) {
    const progress = easeInOut(clamp01(time / Math.max(firstWord.start, 0.5)))
    return {
      lineIndex: -1,
      wordIndex: -1,
      targetMode: 'intro',
      lateralShift: 0,
      distance: INTRO_DOLLY * (1 - progress),
      orbit: 0.45,
      followLine: false,
    }
  }

  // Song ending: gradual pullback revealing the entire completed constellation
  if (time >= lastLine.end) {
    const progress = easeInOut(clamp01((time - lastLine.end) / OUTRO_SECONDS))
    return {
      lineIndex: -1,
      wordIndex: -1,
      targetMode: 'full-constellation',
      lateralShift: 0,
      distance: OUTRO_RETREAT * progress,
      orbit: 0.35 * progress,
      followLine: false,
    }
  }

  const lineIndex = activeLineIndexAt(song, time)
  const wordIndex = activeWordIndexAt(song, time)
  const chorusPull = sectionAtTime(song, time)?.kind === 'chorus' ? CHORUS_PULLBACK : 0
  const firstWordAge = time - firstWord.start
  const inFirstWordWindow = firstWordAge >= 0 && firstWordAge < FIRST_WORD_WINDOW
  const firstWordPush = inFirstWordWindow
    ? -FIRST_WORD_PUSH * Math.sin((firstWordAge / FIRST_WORD_WINDOW) * Math.PI)
    : 0

  // Instrumental break: slow orbit across the cosmic sky
  if (lineIndex < 0) {
    return {
      lineIndex,
      wordIndex,
      targetMode: 'instrumental',
      lateralShift: 0,
      distance: INSTRUMENTAL_DISTANCE + chorusPull,
      orbit: 1,
      followLine: false,
    }
  }

  const line = song.lines[lineIndex]
  const burstPush = line.burst ? -BURST_PUSH * (1 - clamp01((time - line.start) / BURST_SECONDS)) : 0
  const lateralShift = Math.sin(lineIndex * 1.15) * 0.9

  return {
    lineIndex,
    wordIndex,
    targetMode: inFirstWordWindow || wordIndex === 0 ? 'first-word' : 'active-word',
    lateralShift,
    distance: chorusPull + burstPush + firstWordPush,
    orbit: chorusPull > 0 ? 0.28 : 0.08,
    followLine: true,
  }
}

function clamp01(value: number) {
  return Math.min(Math.max(value, 0), 1)
}

function easeInOut(t: number) {
  return t * t * (3 - 2 * t)
}
