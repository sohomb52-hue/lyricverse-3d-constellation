import { normalizeLyrics } from '@/src/services/lyrics/lyricNormalizer'
import { toEngineSong } from '@/src/services/lyrics/lyricProvider'
import { parsePlainLyrics } from './InternalLyricAlignmentEngine'
import type { LyricLine, Song, SongSection, WordRecord } from './types'

export class LrcParseError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'LrcParseError'
  }
}

export function parseLrc(
  rawText: string,
  options?: {
    id?: string
    title?: string
    artist?: string
    durationSec?: number | null
    origin?: Song['origin']
  },
): Song {
  const trimmed = rawText.trim()
  if (!trimmed) {
    throw new LrcParseError('Please enter or paste lyrics.')
  }

  const result = normalizeLyrics({
    trackId: options?.id ?? 'lrc-track',
    title: options?.title ?? 'Untitled track',
    artist: options?.artist ?? '',
    duration: options?.durationSec ?? 0,
    rawSyncedLyrics: trimmed,
  })

  if (!result.track || result.track.words.length === 0) {
    const plainEntries = parsePlainLyrics(trimmed)
    if (plainEntries.length === 0) {
      throw new LrcParseError(
        result.errors[0] ?? 'No valid LRC timestamps found. Use [mm:ss.xx] timestamps or type your lyrics.',
      )
    }

    const duration = options?.durationSec && options.durationSec > 0 ? options.durationSec : 120
    const linesMap = new Map<number, string[]>()
    for (const entry of plainEntries) {
      const lineWords = linesMap.get(entry.lineId) || []
      lineWords.push(entry.text)
      linesMap.set(entry.lineId, lineWords)
    }

    const lyricLines: LyricLine[] = []
    const lineIds = Array.from(linesMap.keys())
    const lineDuration = duration / Math.max(1, lineIds.length)

    lineIds.forEach((lId, idx) => {
      const wordsArr = linesMap.get(lId) || []
      const start = idx * lineDuration
      const end = (idx + 1) * lineDuration
      lyricLines.push({
        id: idx + 1,
        start,
        end,
        text: wordsArr.join(' '),
      })
    })

    return createSongFromLines({
      id: options?.id ?? `plain-${Date.now()}`,
      title: options?.title ?? 'Untitled track',
      artist: options?.artist ?? '',
      origin: options?.origin ?? 'lrc',
      timing: 'authored',
      timestampType: 'word',
      durationSec: options?.durationSec ?? duration,
      lines: lyricLines,
    })
  }

  const song = toEngineSong(result.track, { origin: options?.origin ?? 'lrc' })
  song.failedWordCount = result.failedWordCount
  return song
}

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
