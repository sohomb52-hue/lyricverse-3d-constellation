import { createSong } from './song'
import type { LyricLine, SectionKind, Song, SongSection } from './types'

/**
 * Original sample lyrics and timing written for LYRICVERSE's built-in demo.
 * The matching audio track is synthesised in demo-track.ts, so the demo runs
 * without any external media, lyric licence, or API credentials.
 */

const GAP = 0.8

interface Stanza {
  section: SectionKind
  lineSeconds: number
  lines: { text: string; burst?: boolean }[]
}

const STANZAS: Stanza[] = [
  {
    section: 'verse',
    lineSeconds: 3.6,
    lines: [
      { text: 'Somewhere past the silver tide' },
      { text: 'a single ember learns to breathe' },
      { text: 'it wakes the dark and asks it why' },
      { text: 'and every answer turns to light' },
    ],
  },
  {
    section: 'chorus',
    lineSeconds: 3.6,
    lines: [
      { text: 'Burn bright, you little wandering suns' },
      { text: 'we are the words that made the sky' },
      { text: 'sing us across the endless night' },
      { text: 'scatter gold across the dark', burst: true },
    ],
  },
  {
    section: 'verse',
    lineSeconds: 3.6,
    lines: [
      { text: 'Lift every name the sky forgot' },
      { text: 'a hundred voices, one slow tide' },
      { text: 'each line a path, each pause a door' },
      { text: 'and every door opens onto more' },
    ],
  },
  {
    section: 'chorus',
    lineSeconds: 3.6,
    lines: [
      { text: 'Burn bright, you little wandering suns' },
      { text: 'we are the words that made the sky' },
      { text: 'sing us across the endless night' },
      { text: 'scatter gold across the dark', burst: true },
    ],
  },
  {
    section: 'bridge',
    lineSeconds: 4,
    lines: [
      { text: 'Hold still, the orbit is listening' },
      { text: 'hush now, the constellations hum' },
    ],
  },
  {
    section: 'chorus',
    lineSeconds: 3.6,
    lines: [
      { text: 'Burn bright, you little wandering suns' },
      { text: 'we are the words that made the sky' },
      { text: 'sing us across the endless night' },
      { text: 'and the universe is made of this', burst: true },
    ],
  },
  {
    section: 'outro',
    lineSeconds: 4.5,
    lines: [{ text: 'Every word a star, every star a song' }],
  },
]

const INTRO_SECONDS = 6
const SONG_DURATION = 100

function buildTimeline() {
  const lines: LyricLine[] = []
  const sections: SongSection[] = [{ kind: 'intro', start: 0, end: INTRO_SECONDS }]
  let cursor = INTRO_SECONDS

  for (const stanza of STANZAS) {
    const sectionStart = cursor
    for (const line of stanza.lines) {
      lines.push({
        text: line.text,
        start: cursor,
        end: cursor + stanza.lineSeconds,
        burst: line.burst,
      })
      cursor += stanza.lineSeconds
    }
    const sectionEnd = cursor
    sections.push({ kind: stanza.section, start: sectionStart, end: sectionEnd })
    cursor += GAP
  }

  sections.push({ kind: 'outro', start: cursor - GAP, end: SONG_DURATION })
  return { lines, sections }
}

const timeline = buildTimeline()

export const DEMO_SONG: Song = createSong({
  id: 'demo-orbit-of-small-lights',
  title: 'Orbit of Small Lights',
  artist: 'LYRICVERSE demo',
  origin: 'demo',
  timing: 'authored',
  durationSec: SONG_DURATION,
  lines: timeline.lines,
  sections: timeline.sections,
})

export const DEMO_DURATION = SONG_DURATION
