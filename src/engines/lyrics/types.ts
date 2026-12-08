import type {
  AlignmentStatus,
  ConstellationMode,
  LyricLine,
  Song,
  SongSection,
  TimingMethod,
  WordRecord,
  WordTimingEntry,
} from '@/lib/lyricverse/types'

export interface LyricWord {
  id: number
  text: string
  startTime: number
  endTime: number
  lineId: number
  confidence: number
  position: [number, number, number]
  opacity: number
  glow: number
  particleSize: number
}

export interface PlaybackTimelineState {
  isPlaying: boolean
  status: 'idle' | 'loading' | 'playing' | 'paused' | 'ended' | 'error'
  currentTime: number
  duration: number | null
  playbackRate: number
  currentWordIndex: number
  activeTrackId: string
  activeTrackTitle: string
  activeTrackArtist: string
  activeKind: 'demo' | 'audio' | null
  error: string | null
}

export interface SynchronizerSnapshot extends PlaybackTimelineState {
  mode: ConstellationMode
  lineCount: number
  activeLineIndex: number
  nextWordIndex: number
  currentWord: LyricWord | null
  nextWord: LyricWord | null
  activeWords: LyricWord[]
  renderedStarCount: number
  connectionCount: number
  timingMethod: TimingMethod
  alignmentStatus: AlignmentStatus
  alignmentMessage: string
  totalWordCount: number
  alignedWordCount: number
  failedWordCount: number
  syncOffsetMs: number
}

export interface EngineSongContext {
  song: Song
  words: LyricWord[]
  lines: LyricLine[]
  sections: SongSection[]
  mode: ConstellationMode
}

export type {
  AlignmentStatus,
  ConstellationMode,
  LyricLine,
  Song,
  SongSection,
  TimingMethod,
  WordRecord,
  WordTimingEntry,
}
