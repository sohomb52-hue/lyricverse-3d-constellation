import type { LyricLine, Song, SongSection, WordRecord } from '@/lib/lyricverse/types'

export interface LyricWord {
  id: string
  text: string
  startTime: number
  endTime: number
  lineId: number
  confidence?: number
}

export interface LyricTrack {
  trackId: string
  title: string
  artist: string
  duration: number
  timestampType: 'word' | 'line'
  words: LyricWord[]
}

export type LyricAcquisitionStatus =
  | 'IDLE'
  | 'LOADING'
  | 'WORD_TIMING_AVAILABLE'
  | 'LINE_TIMING_ONLY'
  | 'NO_LYRICS'
  | 'TRANSCRIPTION_REQUIRED'
  | 'UNSUPPORTED_SOURCE'

export const LYRIC_STATUS_MESSAGES: Record<LyricAcquisitionStatus, string> = {
  IDLE: '',
  LOADING: 'Finding the words behind the music...',
  WORD_TIMING_AVAILABLE: 'Constellation synchronised.',
  LINE_TIMING_ONLY: 'Line-timed LRC paced word-by-word across the constellation.',
  NO_LYRICS: 'No synchronised lyrics found for this track.',
  TRANSCRIPTION_REQUIRED: 'Audio alignment is required for this track.',
  UNSUPPORTED_SOURCE: 'This music source does not allow synchronised lyric analysis.',
}

export interface LyricMatchCandidate {
  candidateId: string
  provider: string
  trackId: string
  title: string
  artist: string
  album?: string
  duration: number
  timestampType: 'word' | 'line'
  matchScore: number
  matchReasons: string[]
  rawSyncedLyrics: string
  rawWords?: Partial<LyricWord>[]
  cacheable: boolean
}

export interface LyricSearchQuery {
  title: string
  artist?: string
  duration?: number | null
  trackId?: string
}

export interface LyricAcquisitionResult {
  status: LyricAcquisitionStatus
  message: string
  provider: string
  track: LyricTrack | null
  candidates: LyricMatchCandidate[]
  failedWordCount: number
  cacheHit: boolean
  error?: string
}

export function statusMessageFor(status: LyricAcquisitionStatus): string {
  return LYRIC_STATUS_MESSAGES[status]
}

/**
 * Converts a validated LyricTrack into the 3D constellation Song format
 * without ever misrepresenting line-level timestamps as word-level timing.
 */
export function toEngineSong(
  track: LyricTrack,
  options?: {
    origin?: Song['origin']
    sections?: SongSection[]
    burstLineIds?: Set<number>
  },
): Song {
  const lineGroups = new Map<number, LyricWord[]>()
  for (const word of track.words) {
    const group = lineGroups.get(word.lineId)
    if (group) group.push(word)
    else lineGroups.set(word.lineId, [word])
  }

  const sortedLineIds = [...lineGroups.keys()].sort((a, b) => a - b)
  const lines: LyricLine[] = []
  const words: WordRecord[] = []

  sortedLineIds.forEach((lineId, lineIndex) => {
    const group = lineGroups.get(lineId) ?? []
    group.sort((a, b) => a.startTime - b.startTime)
    if (group.length === 0) return

    const lineStart = group[0].startTime
    const lineEnd = Math.max(group[group.length - 1].endTime, lineStart + 0.05)
    const lineText = group.map((w) => w.text).join(' ')
    lines.push({
      text: lineText,
      start: lineStart,
      end: lineEnd,
      burst: options?.burstLineIds?.has(lineId),
    })

    if (track.timestampType === 'word') {
      for (const w of group) {
        words.push({
          index: words.length,
          lineIndex,
          text: w.text,
          start: w.startTime,
          end: w.endTime,
        })
      }
    } else {
      // Standard line-level LRC: pace each token sequentially across the active line span
      // while preserving `timestampType: 'line'` and `timing: 'estimated'` for telemetry honesty.
      const tokens = lineText.split(/\s+/).filter(Boolean)
      const availableSpan = Math.max(lineEnd - lineStart, 0.35)
      const vocalSpan = Math.min(availableSpan, Math.max(2.2, tokens.length * 0.78))
      const weights = tokens.map((token) => Math.max(token.length, 2))
      const totalWeight = weights.reduce((acc, w) => acc + w, 0) || 1
      let cursor = lineStart

      for (let k = 0; k < tokens.length; k++) {
        const portion = (vocalSpan * weights[k]) / totalWeight
        const start = Math.round(cursor * 1000) / 1000
        cursor += portion
        const end = Math.round(Math.max(cursor, start + 0.08) * 1000) / 1000
        words.push({
          index: words.length,
          lineIndex,
          text: tokens[k],
          start,
          end,
        })
      }
    }
  })

  return {
    id: track.trackId,
    title: track.title,
    artist: track.artist,
    origin: options?.origin ?? 'lrc',
    timing: track.timestampType === 'word' ? 'authored' : 'estimated',
    timestampType: track.timestampType,
    durationSec: track.duration > 0 ? track.duration : null,
    lines,
    words,
    sections: options?.sections,
  }
}
