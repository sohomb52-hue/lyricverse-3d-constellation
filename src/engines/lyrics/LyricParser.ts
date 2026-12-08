import { normalizeLyrics } from '@/src/services/lyrics/lyricNormalizer'
import { toEngineSong } from '@/src/services/lyrics/lyricProvider'
import type { LyricLine, Song, SongSection, WordRecord } from './types'

export class LrcParseError extends Error {}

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
      words.push({ index: words.length, lineIndex, text, start, end })
    })
  })

  return {
    id: input.id,
    title: input.title,
    artist: input.artist,
    origin: input.origin,
    timing: input.timing,
    timestampType: input.timestampType ?? (input.timing === 'authored' ? 'word' : 'line'),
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
    timestampType: undefined,
    failedWordCount: 0,
    durationSec: null,
    lines: [],
    words: [],
  }
}

/**
 * Parses Enhanced LRC (word-level `<mm:ss.xx>`) or standard LRC (`[mm:ss.xx]`).
 * Strictly distinguishes word-level from line-level timestamps without ever
 * pretending line timestamps are word-level.
 */
export function parseLrc(
  source: string,
  fallbackMeta?: { title?: string; artist?: string; durationSec?: number | null },
): Song {
  const result = normalizeLyrics({
    trackId: `lrc-${Date.now()}`,
    title: fallbackMeta?.title || '',
    artist: fallbackMeta?.artist || '',
    duration: fallbackMeta?.durationSec ?? 0,
    rawSyncedLyrics: source,
  })

  if (!result.track) {
    throw new LrcParseError(
      result.errors[0] || 'No timestamped lines were found. Use [mm:ss.xx] or word-level <mm:ss.xx>.',
    )
  }

  const song = toEngineSong(result.track, { origin: 'lrc' })
  return {
    ...song,
    failedWordCount: result.failedWordCount,
    durationSec: fallbackMeta?.durationSec ?? song.durationSec,
  }
}
