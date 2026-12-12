import type { LyricLine, Song, SongSection, WordRecord } from '@/lib/lyricverse/types'
import {
  detectLyricsLanguage,
  type LanguageDetectionResult,
  type LanguageSelection,
} from '@/src/engines/lyrics/LyricsLanguageDetector'
import {
  estimateMultilingualWordWeight,
  tokenizeLyricLine,
} from '@/src/engines/lyrics/MultilingualWordTokenizer'
import { normalizeLyrics, validateSingleWord } from './lyricNormalizer'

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
  album?: string
  by?: string
  duration: number
  timestampType: 'word' | 'line'
  languageDetection?: LanguageDetectionResult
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
    languageOverride?: LanguageSelection
  },
): Song {
  const lineGroups = new Map<number, LyricWord[]>()
  for (const word of track.words) {
    const group = lineGroups.get(word.lineId)
    if (group) group.push(word)
    else lineGroups.set(word.lineId, [word])
  }

  const sortedLineIds = [...lineGroups.keys()].sort((a, b) => a - b)
  const rawJoinedText = sortedLineIds
    .map((id) => (lineGroups.get(id) ?? []).map((w) => w.text).join(' '))
    .join('\n')

  const effectiveOverride =
    options?.languageOverride ??
    (track.languageDetection?.overrideApplied && track.languageDetection.language !== 'unknown'
      ? (track.languageDetection.language as LanguageSelection)
      : 'auto')
  const languageDetection =
    options?.languageOverride && options.languageOverride !== 'auto'
      ? detectLyricsLanguage(rawJoinedText, options.languageOverride)
      : track.languageDetection ?? detectLyricsLanguage(rawJoinedText, effectiveOverride)

  const songLanguagePref: LanguageSelection =
    languageDetection.overrideApplied && languageDetection.language !== 'unknown'
      ? (languageDetection.language as LanguageSelection)
      : 'auto'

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
      // Standard line-level LRC: segment words per line language/script and pace them
      // across the line singing span using multilingual syllable + mora weights.
      const tokenized = tokenizeLyricLine(lineText, songLanguagePref)
      const segments =
        tokenized.segments.length > 0
          ? tokenized.segments
          : lineText
              .split(/\s+/)
              .filter(Boolean)
              .map((text) => ({ text, language: languageDetection.language }))

      const availableSpan = Math.max(lineEnd - lineStart, 0.28)
      const breathGap =
        availableSpan > 1.8 ? Math.min(0.38, availableSpan * 0.1) : Math.min(0.06, availableSpan * 0.08)
      const weights = segments.map((seg) => estimateMultilingualWordWeight(seg.text, seg.language))
      const totalWeight = weights.reduce((acc, w) => acc + w, 0) || 1
      // Scale natural vocal span by phonological weight so Japanese/Indic phrases aren't compressed too fast
      const maxNaturalSpan = Math.max(1.8, Math.max(segments.length * 0.56, totalWeight * 0.34))
      const vocalSpan = Math.max(0.24, Math.min(availableSpan - breathGap, maxNaturalSpan))
      let cursor = lineStart

      for (let k = 0; k < segments.length; k++) {
        const portion = (vocalSpan * weights[k]) / totalWeight
        const start = Math.round(cursor * 1000) / 1000
        cursor += portion
        const end = Math.round(Math.max(cursor - 0.02, start + 0.08) * 1000) / 1000
        words.push({
          index: words.length,
          lineIndex,
          text: segments[k].text,
          start,
          end,
          confidence: 0.72,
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
    timingMethod: track.timestampType === 'word' ? 'lrc-word' : 'lrc-line',
    alignmentStatus: 'aligned',
    discoveryState: track.timestampType === 'word' ? 'WORD_TIMING' : 'LINE_TIMING',
    timestampType: track.timestampType,
    durationSec: track.duration > 0 ? track.duration : null,
    languageDetection,
    lines,
    words,
    sections: options?.sections,
  }
}

function normalizeText(value: string): string {
  return value
    .normalize('NFC')
    .toLowerCase()
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function tokenOverlap(a: string, b: string): number {
  const na = normalizeText(a)
  const nb = normalizeText(b)
  if (!na || !nb) return 0
  if (na === nb) return 1
  const setA = new Set(na.split(' '))
  const setB = new Set(nb.split(' '))
  let shared = 0
  for (const token of setA) {
    if (setB.has(token)) shared++
  }
  return shared / Math.max(setA.size, setB.size)
}

export function scoreTrackMatch(
  query: LyricSearchQuery,
  candidate: { trackId?: string; title: string; artist: string; duration: number },
): { score: number; reasons: string[] } {
  const reasons: string[] = []
  let score = 0

  if (query.trackId && candidate.trackId && query.trackId === candidate.trackId) {
    score += 0.45
    reasons.push('Exact track ID match')
  }

  const titleSim = tokenOverlap(query.title, candidate.title)
  score += titleSim * 0.55
  if (titleSim >= 0.95) reasons.push('Exact title match')
  else if (titleSim >= 0.6) reasons.push('Strong title similarity')

  if (query.artist?.trim()) {
    const artistSim = tokenOverlap(query.artist, candidate.artist)
    score += artistSim * 0.3
    if (artistSim >= 0.9) reasons.push('Exact artist match')
    else if (artistSim >= 0.5) reasons.push('Partial artist match')
    else if (candidate.artist.trim() && artistSim < 0.2) score -= 0.2
  }

  if (query.duration && query.duration > 0 && candidate.duration > 0) {
    const diff = Math.abs(query.duration - candidate.duration)
    if (diff <= 3) {
      score += 0.15
      reasons.push(`Duration within ${diff.toFixed(1)}s`)
    } else if (diff <= 8) {
      score += 0.05
      reasons.push(`Duration within ${diff.toFixed(1)}s`)
    } else if (diff > 20) {
      score -= 0.25
      reasons.push(`Duration mismatch (${diff.toFixed(0)}s off)`)
    }
  }

  return {
    score: Math.round(Math.min(Math.max(score, 0), 1) * 100) / 100,
    reasons,
  }
}

export function selectMatchedCandidate(candidate: LyricMatchCandidate): LyricAcquisitionResult {
  const normalized = normalizeLyrics({
    trackId: candidate.trackId,
    title: candidate.title,
    artist: candidate.artist,
    duration: candidate.duration,
    rawSyncedLyrics: candidate.rawSyncedLyrics,
    rawWords: candidate.rawWords,
  })

  if (!normalized.track) {
    return {
      status: 'NO_LYRICS',
      message: statusMessageFor('NO_LYRICS'),
      provider: candidate.provider,
      track: null,
      candidates: [],
      failedWordCount: normalized.failedWordCount,
      cacheHit: false,
      error: normalized.errors[0],
    }
  }

  const status = normalized.track.timestampType === 'word' ? 'WORD_TIMING_AVAILABLE' : 'LINE_TIMING_ONLY'
  return {
    status,
    message: statusMessageFor(status),
    provider: candidate.provider,
    track: normalized.track,
    candidates: [candidate],
    failedWordCount: normalized.failedWordCount,
    cacheHit: false,
  }
}

/**
 * Method A: Searches legitimate timed lyrics providers via our server proxy
 * (/api/lyrics/search), verifies track matching, and handles word vs line timing.
 */
export async function searchTimedLyrics(query: LyricSearchQuery): Promise<LyricAcquisitionResult> {
  if (!query.title.trim()) {
    return {
      status: 'NO_LYRICS',
      message: statusMessageFor('NO_LYRICS'),
      provider: 'none',
      track: null,
      candidates: [],
      failedWordCount: 0,
      cacheHit: false,
      error: 'A track title is required to search for timed lyrics.',
    }
  }

  const cached = lyricCache.get(query)
  if (cached && cached.candidates.length > 0) {
    const best = cached.candidates[0]
    if (
      cached.candidates.length === 1 ||
      (best.matchScore >= 0.85 && best.matchScore - (cached.candidates[1]?.matchScore ?? 0) >= 0.15)
    ) {
      const selected = selectMatchedCandidate(best)
      return { ...selected, candidates: cached.candidates, cacheHit: true }
    }
    return {
      status: best.timestampType === 'word' ? 'WORD_TIMING_AVAILABLE' : 'LINE_TIMING_ONLY',
      message: 'Multiple matching tracks found. Choose the correct match below.',
      provider: cached.provider,
      track: null,
      candidates: cached.candidates,
      failedWordCount: 0,
      cacheHit: true,
    }
  }

  try {
    const params = new URLSearchParams({ title: query.title.trim() })
    if (query.artist?.trim()) params.set('artist', query.artist.trim())
    if (query.duration && query.duration > 0) params.set('duration', String(Math.round(query.duration)))
    if (query.trackId?.trim()) params.set('trackId', query.trackId.trim())

    const res = await fetch(`/api/lyrics/search?${params.toString()}`)
    const body = (await res.json().catch(() => ({}))) as {
      provider?: string
      candidates?: LyricMatchCandidate[]
      error?: string
    }

    if (!res.ok) {
      return {
        status: 'NO_LYRICS',
        message: statusMessageFor('NO_LYRICS'),
        provider: body.provider || 'timed-provider',
        track: null,
        candidates: [],
        failedWordCount: 0,
        cacheHit: false,
        error: body.error || `Lyrics provider error (${res.status}).`,
      }
    }

    const candidates = (body.candidates ?? [])
      .map((c) => {
        const scored = scoreTrackMatch(query, c)
        return {
          ...c,
          matchScore: scored.score,
          matchReasons: scored.reasons.length ? scored.reasons : c.matchReasons,
        }
      })
      .filter((c) => c.matchScore >= 0.35)
      .sort((a, b) => b.matchScore - a.matchScore)

    const providerName = body.provider || 'lrclib'
    if (candidates.length === 0) {
      return {
        status: 'NO_LYRICS',
        message: statusMessageFor('NO_LYRICS'),
        provider: providerName,
        track: null,
        candidates: [],
        failedWordCount: 0,
        cacheHit: false,
      }
    }

    lyricCache.set(query, candidates, providerName)

    const best = candidates[0]
    const second = candidates[1]
    const unambiguous =
      candidates.length === 1 || (best.matchScore >= 0.78 && (!second || best.matchScore - second.matchScore >= 0.12))

    if (!unambiguous) {
      return {
        status: best.timestampType === 'word' ? 'WORD_TIMING_AVAILABLE' : 'LINE_TIMING_ONLY',
        message: 'Multiple matching tracks found. Choose the correct match below.',
        provider: providerName,
        track: null,
        candidates,
        failedWordCount: 0,
        cacheHit: false,
      }
    }

    const selected = selectMatchedCandidate(best)
    return {
      ...selected,
      candidates,
      cacheHit: false,
    }
  } catch (error) {
    return {
      status: 'NO_LYRICS',
      message: statusMessageFor('NO_LYRICS'),
      provider: 'timed-provider',
      track: null,
      candidates: [],
      failedWordCount: 0,
      cacheHit: false,
      error: error instanceof Error ? error.message : 'Unable to reach timed lyrics provider.',
    }
  }
}

interface CacheEntry {
  candidates: LyricMatchCandidate[]
  provider: string
  expiresAt: number
}

const DEFAULT_CACHE_TTL_MS = 30 * 60 * 1000
const MAX_CACHE_ENTRIES = 100

class LyricMetadataCache {
  private readonly store = new Map<string, CacheEntry>()

  buildKey(query: LyricSearchQuery): string {
    const title = normalizeKeyPart(query.title)
    const artist = normalizeKeyPart(query.artist ?? '')
    const dur = query.duration && Number.isFinite(query.duration) ? Math.round(query.duration) : 0
    const tid = normalizeKeyPart(query.trackId ?? '')
    return `${tid}|${title}|${artist}|${dur}`
  }

  get(query: LyricSearchQuery): CacheEntry | null {
    const key = this.buildKey(query)
    const entry = this.store.get(key)
    if (!entry) return null
    if (Date.now() > entry.expiresAt) {
      this.store.delete(key)
      return null
    }
    this.store.delete(key)
    this.store.set(key, entry)
    return entry
  }

  set(query: LyricSearchQuery, candidates: LyricMatchCandidate[], provider: string, ttlMs = DEFAULT_CACHE_TTL_MS) {
    const permitted = candidates.filter((candidate) => candidate.cacheable)
    if (permitted.length === 0) return

    const key = this.buildKey(query)
    if (this.store.size >= MAX_CACHE_ENTRIES && !this.store.has(key)) {
      const oldestKey = this.store.keys().next().value
      if (oldestKey) this.store.delete(oldestKey)
    }
    this.store.set(key, {
      candidates: permitted,
      provider,
      expiresAt: Date.now() + ttlMs,
    })
  }

  clear() {
    this.store.clear()
  }
}

function normalizeKeyPart(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
}

export const lyricCache = new LyricMetadataCache()

export interface RawAlignedWord {
  text?: string
  startTime?: number
  endTime?: number
  lineId?: number
  confidence?: number
}

export interface WordAlignmentOutput {
  track: LyricTrack | null
  failedWordCount: number
  instrumentalGapCount: number
}

const MIN_ALIGN_CONFIDENCE = 0.25
const MAX_SINGLE_WORD_DURATION = 4.5
const INSTRUMENTAL_GAP_THRESHOLD = 4.0
const SKIPPED_MARKERS = /^\[(?:instrumental|music|silence|inaudible|applause)\]$/i

export function alignRecognizedWords(input: {
  trackId: string
  title: string
  artist: string
  duration?: number | null
  words: RawAlignedWord[]
}): WordAlignmentOutput {
  let failedWordCount = 0
  const cleaned: LyricWord[] = []

  const sorted = [...input.words].sort((a, b) => (a.startTime ?? 0) - (b.startTime ?? 0))

  for (let i = 0; i < sorted.length; i++) {
    const raw = sorted[i]
    const rawText = typeof raw.text === 'string' ? raw.text.trim() : ''
    if (!rawText || SKIPPED_MARKERS.test(rawText)) {
      continue
    }

    if (typeof raw.confidence === 'number' && Number.isFinite(raw.confidence) && raw.confidence < MIN_ALIGN_CONFIDENCE) {
      failedWordCount++
      continue
    }

    const startTime = typeof raw.startTime === 'number' ? raw.startTime : Number.NaN
    let endTime = typeof raw.endTime === 'number' ? raw.endTime : Number.NaN
    if (!Number.isFinite(startTime) || startTime < 0) {
      failedWordCount++
      continue
    }
    if (!Number.isFinite(endTime) || endTime <= startTime) {
      endTime = startTime + 0.35
    }
    if (endTime - startTime > MAX_SINGLE_WORD_DURATION) {
      endTime = startTime + MAX_SINGLE_WORD_DURATION
    }

    const validated = validateSingleWord(
      {
        id: `aligned-${cleaned.length}`,
        text: rawText,
        startTime,
        endTime,
        lineId: typeof raw.lineId === 'number' && raw.lineId > 0 ? Math.floor(raw.lineId) : 1,
        confidence: raw.confidence,
      },
      `aligned-${cleaned.length}`,
    )

    if (!validated) {
      failedWordCount++
      continue
    }

    const prev = cleaned[cleaned.length - 1]
    if (prev && validated.startTime < prev.startTime) {
      validated.startTime = prev.startTime
      validated.endTime = Math.max(validated.endTime, validated.startTime + 0.12)
    }

    cleaned.push(validated)
  }

  if (cleaned.length === 0) {
    return { track: null, failedWordCount, instrumentalGapCount: 0 }
  }

  let instrumentalGapCount = 0
  let currentLineId = cleaned[0].lineId || 1
  for (let i = 1; i < cleaned.length; i++) {
    const gap = cleaned[i].startTime - cleaned[i - 1].endTime
    if (gap >= INSTRUMENTAL_GAP_THRESHOLD) {
      instrumentalGapCount++
      currentLineId = Math.max(currentLineId + 1, cleaned[i].lineId)
      cleaned[i].lineId = currentLineId
    } else if (cleaned[i].lineId < currentLineId) {
      cleaned[i].lineId = currentLineId
    } else {
      currentLineId = cleaned[i].lineId
    }
  }

  const lastEnd = cleaned[cleaned.length - 1].endTime
  const totalDuration = Math.max(
    typeof input.duration === 'number' && Number.isFinite(input.duration) && input.duration > 0 ? input.duration : 0,
    lastEnd,
  )

  return {
    track: {
      trackId: input.trackId,
      title: input.title.trim() || 'Transcribed audio',
      artist: input.artist.trim(),
      duration: totalDuration,
      timestampType: 'word',
      words: cleaned,
    },
    failedWordCount,
    instrumentalGapCount,
  }
}

