import type { ConstellationMode, LyricLine, Song, SongSection, WordRecord } from '@/lib/lyricverse/types'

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
  activeKind: 'demo' | 'audio' | null
  error: string | null
}

export interface SynchronizerSnapshot extends PlaybackTimelineState {
  activeLineIndex: number
  nextWordIndex: number
  currentWord: LyricWord | null
  nextWord: LyricWord | null
  renderedStarCount: number
  connectionCount: number
}

export interface EngineSongContext {
  song: Song
  words: LyricWord[]
  lines: LyricLine[]
  sections: SongSection[]
  mode: ConstellationMode
}

export type { ConstellationMode, LyricLine, Song, SongSection, WordRecord }
