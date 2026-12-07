import type { LyricLine, Song, SongSection, WordRecord } from './types'

export function createSong(input: {
  id: string
  title: string
  artist: string
  origin: Song['origin']
  timing: Song['timing']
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
      words.push({ index: words.length, lineIndex, text, start, end })
    })
  })

  return {
    id: input.id,
    title: input.title,
    artist: input.artist,
    origin: input.origin,
    timing: input.timing,
    durationSec: input.durationSec,
    lines: input.lines,
    words,
    sections: input.sections,
  }
}

export function emptySong(): Song {
  return createSong({
    id: 'empty',
    title: 'No timed lyrics',
    artist: '',
    origin: 'none',
    timing: 'authored',
    durationSec: null,
    lines: [],
  })
}

export function sectionAt(song: Song, time: number) {
  return song.sections?.find((section) => time >= section.start && time < section.end)
}
