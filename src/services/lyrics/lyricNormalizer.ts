import {
  detectLyricsLanguage,
  type LanguageDetectionResult,
  type LanguageSelection,
} from '@/src/engines/lyrics/LyricsLanguageDetector'
import type { LyricTrack, LyricWord } from './lyricProvider'

const LINE_STAMP = /\[(\d{1,3}):(\d{1,2})(?:[.,:](\d{1,3}))?\]/g
const WORD_STAMP = /<(\d{1,3}):(\d{1,2})(?:[.,:](\d{1,3}))?>/g
const METADATA = /^\[(ti|ar|al|by|length|offset):([^\]]*)\]$/i
const DEFAULT_WORD_SPAN = 0.45
const DEFAULT_LINE_TAIL = 3.5

export interface NormalizationResult {
  track: LyricTrack | null
  failedWordCount: number
  errors: string[]
  languageDetection?: LanguageDetectionResult
}

function parseStampParts(minStr: string, secStr: string, fracStr?: string): number {
  const minutes = Number(minStr)
  const seconds = Number(secStr)
  if (!Number.isFinite(minutes) || !Number.isFinite(seconds) || minutes < 0 || seconds < 0 || seconds >= 60) {
    return Number.NaN
  }
  let fraction = 0
  if (fracStr) {
    fraction = Number(`0.${fracStr}`)
    if (!Number.isFinite(fraction)) return Number.NaN
  }
  return Math.round((minutes * 60 + seconds + fraction) * 1000) / 1000
}

function pushTimedSegments(
  lineWords: { text: string; startTime: number }[],
  closingEndTime: number | null,
  lineId: number,
  out: LyricWord[],
): number {
  let failed = 0
  for (let idx = 0; idx < lineWords.length; idx++) {
    const curr = lineWords[idx]
    const next = lineWords[idx + 1]
    const rawEnd = next
      ? Math.max(next.startTime, curr.startTime + 0.08)
      : closingEndTime !== null && closingEndTime > curr.startTime
        ? closingEndTime
        : curr.startTime + DEFAULT_WORD_SPAN
    const checked = validateSingleWord(
      {
        id: `elrc-${out.length}`,
        text: curr.text,
        startTime: curr.startTime,
        endTime: rawEnd,
        lineId,
      },
      `elrc-${out.length}`,
    )
    if (!checked) {
      failed++
      continue
    }
    out.push(checked)
  }
  return failed
}

/**
 * Normalizes word-level or line-level raw synced lyrics (Enhanced LRC `<mm:ss.xx>`,
 * inline bracket word LRC `[mm:ss.xx]`, standard LRC, or structured JSON words)
 * into a strictly validated LyricTrack.
 */
export function normalizeLyrics(input: {
  trackId: string
  title: string
  artist: string
  duration?: number | null
  rawSyncedLyrics?: string
  rawWords?: Partial<LyricWord>[]
  languageOverride?: LanguageSelection
}): NormalizationResult {
  const errors: string[] = []
  let failedWordCount = 0

  const title = (input.title || '').trim() || 'Untitled track'
  const artist = (input.artist || '').trim()
  const rawDuration = input.duration ?? 0
  if (typeof rawDuration !== 'number' || !Number.isFinite(rawDuration) || rawDuration < 0) {
    return {
      track: null,
      failedWordCount: 0,
      errors: ['Track duration is invalid or negative.'],
    }
  }

  // Case 1: Explicit structured word-level array
  if (Array.isArray(input.rawWords) && input.rawWords.length > 0) {
    const validated: LyricWord[] = []
    for (let i = 0; i < input.rawWords.length; i++) {
      const candidate = input.rawWords[i]
      const checked = validateSingleWord(candidate, `w-${i}`)
      if (!checked) {
        failedWordCount++
        continue
      }
      validated.push(checked)
    }

    if (validated.length === 0) {
      return {
        track: null,
        failedWordCount,
        errors: ['No valid word-level timestamps remained after validation.'],
      }
    }

    validated.sort((a, b) => a.startTime - b.startTime)
    const inferredDuration = Math.max(rawDuration, validated[validated.length - 1].endTime)
    const languageDetection = detectLyricsLanguage(
      validated.map((w) => w.text).join(' '),
      input.languageOverride ?? 'auto',
    )
    return {
      track: {
        trackId: input.trackId,
        title,
        artist,
        duration: inferredDuration,
        timestampType: 'word',
        languageDetection,
        words: validated,
      },
      failedWordCount,
      errors,
      languageDetection,
    }
  }

  // Case 2: Text LRC / Enhanced LRC parsing
  const source = (input.rawSyncedLyrics || '').trim()
  if (!source) {
    return {
      track: null,
      failedWordCount: 0,
      errors: ['No synchronised lyric text provided.'],
    }
  }

  let detectedTitle = title
  let detectedArtist = artist
  let detectedAlbum = ''
  let detectedBy = ''
  let offsetSec = 0
  const parsedEnhancedWords: LyricWord[] = []
  const parsedLines: { startTime: number; text: string }[] = []
  const emptyMarkers: number[] = []
  let hasEnhancedWordTags = false

  const rawLines = source.split(/\r?\n/)
  let lineCounter = 0

  for (const raw of rawLines) {
    const line = raw.trim()
    if (!line) continue

    const meta = METADATA.exec(line)
    if (meta) {
      const key = meta[1].toLowerCase()
      const val = meta[2].trim()
      if (key === 'ti' && val && detectedTitle === 'Untitled track') detectedTitle = val
      if (key === 'ar' && val && !detectedArtist) detectedArtist = val
      if (key === 'al' && val) detectedAlbum = val
      if (key === 'by' && val) detectedBy = val
      if (key === 'offset') {
        const ms = Number(val)
        if (Number.isFinite(ms)) offsetSec = ms / 1000
      }
      continue
    }

    const lineMatches = [...line.matchAll(LINE_STAMP)]
    if (lineMatches.length === 0) {
      if (/^\[[^\]]+\]/.test(line)) {
        failedWordCount++
      }
      continue
    }

    const applyOffset = (t: number) => (Number.isFinite(t) ? Math.max(0, Math.round((t - offsetSec) * 1000) / 1000) : t)

    // Detect inline bracket word timestamps: e.g. [00:12.00] word1 [00:12.50] word2
    let hasInlineBracketWords = false
    if (lineMatches.length > 1) {
      for (let m = 0; m < lineMatches.length - 1; m++) {
        const segStart = (lineMatches[m].index ?? 0) + lineMatches[m][0].length
        const segEnd = lineMatches[m + 1].index ?? line.length
        if (line.slice(segStart, segEnd).trim().length > 0) {
          hasInlineBracketWords = true
          break
        }
      }
    }

    if (hasInlineBracketWords) {
      hasEnhancedWordTags = true
      lineCounter++
      const lineWords: { text: string; startTime: number }[] = []
      let closingEndTime: number | null = null
      let mergeWithPrev = false

      for (let m = 0; m < lineMatches.length; m++) {
        const match = lineMatches[m]
        const startTime = applyOffset(parseStampParts(match[1], match[2], match[3]))
        const sliceStart = (match.index ?? 0) + match[0].length
        const sliceEnd = m + 1 < lineMatches.length ? (lineMatches[m + 1].index ?? line.length) : line.length
        const rawSegment = line.slice(sliceStart, sliceEnd).replace(WORD_STAMP, '')
        const trimmed = rawSegment.trim()
        if (!trimmed) {
          if (m === lineMatches.length - 1 && Number.isFinite(startTime)) {
            closingEndTime = startTime
          }
          mergeWithPrev = false
          continue
        }
        const startsWithSpace = /^\s/.test(rawSegment)
        const endsWithSpace = /\s$/.test(rawSegment)
        const tokens = trimmed.split(/\s+/).filter(Boolean)
        for (let t = 0; t < tokens.length; t++) {
          if (!Number.isFinite(startTime) || startTime < 0) {
            failedWordCount++
            continue
          }
          if (t === 0 && mergeWithPrev && !startsWithSpace && lineWords.length > 0) {
            lineWords[lineWords.length - 1].text += tokens[t]
          } else {
            lineWords.push({ text: tokens[t], startTime })
          }
        }
        mergeWithPrev = !endsWithSpace
      }

      failedWordCount += pushTimedSegments(lineWords, closingEndTime, lineCounter, parsedEnhancedWords)
      continue
    }

    const lineStart = applyOffset(parseStampParts(lineMatches[0][1], lineMatches[0][2], lineMatches[0][3]))
    if (!Number.isFinite(lineStart) || lineStart < 0) {
      failedWordCount++
      continue
    }

    const afterLineStamps = line.replace(LINE_STAMP, '').trim()
    if (!afterLineStamps) {
      // Preserve empty timestamp markers (e.g. [01:24.00]) so preceding lyrics end before instrumental breaks
      for (const lm of lineMatches) {
        const markerTs = applyOffset(parseStampParts(lm[1], lm[2], lm[3]))
        if (Number.isFinite(markerTs) && markerTs >= 0) {
          emptyMarkers.push(markerTs)
        }
      }
      continue
    }

    const wordMatches = [...afterLineStamps.matchAll(WORD_STAMP)]
    if (wordMatches.length > 0) {
      hasEnhancedWordTags = true
      lineCounter++
      const lineWords: { text: string; startTime: number }[] = []
      let closingEndTime: number | null = null
      let mergeWithPrev = false

      // Preserve any opening word(s) between [mm:ss.xx] and the first <mm:ss.xx>
      const leadingRaw = afterLineStamps.slice(0, wordMatches[0].index ?? 0)
      const leadingText = leadingRaw.trim()
      if (leadingText) {
        for (const token of leadingText.split(/\s+/).filter(Boolean)) {
          lineWords.push({ text: token, startTime: lineStart })
        }
        mergeWithPrev = !/\s$/.test(leadingRaw)
      }

      for (let w = 0; w < wordMatches.length; w++) {
        const match = wordMatches[w]
        const startTime = applyOffset(parseStampParts(match[1], match[2], match[3]))
        const sliceStart = (match.index ?? 0) + match[0].length
        const sliceEnd = w + 1 < wordMatches.length ? (wordMatches[w + 1].index ?? afterLineStamps.length) : afterLineStamps.length
        const rawSegment = afterLineStamps.slice(sliceStart, sliceEnd)
        const trimmed = rawSegment.trim()
        if (!trimmed) {
          if (w === wordMatches.length - 1 && Number.isFinite(startTime)) {
            closingEndTime = startTime
          }
          mergeWithPrev = false
          continue
        }

        const startsWithSpace = /^\s/.test(rawSegment)
        const endsWithSpace = /\s$/.test(rawSegment)
        const tokens = trimmed.split(/\s+/).filter(Boolean)
        for (let t = 0; t < tokens.length; t++) {
          if (!Number.isFinite(startTime) || startTime < 0) {
            failedWordCount++
            continue
          }
          if (t === 0 && mergeWithPrev && !startsWithSpace && lineWords.length > 0) {
            lineWords[lineWords.length - 1].text += tokens[t]
          } else {
            lineWords.push({ text: tokens[t], startTime })
          }
        }
        mergeWithPrev = !endsWithSpace
      }

      failedWordCount += pushTimedSegments(lineWords, closingEndTime, lineCounter, parsedEnhancedWords)
    } else {
      for (const lm of lineMatches) {
        const ts = applyOffset(parseStampParts(lm[1], lm[2], lm[3]))
        if (!Number.isFinite(ts) || ts < 0) {
          failedWordCount++
          continue
        }
        parsedLines.push({ startTime: ts, text: afterLineStamps })
      }
    }
  }

  if (hasEnhancedWordTags && parsedEnhancedWords.length > 0) {
    parsedEnhancedWords.sort((a, b) => a.startTime - b.startTime)
    for (let i = 0; i < parsedEnhancedWords.length - 1; i++) {
      const curr = parsedEnhancedWords[i]
      const next = parsedEnhancedWords[i + 1]
      if (curr.endTime > next.startTime && next.startTime > curr.startTime) {
        curr.endTime = Math.round(next.startTime * 1000) / 1000
      }
    }
    const inferredDuration = Math.max(rawDuration, parsedEnhancedWords[parsedEnhancedWords.length - 1].endTime)
    const languageDetection = detectLyricsLanguage(source, input.languageOverride ?? 'auto')
    return {
      track: {
        trackId: input.trackId,
        title: detectedTitle,
        artist: detectedArtist,
        ...(detectedAlbum ? { album: detectedAlbum } : {}),
        ...(detectedBy ? { by: detectedBy } : {}),
        duration: inferredDuration,
        timestampType: 'word',
        languageDetection,
        words: parsedEnhancedWords,
      },
      failedWordCount,
      errors,
      languageDetection,
    }
  }

  if (parsedLines.length === 0) {
    return {
      track: null,
      failedWordCount,
      errors: ['No valid LRC timestamps found. Use [mm:ss.xx] line timestamps or <mm:ss.xx> word timestamps.'],
    }
  }

  parsedLines.sort((a, b) => a.startTime - b.startTime)
  emptyMarkers.sort((a, b) => a - b)

  const lineWords: LyricWord[] = []
  for (let i = 0; i < parsedLines.length; i++) {
    const curr = parsedLines[i]
    const next = parsedLines[i + 1]
    const nextLineStart = next ? next.startTime : Infinity
    const markerBound = emptyMarkers.find((m) => m > curr.startTime + 0.15 && m < nextLineStart)
    const rawEnd =
      markerBound !== undefined
        ? markerBound
        : next
          ? Math.max(next.startTime, curr.startTime + 0.25)
          : curr.startTime + DEFAULT_LINE_TAIL
    const endTime = Math.max(rawEnd, curr.startTime + 0.25)
    const checked = validateSingleWord(
      {
        id: `line-${i + 1}`,
        text: curr.text,
        startTime: curr.startTime,
        endTime,
        lineId: i + 1,
      },
      `line-${i + 1}`,
    )
    if (!checked) {
      failedWordCount++
      continue
    }
    lineWords.push(checked)
  }

  if (lineWords.length === 0) {
    return {
      track: null,
      failedWordCount,
      errors: ['No valid line-level lyrics remained after timestamp validation.'],
    }
  }

  const inferredDuration = Math.max(rawDuration, lineWords[lineWords.length - 1].endTime)
  const languageDetection = detectLyricsLanguage(source, input.languageOverride ?? 'auto')
  return {
    track: {
      trackId: input.trackId,
      title: detectedTitle,
      artist: detectedArtist,
      ...(detectedAlbum ? { album: detectedAlbum } : {}),
      ...(detectedBy ? { by: detectedBy } : {}),
      duration: inferredDuration,
      timestampType: 'line',
      languageDetection,
      words: lineWords,
    },
    failedWordCount,
    errors,
    languageDetection,
  }
}

export function validateSingleWord(raw: Partial<LyricWord> | null | undefined, fallbackId: string): LyricWord | null {
  if (!raw || typeof raw !== 'object') return null
  const text = typeof raw.text === 'string' ? raw.text.trim() : ''
  if (!text) return null

  const startTime = typeof raw.startTime === 'number' ? raw.startTime : Number.NaN
  const endTime = typeof raw.endTime === 'number' ? raw.endTime : Number.NaN
  if (!Number.isFinite(startTime) || !Number.isFinite(endTime)) return null
  if (startTime < 0 || endTime <= startTime) return null

  const lineId = typeof raw.lineId === 'number' && Number.isInteger(raw.lineId) && raw.lineId > 0 ? raw.lineId : 1
  const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : fallbackId
  const confidence =
    typeof raw.confidence === 'number' && Number.isFinite(raw.confidence)
      ? Math.min(Math.max(raw.confidence, 0), 1)
      : undefined

  return {
    id,
    text,
    startTime: Math.round(startTime * 1000) / 1000,
    endTime: Math.round(endTime * 1000) / 1000,
    lineId,
    ...(confidence !== undefined ? { confidence } : {}),
  }
}

export function validateLyricTrack(track: LyricTrack | null | undefined): { valid: boolean; failedWordCount: number; errors: string[] } {
  if (!track || typeof track !== 'object') {
    return { valid: false, failedWordCount: 0, errors: ['Missing lyric track payload.'] }
  }
  const errors: string[] = []
  if (!track.trackId?.trim()) errors.push('Missing trackId.')
  if (!track.title?.trim()) errors.push('Missing title.')
  if (!Number.isFinite(track.duration) || track.duration < 0) errors.push('Negative or invalid duration.')
  if (track.timestampType !== 'word' && track.timestampType !== 'line') errors.push('Invalid timestampType.')
  if (!Array.isArray(track.words)) errors.push('Missing words array.')

  let failedWordCount = 0
  if (Array.isArray(track.words)) {
    for (let i = 0; i < track.words.length; i++) {
      if (!validateSingleWord(track.words[i], `w-${i}`)) failedWordCount++
    }
  }

  return {
    valid: errors.length === 0 && (track.words?.length ?? 0) > failedWordCount,
    failedWordCount,
    errors,
  }
}
