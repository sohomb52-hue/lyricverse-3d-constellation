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

export type TimingMethod = 'accurate-alignment' | 'manual-timing' | 'demo-timing'

export type AlignmentStatus =
  | 'idle'
  | 'preprocessing'
  | 'aligning'
  | 'aligned'
  | 'manual-ready'
  | 'unavailable'
  | 'error'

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

/** Canonical word timing object (1-based id & lineId) exposed by alignment & timing editors. */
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
  origin: 'demo' | 'audio' | 'none'
  timing: TimingQuality
  timingMethod?: TimingMethod
  alignmentStatus?: AlignmentStatus
  timestampType?: 'word' | 'line'
  failedWordCount?: number
  durationSec: number | null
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
