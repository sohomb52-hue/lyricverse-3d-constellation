import type { LyricLine, SectionKind, Song, SongSection, WordRecord } from './types'

interface DemoLineSpec {
  text: string
  /** Optional custom beat offsets [beatOffsetFromBarStart, durationBeats] per word; otherwise syllable-weighted across 3.4 beats. */
  burst?: boolean
}

interface Stanza {
  section: SectionKind
  bars: number
  lines: DemoLineSpec[]
}

const TRACK_1_BAR_SECONDS = 3.0 // 80 BPM (0.75s per beat, 4 beats per bar)
const TRACK_2_BAR_SECONDS = 3.2 // 75 BPM (0.80s per beat, 4 beats per bar)

const TRACK_1_STANZAS: Stanza[] = [
  {
    section: 'verse',
    bars: 4,
    lines: [
      { text: 'Somewhere past the silver tide' },
      { text: 'a single ember learns to breathe' },
      { text: 'it wakes the dark and asks it why' },
      { text: 'and every answer turns to light' },
    ],
  },
  {
    section: 'chorus',
    bars: 4,
    lines: [
      { text: 'Burn bright, you little wandering suns' },
      { text: 'we are the words that made the sky' },
      { text: 'sing us across the endless night' },
      { text: 'scatter gold across the dark', burst: true },
    ],
  },
  {
    section: 'intro',
    bars: 1,
    lines: [],
  },
  {
    section: 'verse',
    bars: 4,
    lines: [
      { text: 'Lift every name the sky forgot' },
      { text: 'a hundred voices, one slow tide' },
      { text: 'each line a path, each pause a door' },
      { text: 'and every door opens onto more' },
    ],
  },
  {
    section: 'chorus',
    bars: 4,
    lines: [
      { text: 'Burn bright, you little wandering suns' },
      { text: 'we are the words that made the sky' },
      { text: 'sing us across the endless night' },
      { text: 'scatter gold across the dark', burst: true },
    ],
  },
  {
    section: 'bridge',
    bars: 2,
    lines: [
      { text: 'Hold still, the orbit is listening' },
      { text: 'hush now, the constellations hum' },
    ],
  },
  {
    section: 'chorus',
    bars: 4,
    lines: [
      { text: 'Burn bright, you little wandering suns' },
      { text: 'we are the words that made the sky' },
      { text: 'sing us across the endless night' },
      { text: 'and the universe is made of this', burst: true },
    ],
  },
  {
    section: 'outro',
    bars: 2,
    lines: [{ text: 'Every word a star, every star a song' }],
  },
]

const TRACK_2_STANZAS: Stanza[] = [
  {
    section: 'verse',
    bars: 4,
    lines: [
      { text: 'Drifting through the quiet blue' },
      { text: 'lanterns wake along the rim' },
      { text: 'silver echoes follow through' },
      { text: 'where the distant rivers swim' },
    ],
  },
  {
    section: 'chorus',
    bars: 4,
    lines: [
      { text: 'Rise like aurora over frozen seas' },
      { text: 'draw every memory in glowing lines' },
      { text: 'carry the silence into harmony' },
      { text: 'until the whole horizon shines', burst: true },
    ],
  },
  {
    section: 'bridge',
    bars: 2,
    lines: [
      { text: 'Between the beats a comet falls' },
      { text: 'and gravity remembers all' },
    ],
  },
  {
    section: 'chorus',
    bars: 4,
    lines: [
      { text: 'Rise like aurora over frozen seas' },
      { text: 'draw every memory in glowing lines' },
      { text: 'carry the silence into harmony' },
      { text: 'every pulse a star, every voice a sky', burst: true },
    ],
  },
  {
    section: 'outro',
    bars: 2,
    lines: [{ text: 'Stillness remains where the constellations shine' }],
  },
]

function estimateSyllables(token: string): number {
  const clean = token.toLowerCase().replace(/[^a-z]/g, '')
  if (!clean) return 1
  const groups = clean.match(/[aeiouy]+/g)
  return Math.max(1, groups ? groups.length : 1)
}

function buildBeatLockedTimeline(stanzas: Stanza[], introBars: number, barSeconds: number) {
  const lines: LyricLine[] = []
  const words: WordRecord[] = []
  const introDuration = Math.round(introBars * barSeconds * 1000) / 1000
  const sections: SongSection[] = [{ kind: 'intro', start: 0, end: introDuration }]

  let cursor = introDuration

  for (const stanza of stanzas) {
    const sectionStart = cursor
    const sectionLength = stanza.bars * barSeconds

    if (stanza.lines.length > 0) {
      const barsPerLine = stanza.bars / stanza.lines.length
      const lineWindow = barsPerLine * barSeconds

      for (const spec of stanza.lines) {
        const lineStart = Math.round(cursor * 1000) / 1000
        const breathGap = Math.min(0.45, lineWindow * 0.14)
        const vocalEnd = Math.round((cursor + lineWindow - breathGap) * 1000) / 1000
        const lineIndex = lines.length

        lines.push({
          text: spec.text,
          start: lineStart,
          end: Math.round((cursor + lineWindow) * 1000) / 1000,
          burst: spec.burst,
        })

        const tokens = spec.text.split(/\s+/).filter(Boolean)
        const weights = tokens.map((token) => estimateSyllables(token) + (/[,.!?]$/.test(token) ? 0.65 : 0))
        const totalWeight = weights.reduce((acc, w) => acc + w, 0) || 1
        const activeSpan = Math.max(vocalEnd - lineStart, 0.4)

        let wordCursor = lineStart
        for (let k = 0; k < tokens.length; k++) {
          const share = (activeSpan * weights[k]) / totalWeight
          const start = Math.round(wordCursor * 1000) / 1000
          wordCursor += share
          const end = Math.round(Math.max(start + 0.14, wordCursor - 0.03) * 1000) / 1000
          words.push({
            index: words.length,
            lineIndex,
            text: tokens[k],
            start,
            end,
            confidence: 1,
          })
        }

        cursor += lineWindow
      }
    } else {
      cursor += sectionLength
    }

    sections.push({
      kind: stanza.section,
      start: Math.round(sectionStart * 1000) / 1000,
      end: Math.round(cursor * 1000) / 1000,
    })
  }

  const totalDuration = Math.round(cursor * 1000) / 1000
  return { lines, words, sections, totalDuration }
}

const track1 = buildBeatLockedTimeline(TRACK_1_STANZAS, 1, TRACK_1_BAR_SECONDS)
const track2 = buildBeatLockedTimeline(TRACK_2_STANZAS, 1, TRACK_2_BAR_SECONDS)

export const DEMO_SONG: Song = {
  id: 'demo-orbit-of-small-lights',
  title: 'Orbit of Small Lights',
  artist: 'VESPERA Demo I',
  origin: 'demo',
  timing: 'authored',
  timingMethod: 'demo-timing',
  alignmentStatus: 'aligned',
  timestampType: 'word',
  failedWordCount: 0,
  durationSec: track1.totalDuration,
  thumbnailUrl: '/assets/covers/orbit-lights.jpg',
  lines: track1.lines,
  words: track1.words,
  sections: track1.sections,
}

export const DEMO_SONG_TWO: Song = {
  id: 'demo-aether-drift',
  title: 'Aether Drift',
  artist: 'VESPERA Demo II',
  origin: 'demo',
  timing: 'authored',
  timingMethod: 'demo-timing',
  alignmentStatus: 'aligned',
  timestampType: 'word',
  failedWordCount: 0,
  durationSec: track2.totalDuration,
  thumbnailUrl: '/assets/covers/aether-drift.jpg',
  lines: track2.lines,
  words: track2.words,
  sections: track2.sections,
}

export const DEMO_SONGS: Song[] = [DEMO_SONG, DEMO_SONG_TWO]
export const DEMO_DURATION = track1.totalDuration
