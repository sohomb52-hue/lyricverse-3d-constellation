import { createSongFromLines } from '@/src/engines/lyrics/LyricParser'
import type { LyricLine, SectionKind, Song, SongSection } from './types'

const GAP = 0.8

interface Stanza {
  section: SectionKind
  lineSeconds: number
  lines: { text: string; burst?: boolean }[]
}

const TRACK_1_STANZAS: Stanza[] = [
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

const TRACK_2_STANZAS: Stanza[] = [
  {
    section: 'verse',
    lineSeconds: 3.8,
    lines: [
      { text: 'Drifting through the quiet blue' },
      { text: 'lanterns wake along the rim' },
      { text: 'silver echoes follow through' },
      { text: 'where the distant rivers swim' },
    ],
  },
  {
    section: 'chorus',
    lineSeconds: 3.6,
    lines: [
      { text: 'Rise like aurora over frozen seas' },
      { text: 'draw every memory in glowing lines' },
      { text: 'carry the silence into harmony' },
      { text: 'until the whole horizon shines', burst: true },
    ],
  },
  {
    section: 'bridge',
    lineSeconds: 4.2,
    lines: [
      { text: 'Between the beats a comet falls' },
      { text: 'and gravity remembers all' },
    ],
  },
  {
    section: 'chorus',
    lineSeconds: 3.6,
    lines: [
      { text: 'Rise like aurora over frozen seas' },
      { text: 'draw every memory in glowing lines' },
      { text: 'carry the silence into harmony' },
      { text: 'every pulse a star, every voice a sky', burst: true },
    ],
  },
  {
    section: 'outro',
    lineSeconds: 4.5,
    lines: [{ text: 'Stillness remains where the constellations shine' }],
  },
]

function buildTimeline(stanzas: Stanza[], introSeconds: number, durationSec: number) {
  const lines: LyricLine[] = []
  const sections: SongSection[] = [{ kind: 'intro', start: 0, end: introSeconds }]
  let cursor = introSeconds

  for (const stanza of stanzas) {
    const sectionStart = cursor
    for (const line of stanza.lines) {
      lines.push({
        text: line.text,
        start: Math.round(cursor * 100) / 100,
        end: Math.round((cursor + stanza.lineSeconds) * 100) / 100,
        burst: line.burst,
      })
      cursor += stanza.lineSeconds
    }
    const sectionEnd = cursor
    sections.push({ kind: stanza.section, start: sectionStart, end: sectionEnd })
    cursor += GAP
  }

  sections.push({ kind: 'outro', start: Math.max(introSeconds, cursor - GAP), end: durationSec })
  return { lines, sections }
}

const track1Timeline = buildTimeline(TRACK_1_STANZAS, 4.2, 98)
const track2Timeline = buildTimeline(TRACK_2_STANZAS, 3.6, 76)

export const DEMO_SONG: Song = createSongFromLines({
  id: 'demo-orbit-of-small-lights',
  title: 'Orbit of Small Lights',
  artist: 'LYRICVERSE Demo I',
  origin: 'demo',
  timing: 'authored',
  durationSec: 98,
  lines: track1Timeline.lines,
  sections: track1Timeline.sections,
})

export const DEMO_SONG_TWO: Song = createSongFromLines({
  id: 'demo-aether-drift',
  title: 'Aether Drift',
  artist: 'LYRICVERSE Demo II',
  origin: 'demo',
  timing: 'authored',
  durationSec: 76,
  lines: track2Timeline.lines,
  sections: track2Timeline.sections,
})

export const DEMO_SONGS: Song[] = [DEMO_SONG, DEMO_SONG_TWO]
export const DEMO_DURATION = 98
