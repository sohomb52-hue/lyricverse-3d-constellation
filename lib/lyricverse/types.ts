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
}

export interface Song {
  id: string
  title: string
  artist: string
  origin: 'demo' | 'lrc' | 'youtube' | 'none'
  timing: TimingQuality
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
