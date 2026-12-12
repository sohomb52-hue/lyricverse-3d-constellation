import type { LanguageDetectionResult } from '@/src/engines/lyrics/LyricsLanguageDetector'

export type ConstellationMode = 'sequential' | 'organic' | 'wave' | 'galaxy'

export type ThemeId =
  | 'deep-space'
  | 'nebula-dream'
  | 'golden-hour'
  | 'midnight'
  | 'cosmic-ocean'
  | 'supernova'

export type SectionKind = 'intro' | 'verse' | 'chorus' | 'bridge' | 'outro'

export type QualityTier = 'low' | 'balanced' | 'high'

export type QualitySetting = 'auto' | QualityTier

export type TimingQuality = 'authored' | 'estimated'

export type TimingMethod =
  | 'accurate-alignment'
  | 'manual-timing'
  | 'line-fallback'
  | 'demo-timing'
  | 'lrc-word'
  | 'lrc-line'

export type DiscoveryState = 'WORD_TIMING' | 'LINE_TIMING' | 'NO_TRANSCRIPT'

export type AlignmentStatus =
  | 'idle'
  | 'discovering'
  | 'preprocessing'
  | 'aligning'
  | 'aligned'
  | 'line-fallback'
  | 'manual-ready'
  | 'unavailable'
  | 'error'

export interface YouTubeVideoMetadata {
  videoId: string
  canonicalUrl: string
  title: string
  artist: string
  channelTitle: string
  thumbnailUrl: string
  durationSec: number | null
  embeddable: boolean
  availabilityError?: {
    code: 'QUOTA_EXCEEDED' | 'UNAVAILABLE' | 'EMBED_DISABLED' | 'AGE_RESTRICTED' | 'REGION_BLOCKED'
    message: string
  }
}

export interface LyricLine {
  text: string
  start: number
  end: number
  burst?: boolean
}

export interface SongSection {
  kind: SectionKind
  start: number
  end: number
}

export interface WordRecord {
  index: number
  lineIndex: number
  text: string
  start: number
  end: number
  confidence?: number
}

/** Canonical word timing object exposed by alignment, discovery, and timing editors. */
export interface WordTimingEntry {
  id: number
  text: string
  startTime: number
  endTime: number
  lineId: number
  confidence: number
}

export interface Song {
  id: string
  title: string
  artist: string
  origin: 'demo' | 'audio' | 'youtube' | 'lrc' | 'none'
  timing: TimingQuality
  timingMethod?: TimingMethod
  alignmentStatus?: AlignmentStatus
  discoveryState?: DiscoveryState
  timestampType?: 'word' | 'line'
  failedWordCount?: number
  durationSec: number | null
  thumbnailUrl?: string
  youtubeVideo?: YouTubeVideoMetadata
  languageDetection?: LanguageDetectionResult
  lines: LyricLine[]
  words: WordRecord[]
  /** Present only when the lyric source annotates song sections. */
  sections?: SongSection[]
}

export interface EffectSettings {
  nebula: boolean
  shootingStars: boolean
  supernova: boolean
  aurora: boolean
  gravity: boolean
  floatingObjects: boolean
}
