import type {
  AlignmentStatus,
  LyricLine,
  Song,
  TimingMethod,
  WordRecord,
  WordTimingEntry,
} from './types'
import { detectLyricsLanguage, type LanguageSelection } from './LyricsLanguageDetector'
import { tokenizeLyricLine } from './MultilingualWordTokenizer'

export interface RecognizedSpeechWord {
  text: string
  startTime: number
  endTime: number
  confidence?: number
}

export interface AlignmentProgress {
  stage: 'preprocessing' | 'aligning'
  message: string
}

export interface InternalAlignmentResult {
  timingMethod: TimingMethod
  status: AlignmentStatus
  words: WordTimingEntry[]
  alignedCount: number
  durationSec: number
  provider: string
  error?: string
}

const TARGET_SAMPLE_RATE = 16000
const TRANSFORMERS_CDN = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.4.0/+esm'

let cachedTranscriberPromise: Promise<unknown> | null = null

/**
 * Splits complete plain-text lyrics into individual word records while
 * preserving punctuation, line numbers (`lineId`), and exact chronological order.
 * Does NOT require LRC or SRT timestamps.
 */
export function parsePlainLyrics(
  lyricsText: string,
  languageOverride: LanguageSelection = 'auto',
): WordTimingEntry[] {
  const rawLines = lyricsText.split(/\r?\n/)
  const entries: WordTimingEntry[] = []
  let lineId = 0

  const effectiveOverride =
    languageOverride !== 'auto'
      ? languageOverride
      : (() => {
          const detected = detectLyricsLanguage(lyricsText, 'auto')
          return detected.language === 'unknown' ? 'auto' : (detected.language as LanguageSelection)
        })()

  for (const rawLine of rawLines) {
    const trimmed = rawLine.trim()
    if (!trimmed) continue
    // Ignore optional bracketed section headers like [Chorus] or [Verse 1] when pasted from lyric sheets
    if (/^\[(?:verse|chorus|bridge|intro|outro|pre-chorus|hook|instrumental).*\]$/i.test(trimmed)) {
      continue
    }
    const tokenized = tokenizeLyricLine(trimmed, effectiveOverride)
    const tokens = tokenized.tokens
    if (tokens.length === 0) continue

    lineId++
    for (const token of tokens) {
      entries.push({
        id: entries.length + 1,
        text: token,
        startTime: 0,
        endTime: 0,
        lineId,
        confidence: 0,
      })
    }
  }

  return entries
}

/**
 * Decodes an uploaded MP3/WAV/OGG/M4A file using Web Audio API and resamples
 * it to 16 kHz mono PCM for local speech alignment and vocal-onset analysis.
 */
export async function preprocessAudioTo16kMono(file: File): Promise<{
  pcm16k: Float32Array
  sampleRate: number
  durationSec: number
}> {
  const arrayBuffer = await file.arrayBuffer()
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
  if (!AudioCtx) {
    throw new Error('Web Audio API is unavailable in this browser.')
  }

  const decodeCtx = new AudioCtx()
  let decoded: AudioBuffer
  try {
    decoded = await decodeCtx.decodeAudioData(arrayBuffer.slice(0))
  } finally {
    await decodeCtx.close().catch(() => undefined)
  }

  const durationSec = decoded.duration
  const targetSamples = Math.max(1, Math.ceil(durationSec * TARGET_SAMPLE_RATE))
  const offline = new OfflineAudioContext(1, targetSamples, TARGET_SAMPLE_RATE)
  const source = offline.createBufferSource()
  source.buffer = decoded
  source.connect(offline.destination)
  source.start(0)
  const rendered = await offline.startRendering()

  return {
    pcm16k: rendered.getChannelData(0).slice(),
    sampleRate: TARGET_SAMPLE_RATE,
    durationSec,
  }
}

function normalizeToken(value: string): string {
  return value.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}']+/gu, '')
}

function tokenSimilarity(a: string, b: string): number {
  const na = normalizeToken(a)
  const nb = normalizeToken(b)
  if (!na || !nb) return 0
  if (na === nb) return 1
  if (na.startsWith(nb) || nb.startsWith(na)) return 0.78

  const m = na.length
  const n = nb.length
  const dp = new Array<number>(n + 1)
  for (let j = 0; j <= n; j++) dp[j] = j
  for (let i = 1; i <= m; i++) {
    let prev = dp[0]
    dp[0] = i
    for (let j = 1; j <= n; j++) {
      const tmp = dp[j]
      dp[j] = na[i - 1] === nb[j - 1] ? prev : 1 + Math.min(prev, dp[j], dp[j - 1])
      prev = tmp
    }
  }
  const dist = dp[n]
  return Math.max(0, 1 - dist / Math.max(m, n))
}

/**
 * Forced-aligns recognized spoken/sung words onto the user's pasted lyrics using
 * Needleman-Wunsch sequence alignment, preserving exact lyric spelling and order.
 */
export function forcedAlignTranscriptToLyrics(
  recognized: RecognizedSpeechWord[],
  lyricsText: string,
  durationSec: number,
): { words: WordTimingEntry[]; alignedCount: number } {
  const template = parsePlainLyrics(lyricsText)
  if (template.length === 0) return { words: [], alignedCount: 0 }

  const validRecognized = recognized
    .filter((w) => w.text.trim() && Number.isFinite(w.startTime) && w.startTime >= 0)
    .sort((a, b) => a.startTime - b.startTime)

  if (validRecognized.length === 0) {
    return { words: template, alignedCount: 0 }
  }

  const m = template.length
  const n = validRecognized.length
  const gapPenalty = -0.35

  const score = new Float32Array((m + 1) * (n + 1))
  const trace = new Uint8Array((m + 1) * (n + 1)) // 1=diag, 2=up(lyric skip), 3=left(asr skip)

  for (let i = 1; i <= m; i++) {
    score[i * (n + 1)] = i * gapPenalty
    trace[i * (n + 1)] = 2
  }
  for (let j = 1; j <= n; j++) {
    score[j] = j * gapPenalty
    trace[j] = 3
  }

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const sim = tokenSimilarity(template[i - 1].text, validRecognized[j - 1].text)
      const diagScore = score[(i - 1) * (n + 1) + (j - 1)] + (sim >= 0.55 ? sim * 2.0 : -0.75)
      const upScore = score[(i - 1) * (n + 1) + j] + gapPenalty
      const leftScore = score[i * (n + 1) + (j - 1)] + gapPenalty

      const idx = i * (n + 1) + j
      if (diagScore >= upScore && diagScore >= leftScore) {
        score[idx] = diagScore
        trace[idx] = 1
      } else if (upScore >= leftScore) {
        score[idx] = upScore
        trace[idx] = 2
      } else {
        score[idx] = leftScore
        trace[idx] = 3
      }
    }
  }

  const matchedAsrIndex = new Array<number>(m).fill(-1)
  let i = m
  let j = n
  while (i > 0 || j > 0) {
    const dir = trace[i * (n + 1) + j]
    if (i > 0 && j > 0 && dir === 1) {
      const sim = tokenSimilarity(template[i - 1].text, validRecognized[j - 1].text)
      if (sim >= 0.5) {
        matchedAsrIndex[i - 1] = j - 1
      }
      i--
      j--
    } else if (i > 0 && (j === 0 || dir === 2)) {
      i--
    } else {
      j--
    }
  }

  const out: WordTimingEntry[] = template.map((entry) => ({ ...entry }))
  let alignedCount = 0

  for (let k = 0; k < m; k++) {
    const asrIdx = matchedAsrIndex[k]
    if (asrIdx >= 0) {
      const match = validRecognized[asrIdx]
      const startTime = Math.max(0, Math.round(match.startTime * 1000) / 1000)
      const rawEnd = Number.isFinite(match.endTime) && match.endTime > startTime ? match.endTime : startTime + 0.36
      const endTime = Math.round(Math.min(durationSec > 0 ? durationSec : rawEnd, rawEnd) * 1000) / 1000
      const sim = tokenSimilarity(out[k].text, match.text)
      out[k].startTime = startTime
      out[k].endTime = Math.max(endTime, startTime + 0.12)
      out[k].confidence = Math.round(Math.min(1, (match.confidence ?? 0.85) * sim) * 100) / 100
      alignedCount++
    }
  }

  if (alignedCount === 0) {
    return { words: out, alignedCount: 0 }
  }

  // Interpolate only unmatched words strictly between verified anchor timestamps
  let prevAnchor = -1
  for (let k = 0; k <= m; k++) {
    const isAnchor = k < m && matchedAsrIndex[k] >= 0
    if (!isAnchor && k < m) continue

    const gapCount = k - prevAnchor - 1
    if (gapCount > 0) {
      const spanStart = prevAnchor >= 0 ? out[prevAnchor].endTime : Math.max(0, (out[k]?.startTime ?? 0.4) - gapCount * 0.42)
      const spanEnd =
        k < m
          ? out[k].startTime
          : Math.min(durationSec > 0 ? durationSec : spanStart + gapCount * 0.45, spanStart + gapCount * 0.45)
      const safeSpan = Math.max(spanEnd - spanStart, gapCount * 0.14)
      const step = safeSpan / gapCount

      for (let g = 0; g < gapCount; g++) {
        const idx = prevAnchor + 1 + g
        const start = Math.round((spanStart + g * step) * 1000) / 1000
        const end = Math.round(Math.max(start + 0.12, spanStart + (g + 1) * step) * 1000) / 1000
        out[idx].startTime = start
        out[idx].endTime = end
        out[idx].confidence = 0.35
      }
    }
    prevAnchor = k
  }

  // Guarantee strict non-decreasing chronological order
  for (let k = 1; k < out.length; k++) {
    if (out[k].startTime < out[k - 1].startTime) {
      out[k].startTime = out[k - 1].startTime
    }
    if (out[k].endTime <= out[k].startTime) {
      out[k].endTime = Math.round((out[k].startTime + 0.15) * 1000) / 1000
    }
  }

  return { words: out, alignedCount }
}

async function runBrowserWhisper(pcm16k: Float32Array): Promise<RecognizedSpeechWord[]> {
  // Dynamic external runtime import keeps Next.js production builds clean without bundling native onnxruntime-node
  const dynamicImport = new Function('u', 'return import(u)') as (url: string) => Promise<{
    pipeline: (task: string, model: string, options?: Record<string, unknown>) => Promise<
      (audio: Float32Array, config?: Record<string, unknown>) => Promise<{
        chunks?: { text?: string; timestamp?: [number | null, number | null] }[]
      }>
    >
    env?: { allowLocalModels?: boolean }
  }>

  if (!cachedTranscriberPromise) {
    cachedTranscriberPromise = (async () => {
      const mod = await dynamicImport(TRANSFORMERS_CDN)
      if (mod.env) mod.env.allowLocalModels = false
      return mod.pipeline('automatic-speech-recognition', 'Xenova/whisper-tiny.en')
    })().catch((err) => {
      cachedTranscriberPromise = null
      throw err
    })
  }

  const transcriber = (await cachedTranscriberPromise) as (
    audio: Float32Array,
    config?: Record<string, unknown>,
  ) => Promise<{ chunks?: { text?: string; timestamp?: [number | null, number | null] }[] }>

  const output = await transcriber(pcm16k, {
    return_timestamps: 'word',
    chunk_length_s: 30,
    stride_length_s: 5,
  })

  const recognized: RecognizedSpeechWord[] = []
  for (const chunk of output.chunks ?? []) {
    const text = (chunk.text ?? '').trim()
    const startTime = chunk.timestamp?.[0]
    const endTime = chunk.timestamp?.[1]
    if (!text || typeof startTime !== 'number' || !Number.isFinite(startTime)) continue
    recognized.push({
      text,
      startTime,
      endTime: typeof endTime === 'number' && Number.isFinite(endTime) && endTime > startTime ? endTime : startTime + 0.35,
      confidence: 0.85,
    })
  }
  return recognized
}

/**
 * Method A — Accurate Alignment:
 * Runs optional self-hosted local alignment service or browser-local Whisper
 * (zero paid APIs or secret keys), then forced-aligns against user lyrics.
 */
export async function runInternalAlignment(input: {
  file: File
  lyricsText: string
  onProgress?: (progress: AlignmentProgress) => void
}): Promise<InternalAlignmentResult> {
  const baseWords = parsePlainLyrics(input.lyricsText)
  if (baseWords.length === 0) {
    return {
      timingMethod: 'manual-timing',
      status: 'error',
      words: [],
      alignedCount: 0,
      durationSec: 0,
      provider: 'none',
      error: 'Enter at least one lyric word before running alignment.',
    }
  }

  input.onProgress?.({ stage: 'preprocessing', message: 'Decoding audio into 16 kHz mono waveform...' })
  let pcm16k: Float32Array
  let durationSec: number
  try {
    const preprocessed = await preprocessAudioTo16kMono(input.file)
    pcm16k = preprocessed.pcm16k
    durationSec = preprocessed.durationSec
  } catch (error) {
    return {
      timingMethod: 'manual-timing',
      status: 'error',
      words: baseWords,
      alignedCount: 0,
      durationSec: 0,
      provider: 'none',
      error: error instanceof Error ? error.message : 'Could not decode this audio file.',
    }
  }

  input.onProgress?.({ stage: 'aligning', message: 'Running local speech recognition & forced word alignment...' })

  // 1. Try optional local self-hosted alignment backend (zero paid keys)
  try {
    const form = new FormData()
    form.append('audio', input.file)
    form.append('lyrics', input.lyricsText)
    form.append('duration', String(durationSec))
    const res = await fetch('/api/lyrics/align', { method: 'POST', body: form })
    if (res.ok) {
      const data = (await res.json()) as { available?: boolean; provider?: string; words?: RecognizedSpeechWord[] }
      if (data.available && Array.isArray(data.words) && data.words.length > 0) {
        const forced = forcedAlignTranscriptToLyrics(data.words, input.lyricsText, durationSec)
        if (forced.alignedCount > 0) {
          return {
            timingMethod: 'accurate-alignment',
            status: 'aligned',
            words: forced.words,
            alignedCount: forced.alignedCount,
            durationSec,
            provider: data.provider || 'local-aligner',
          }
        }
      }
    }
  } catch {
    // Fall through cleanly to browser-local Whisper
  }

  // 2. Try browser-local Whisper (Xenova/whisper-tiny.en) with word timestamps
  try {
    const recognized = await runBrowserWhisper(pcm16k)
    const forced = forcedAlignTranscriptToLyrics(recognized, input.lyricsText, durationSec)
    if (forced.alignedCount > 0) {
      return {
        timingMethod: 'accurate-alignment',
        status: 'aligned',
        words: forced.words,
        alignedCount: forced.alignedCount,
        durationSec,
        provider: 'local-whisper-browser',
      }
    }
    return {
      timingMethod: 'manual-timing',
      status: 'unavailable',
      words: baseWords,
      alignedCount: 0,
      durationSec,
      provider: 'local-whisper-browser',
      error:
        'Local speech recognition could not match clear sung words in this recording. Use Method B (Manual Timing) to tap exact word timings.',
    }
  } catch (error) {
    return {
      timingMethod: 'manual-timing',
      status: 'unavailable',
      words: baseWords,
      alignedCount: 0,
      durationSec,
      provider: 'local-whisper-browser',
      error:
        error instanceof Error
          ? `Local speech alignment unavailable (${error.message}). Use Method B (Manual Timing) below.`
          : 'Local speech alignment is unavailable in this environment. Use Method B (Manual Timing) below.',
    }
  }
}

/**
 * Helper for Method B (Manual Timing Editor):
 * Detects vocal-energy active regions from the decoded audio waveform to place
 * editable draft word slots for manual review — explicitly labeled as manual draft,
 * never claimed as accurate automatic word transcription.
 */
export function generateVocalEnergyDraftWords(
  pcm16k: Float32Array,
  durationSec: number,
  lyricsText: string,
): WordTimingEntry[] {
  const words = parsePlainLyrics(lyricsText)
  if (words.length === 0 || durationSec <= 0) return words

  const frameSize = 800 // 50ms at 16kHz
  const frameCount = Math.max(1, Math.floor(pcm16k.length / frameSize))
  const energies = new Float32Array(frameCount)
  let maxEnergy = 0

  for (let f = 0; f < frameCount; f++) {
    let sum = 0
    const start = f * frameSize
    for (let s = 0; s < frameSize; s++) {
      const sample = pcm16k[start + s]
      sum += sample * sample
    }
    const rms = Math.sqrt(sum / frameSize)
    energies[f] = rms
    if (rms > maxEnergy) maxEnergy = rms
  }

  const threshold = maxEnergy * 0.14
  const activeSeconds: number[] = []
  for (let f = 0; f < frameCount; f++) {
    if (energies[f] >= threshold) {
      activeSeconds.push((f * frameSize) / TARGET_SAMPLE_RATE)
    }
  }

  const vocalStart = activeSeconds.length > 0 ? activeSeconds[0] : Math.min(1.5, durationSec * 0.08)
  const vocalEnd =
    activeSeconds.length > 0 ? activeSeconds[activeSeconds.length - 1] : Math.max(vocalStart + 1, durationSec * 0.92)
  const usableSpan = Math.max(vocalEnd - vocalStart, words.length * 0.25)

  // Weight draft placement by cumulative audio energy across [vocalStart, vocalEnd]
  const startFrame = Math.floor((vocalStart * TARGET_SAMPLE_RATE) / frameSize)
  const endFrame = Math.min(frameCount - 1, Math.ceil((vocalEnd * TARGET_SAMPLE_RATE) / frameSize))
  const cdf = new Float32Array(endFrame - startFrame + 2)
  for (let f = startFrame; f <= endFrame; f++) {
    const idx = f - startFrame
    const weight = Math.max(energies[f], maxEnergy * 0.08)
    cdf[idx + 1] = cdf[idx] + weight
  }
  const totalWeight = cdf[cdf.length - 1] || 1

  const charWeights = words.map((w) => Math.max(w.text.length, 2))
  const totalChars = charWeights.reduce((acc, v) => acc + v, 0) || 1
  let charAcc = 0

  const timeAtWeightFraction = (frac: number) => {
    const target = frac * totalWeight
    let lo = 0
    let hi = cdf.length - 1
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (cdf[mid] < target) lo = mid + 1
      else hi = mid
    }
    return vocalStart + (lo / Math.max(1, cdf.length - 1)) * usableSpan
  }

  return words.map((word, idx) => {
    const startFrac = charAcc / totalChars
    charAcc += charWeights[idx]
    const endFrac = charAcc / totalChars
    const startTime = Math.round(timeAtWeightFraction(startFrac) * 100) / 100
    const endTime = Math.round(Math.max(startTime + 0.18, timeAtWeightFraction(endFrac)) * 100) / 100
    return {
      ...word,
      startTime,
      endTime,
      confidence: 0.25,
    }
  })
}

/**
 * Converts aligned or manually timed `WordTimingEntry[]` into a synchronized `Song`
 * for `WordStarEngine` and `ConstellationConnectionEngine`.
 */
export function buildSongFromTimedWords(input: {
  id: string
  title: string
  artist: string
  durationSec: number | null
  words: WordTimingEntry[]
  timingMethod: TimingMethod
  alignmentStatus: AlignmentStatus
}): Song {
  const validWords = input.words
    .filter((w) => w.text.trim() && Number.isFinite(w.startTime) && w.startTime >= 0)
    .map((w) => ({
      ...w,
      endTime: Number.isFinite(w.endTime) && w.endTime > w.startTime ? w.endTime : w.startTime + 0.35,
    }))
    .sort((a, b) => a.startTime - b.startTime || a.id - b.id)

  const lineGroups = new Map<number, WordTimingEntry[]>()
  for (const word of validWords) {
    const key = Math.max(1, Math.floor(word.lineId || 1))
    const group = lineGroups.get(key)
    if (group) group.push(word)
    else lineGroups.set(key, [word])
  }

  const sortedLineIds = [...lineGroups.keys()].sort((a, b) => a - b)
  const lines: LyricLine[] = []
  const words: WordRecord[] = []

  sortedLineIds.forEach((lineId, lineIndex) => {
    const group = lineGroups.get(lineId) ?? []
    if (group.length === 0) return

    const lineStart = group[0].startTime
    const lineEnd = Math.max(group[group.length - 1].endTime, lineStart + 0.1)
    lines.push({
      text: group.map((w) => w.text).join(' '),
      start: lineStart,
      end: lineEnd,
    })

    for (const entry of group) {
      words.push({
        index: words.length,
        lineIndex,
        text: entry.text,
        start: entry.startTime,
        end: entry.endTime,
        confidence: entry.confidence,
      })
    }
  })

  const lastEnd = words.length > 0 ? words[words.length - 1].end : 0
  const resolvedDuration =
    input.durationSec && input.durationSec > 0 ? Math.max(input.durationSec, lastEnd) : lastEnd > 0 ? lastEnd : null

  return {
    id: input.id,
    title: input.title.trim() || 'Untitled track',
    artist: input.artist.trim(),
    origin: 'audio',
    timing: input.timingMethod === 'manual-timing' && validWords.some((w) => w.confidence < 0.5) ? 'estimated' : 'authored',
    timingMethod: input.timingMethod,
    alignmentStatus: input.alignmentStatus,
    timestampType: 'word',
    failedWordCount: Math.max(0, input.words.length - validWords.length),
    durationSec: resolvedDuration,
    lines,
    words,
  }
}

export const internalLyricAlignmentEngine = {
  parsePlainLyrics,
  preprocessAudioTo16kMono,
  forcedAlignTranscriptToLyrics,
  runInternalAlignment,
  generateVocalEnergyDraftWords,
  buildSongFromTimedWords,
}
