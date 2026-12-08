import type { ConstellationMode, LyricLine, Song, SongSection, WordRecord } from '@/lib/lyricverse/types'
import type { LyricAcquisitionStatus, LyricMatchCandidate } from '@/src/services/lyrics/lyricProvider'

export interface LyricWord {
  id: number
  text: string
  startTime: number
  endTime: number
  lineId: number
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
  activeKind: 'demo' | 'audio' | 'youtube' | null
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
  acquisitionStatus: LyricAcquisitionStatus
  acquisitionMessage: string
  providerName: string
  timestampType: 'word' | 'line' | 'none'
  retrievedWordCount: number
  failedWordCount: number
  syncOffsetMs: number
  candidates: LyricMatchCandidate[]
}

export interface EngineSongContext {
  song: Song
  words: LyricWord[]
  lines: LyricLine[]
  sections: SongSection[]
  mode: ConstellationMode
}

export type { ConstellationMode, LyricLine, Song, SongSection, WordRecord }
