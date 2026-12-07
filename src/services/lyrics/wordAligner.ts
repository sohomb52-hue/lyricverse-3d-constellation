import type { LyricTrack, LyricWord } from './lyricProvider'
import { validateSingleWord } from './lyricNormalizer'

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

const MIN_CONFIDENCE = 0.25
const MAX_SINGLE_WORD_DURATION = 4.5
const INSTRUMENTAL_GAP_THRESHOLD = 4.0
const SKIPPED_MARKERS = /^\[(?:instrumental|music|silence|inaudible|applause)\]$/i

/**
 * Normalizes and forced-aligns recognized singing/spoken words while:
 * - preserving chronological word order and repeated chorus occurrences,
 * - avoiding hallucinated words during instrumental sections,
 * - separating overlapping vocal timings cleanly without invalid endTime <= startTime,
 * - rejecting low-confidence or malformed tokens.
 */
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

    if (typeof raw.confidence === 'number' && Number.isFinite(raw.confidence) && raw.confidence < MIN_CONFIDENCE) {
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
    // Cap absurd single-word durations caused by alignment trailing into silence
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

    // Handle overlapping vocals smoothly without reversing word order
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
