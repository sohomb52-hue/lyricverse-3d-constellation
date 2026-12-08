import {
  buildSongFromTimedWords,
  forcedAlignTranscriptToLyrics,
  type RecognizedSpeechWord,
} from './InternalLyricAlignmentEngine'
import type {
  AlignmentStatus,
  DiscoveryState,
  LyricLine,
  Song,
  TimingMethod,
  WordRecord,
  WordTimingEntry,
  YouTubeVideoMetadata,
} from './types'
import type { DiscoveredLineCue, DiscoveredWordCue, YouTubeDiscoveryResult } from './YouTubeLyricDiscoveryEngine'

export interface AutomaticAlignmentOutput {
  discoveryState: DiscoveryState
  timingMethod: TimingMethod
  alignmentStatus: AlignmentStatus
  alignmentMessage: string
  words: WordTimingEntry[]
  song: Song
}

/**
 * AutomaticLyricAlignmentEngine converts authorised transcript/lyric cues into
 * timestamped words or an explicit lower-precision line constellation.
 *
 * Strictly enforces:
 * - State A (WORD_TIMING): Verified word-level timestamps (`id, text, startTime, endTime, confidence`)
 * - State B (LINE_TIMING): Phrase-level line stars clearly labeled lower-precision (NEVER evenly subdividing lines into fake word timing)
 * - State C (NO_TRANSCRIPT): Honest empty state keeping YouTube playback active
 */
export class AutomaticLyricAlignmentEngine {
  /**
   * Builds a synchronized `Song` from a `YouTubeDiscoveryResult`.
   */
  fromDiscovery(discovery: YouTubeDiscoveryResult): AutomaticAlignmentOutput {
    const video = discovery.video
    const songId = video ? `yt-${video.videoId}` : 'yt-unknown'
    const title = video?.title ?? 'YouTube Video'
    const artist = video?.artist ?? video?.channelTitle ?? ''
    const durationSec = video?.durationSec ?? null

    // STATE A — FULL WORD TIMING AVAILABLE
    if (discovery.discoveryState === 'WORD_TIMING' && discovery.wordCues.length > 0) {
      const normalizedWords = normalizeWordCues(discovery.wordCues)
      const built = buildSongFromTimedWords({
        id: songId,
        title,
        artist,
        durationSec,
        words: normalizedWords,
        timingMethod: 'accurate-alignment',
        alignmentStatus: 'aligned',
      })
      const song: Song = {
        ...built,
        origin: 'youtube',
        discoveryState: 'WORD_TIMING',
        timestampType: 'word',
        youtubeVideo: video ?? undefined,
      }
      return {
        discoveryState: 'WORD_TIMING',
        timingMethod: 'accurate-alignment',
        alignmentStatus: 'aligned',
        alignmentMessage: discovery.message,
        words: normalizedWords,
        song,
      }
    }

    // STATE B — LINE TIMING ONLY (explicitly labelled lower-precision phrase constellation)
    if (discovery.discoveryState === 'LINE_TIMING' && discovery.lineCues.length > 0) {
      const song = buildLineFallbackSong({
        id: songId,
        title,
        artist,
        durationSec,
        lineCues: discovery.lineCues,
        video: video ?? undefined,
      })
      const lineAsEntries: WordTimingEntry[] = discovery.lineCues.map((l, idx) => ({
        id: idx + 1,
        text: l.text,
        startTime: l.startTime,
        endTime: l.endTime,
        lineId: idx + 1,
        confidence: l.confidence,
      }))
      return {
        discoveryState: 'LINE_TIMING',
        timingMethod: 'line-fallback',
        alignmentStatus: 'line-fallback',
        alignmentMessage: discovery.message,
        words: lineAsEntries,
        song,
      }
    }

    // STATE C — NO AUTHORISED TRANSCRIPT AVAILABLE
    const emptySong: Song = {
      id: songId,
      title,
      artist,
      origin: 'youtube',
      timing: 'authored',
      timingMethod: 'accurate-alignment',
      alignmentStatus: 'unavailable',
      discoveryState: 'NO_TRANSCRIPT',
      durationSec,
      youtubeVideo: video ?? undefined,
      lines: [],
      words: [],
    }
    return {
      discoveryState: 'NO_TRANSCRIPT',
      timingMethod: 'accurate-alignment',
      alignmentStatus: 'unavailable',
      alignmentMessage: discovery.message,
      words: [],
      song: emptySong,
    }
  }

  /**
   * Forced-aligns recognised speech words onto a transcript when authorised local audio + text exist.
   */
  alignAuthorisedTranscriptWithAudio(input: {
    recognizedWords: RecognizedSpeechWord[]
    transcriptText: string
    durationSec: number
  }): { words: WordTimingEntry[]; alignedCount: number } {
    return forcedAlignTranscriptToLyrics(
      input.recognizedWords,
      input.transcriptText,
      input.durationSec,
    )
  }
}

function normalizeWordCues(cues: DiscoveredWordCue[]): WordTimingEntry[] {
  const out: WordTimingEntry[] = []
  const sorted = [...cues]
    .filter((c) => c.text.trim() && Number.isFinite(c.startTime) && c.startTime >= 0)
    .sort((a, b) => a.startTime - b.startTime || a.id - b.id)

  for (const cue of sorted) {
    const prev = out[out.length - 1]
    const startTime = prev ? Math.max(cue.startTime, prev.startTime) : cue.startTime
    const rawEnd = Number.isFinite(cue.endTime) && cue.endTime > startTime ? cue.endTime : startTime + 0.32
    out.push({
      id: out.length + 1,
      text: cue.text.trim(),
      startTime: Math.round(startTime * 1000) / 1000,
      endTime: Math.round(Math.max(rawEnd, startTime + 0.08) * 1000) / 1000,
      lineId: Math.max(1, cue.lineId || 1),
      confidence: Math.round(Math.min(1, Math.max(0.1, cue.confidence ?? 0.9)) * 100) / 100,
    })
  }
  return out
}

function buildLineFallbackSong(input: {
  id: string
  title: string
  artist: string
  durationSec: number | null
  lineCues: DiscoveredLineCue[]
  video?: YouTubeVideoMetadata
}): Song {
  const sorted = [...input.lineCues]
    .filter((l) => l.text.trim() && Number.isFinite(l.startTime) && l.startTime >= 0)
    .sort((a, b) => a.startTime - b.startTime)

  const lines: LyricLine[] = []
  const words: WordRecord[] = []

  sorted.forEach((cue, idx) => {
    const start = Math.max(0, Math.round(cue.startTime * 1000) / 1000)
    const end = Math.max(start + 0.25, Math.round(cue.endTime * 1000) / 1000)
    const compactText = cue.text.trim().length > 48 ? `${cue.text.trim().slice(0, 45).trimEnd()}…` : cue.text.trim()
    lines.push({ text: cue.text.trim(), start, end })
    // Represent each timed line as a single phrase star node (never split into fake equal words)
    words.push({
      index: idx,
      lineIndex: idx,
      text: compactText,
      start,
      end,
      confidence: cue.confidence ?? 0.7,
    })
  })

  const lastEnd = words.length > 0 ? words[words.length - 1].end : 0
  const durationSec =
    input.durationSec && input.durationSec > 0 ? Math.max(input.durationSec, lastEnd) : lastEnd || null

  return {
    id: input.id,
    title: input.title,
    artist: input.artist,
    origin: 'youtube',
    timing: 'estimated',
    timingMethod: 'line-fallback',
    alignmentStatus: 'line-fallback',
    discoveryState: 'LINE_TIMING',
    timestampType: 'line',
    failedWordCount: 0,
    durationSec,
    youtubeVideo: input.video,
    lines,
    words,
  }
}

export const automaticLyricAlignmentEngine = new AutomaticLyricAlignmentEngine()
