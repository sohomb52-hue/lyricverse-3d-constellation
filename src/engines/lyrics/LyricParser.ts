import type { LyricLine, Song, SongSection, WordRecord } from './types'

const TIMESTAMP = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g
const METADATA = /^\[(ti|ar):([^\]]*)\]$/i
const TAIL_SECONDS = 4

export class LrcParseError extends Error {}

export function createSongFromLines(input: {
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

export function createEmptySong(): Song {
  return createSongFromLines({
    id: 'empty',
    title: 'No timed lyrics',
    artist: '',
    origin: 'none',
    timing: 'authored',
    durationSec: null,
    lines: [],
  })
}

export function parseLrc(source: string, fallbackMeta?: { title?: string; artist?: string; durationSec?: number | null }): Song {
  const metadata: { title?: string; artist?: string } = {
    title: fallbackMeta?.title,
    artist: fallbackMeta?.artist,
  }
  const timed: { start: number; text: string }[] = []

  for (const rawLine of source.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line) continue

    const meta = METADATA.exec(line)
    if (meta) {
      if (meta[1].toLowerCase() === 'ti' && meta[2].trim()) metadata.title = meta[2].trim()
      else if (meta[2].trim()) metadata.artist = meta[2].trim()
      continue
    }

    const stamps = [...line.matchAll(TIMESTAMP)]
    if (stamps.length === 0) continue
    const text = line.replace(TIMESTAMP, '').trim()
    for (const stamp of stamps) {
      timed.push({ start: toSeconds(stamp), text })
    }
  }

  if (timed.length === 0) {
    throw new LrcParseError('No timestamped lines were found. Use the format [mm:ss.xx] lyric text.')
  }

  timed.sort((a, b) => a.start - b.start)

  const lines: LyricLine[] = timed
    .filter((entry) => entry.text.length > 0)
    .map((entry, index, list) => {
      const next = list[index + 1]
      const end = next ? Math.max(next.start, entry.start + 0.4) : entry.start + TAIL_SECONDS
      return { text: entry.text, start: entry.start, end }
    })

  if (lines.length === 0) {
    throw new LrcParseError('The timestamps have no lyric text attached.')
  }

  return createSongFromLines({
    id: `lrc-${lines.length}-${Math.round(lines[0].start * 100)}`,
    title: metadata.title || 'Custom timed lyrics',
    artist: metadata.artist || '',
    origin: 'lrc',
    timing: 'estimated',
    durationSec: fallbackMeta?.durationSec ?? null,
    lines,
  })
}

function toSeconds(stamp: RegExpMatchArray): number {
  const minutes = Number(stamp[1])
  const seconds = Number(stamp[2])
  const fraction = stamp[3] ? Number(`0.${stamp[3]}`) : 0
  return minutes * 60 + seconds + fraction
}
