import type { LyricLine, Song, SongSection, WordRecord } from './types'

export function createSongFromLines(input: {
  id: string
  title: string
  artist: string
  origin: Song['origin']
  timing: Song['timing']
  timestampType?: 'word' | 'line'
  durationSec: number | null
  lines: LyricLine[]
  sections?: SongSection[]
}): Song {
  const words: WordRecord[] = []

  input.lines.forEach((line, lineIndex) => {
    const tokens = line.text.split(/\s+/).filter(Boolean)
    const span = Math.max(line.end - line.start, 0.01)
    tokens.forEach((text, k) => {
      const start = line.start + (span * k) / tokens.length
      const end = line.start + (span * (k + 1)) / tokens.length
      words.push({ index: words.length, lineIndex, text, start, end, confidence: 1 })
    })
  })

  return {
    id: input.id,
    title: input.title,
    artist: input.artist,
    origin: input.origin,
    timing: input.timing,
    timingMethod: input.origin === 'demo' ? 'demo-timing' : 'manual-timing',
    alignmentStatus: 'aligned',
    timestampType: input.timestampType ?? 'word',
    failedWordCount: 0,
    durationSec: input.durationSec,
    lines: input.lines,
    words,
    sections: input.sections,
  }
}

export function createEmptySong(): Song {
  return {
    id: 'empty',
    title: 'No timed lyrics',
    artist: '',
    origin: 'none',
    timing: 'authored',
    timingMethod: 'manual-timing',
    alignmentStatus: 'idle',
    timestampType: undefined,
    failedWordCount: 0,
    durationSec: null,
    lines: [],
    words: [],
  }
}
