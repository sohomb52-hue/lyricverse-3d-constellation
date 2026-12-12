import { normalizeLyrics } from '@/src/services/lyrics/lyricNormalizer'
import { toEngineSong } from '@/src/services/lyrics/lyricProvider'
import { detectLyricsLanguage, type LanguageSelection } from './LyricsLanguageDetector'
import { estimateMultilingualWordWeight, tokenizeLyricLine } from './MultilingualWordTokenizer'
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
    languageOverride?: LanguageSelection
  },
): Song {
  const trimmed = rawText.trim()
  if (!trimmed) {
    throw new LrcParseError('Paste or upload LRC lyrics with [mm:ss.xx] timestamps.')
  }

  const languageOverride = options?.languageOverride ?? 'auto'
  const result = normalizeLyrics({
    trackId: options?.id ?? 'lrc-track',
    title: options?.title ?? 'Untitled track',
    artist: options?.artist ?? '',
    duration: options?.durationSec ?? 0,
    rawSyncedLyrics: trimmed,
    languageOverride,
  })

  if (!result.track || result.track.words.length === 0) {
    throw new LrcParseError(
      result.errors[0] ?? 'No valid LRC timestamps found. Use [mm:ss.xx] or <mm:ss.xx> timestamps.',
    )
  }

  const song = toEngineSong(result.track, {
    origin: options?.origin ?? 'lrc',
    languageOverride,
  })
  song.failedWordCount = result.failedWordCount
  song.languageDetection = result.languageDetection ?? song.languageDetection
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
  languageOverride?: LanguageSelection
}): Song {
  const words: WordRecord[] = []
  const override = input.languageOverride ?? 'auto'
  const languageDetection = detectLyricsLanguage(
    input.lines.map((l) => l.text).join('\n'),
    override,
  )

  input.lines.forEach((line, lineIndex) => {
    const tokenized = tokenizeLyricLine(line.text, override)
    const segments =
      tokenized.segments.length > 0
        ? tokenized.segments
        : line.text
            .split(/\s+/)
            .filter(Boolean)
            .map((text) => ({ text, language: languageDetection.language }))

    const weights = segments.map((s) => estimateMultilingualWordWeight(s.text, s.language))
    const totalWeight = weights.reduce((acc, w) => acc + w, 0) || 1
    const span = Math.max(line.end - line.start, 0.01)
    let cursor = line.start

    segments.forEach((seg, k) => {
      const portion = (span * weights[k]) / totalWeight
      const start = Math.round(cursor * 1000) / 1000
      cursor += portion
      const end = Math.round(Math.max(cursor, start + 0.01) * 1000) / 1000
      words.push({
        index: words.length,
        lineIndex,
        text: seg.text,
        start,
        end,
        confidence: 1,
      })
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
    languageDetection,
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
