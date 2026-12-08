import type { PlaybackSource } from '@/lib/lyricverse/playback/types'
import {
  statusMessageFor,
  type LyricAcquisitionStatus,
  type LyricMatchCandidate,
} from '@/src/services/lyrics/lyricProvider'
import { lyricEngine } from './LyricEngine'
import type { ConstellationMode, LyricWord, Song, SynchronizerSnapshot } from './types'

type SnapshotListener = (snapshot: SynchronizerSnapshot) => void

export class LyricTimelineSynchronizer {
  private source: PlaybackSource | null = null
  private song: Song = lyricEngine.getSong()
  private rafId: number | null = null
  private playbackRate = 1
  private syncOffsetMs = 0
  private lastError: string | null = null
  private pending = false
  private ended = false
  private acquisitionStatus: LyricAcquisitionStatus = 'IDLE'
  private acquisitionMessage = ''
  private providerName = 'none'
  private failedWordCount = 0
  private candidates: LyricMatchCandidate[] = []
  private listeners = new Set<SnapshotListener>()
  private lastSnapshotKey = ''
  private cachedSnapshot: SynchronizerSnapshot = this.buildSnapshot(0)

  attach(
    source: PlaybackSource | null,
    song: Song,
    meta?: {
      acquisitionStatus?: LyricAcquisitionStatus
      acquisitionMessage?: string
      providerName?: string
      failedWordCount?: number
      candidates?: LyricMatchCandidate[]
    },
  ) {
    this.source = source
    this.song = song
    this.lastError = null
    this.pending = false
    this.ended = false

    const inferredStatus: LyricAcquisitionStatus =
      meta?.acquisitionStatus ??
      (song.words.length === 0
        ? source
          ? 'NO_LYRICS'
          : 'IDLE'
        : song.timestampType === 'line'
          ? 'LINE_TIMING_ONLY'
          : 'WORD_TIMING_AVAILABLE')

    this.acquisitionStatus = inferredStatus
    this.acquisitionMessage = meta?.acquisitionMessage ?? statusMessageFor(inferredStatus)
    this.providerName =
      meta?.providerName ?? (song.origin === 'demo' ? 'lyricverse-demo' : song.origin === 'lrc' ? 'lrc' : 'none')
    this.failedWordCount = meta?.failedWordCount ?? song.failedWordCount ?? 0
    this.candidates = meta?.candidates ?? []

    lyricEngine.setSong(song)
    this.syncNow(true)
    this.startLoop()
  }

  setAcquisitionState(state: {
    status: LyricAcquisitionStatus
    message?: string
    providerName?: string
    failedWordCount?: number
    candidates?: LyricMatchCandidate[]
  }) {
    this.acquisitionStatus = state.status
    this.acquisitionMessage = state.message ?? statusMessageFor(state.status)
    if (state.providerName !== undefined) this.providerName = state.providerName
    if (state.failedWordCount !== undefined) this.failedWordCount = state.failedWordCount
    if (state.candidates !== undefined) this.candidates = state.candidates
    this.syncNow(true)
  }

  setMode(mode: ConstellationMode) {
    lyricEngine.setMode(mode)
    this.syncNow(true)
  }

  setPending(pending: boolean) {
    this.pending = pending
    this.syncNow(true)
  }

  setError(error: string | null) {
    this.lastError = error
    this.syncNow(true)
  }

  setEnded(ended: boolean) {
    this.ended = ended
    this.syncNow(true)
  }

  setPlaybackRate(rate: number) {
    const clamped = Math.min(Math.max(rate, 0.5), 2)
    this.playbackRate = clamped
    this.source?.setPlaybackRate?.(clamped)
    this.syncNow(true)
  }

  getPlaybackRate(): number {
    return this.playbackRate
  }

  setSyncOffsetMs(offsetMs: number) {
    this.syncOffsetMs = Math.round(Math.min(Math.max(offsetMs, -5000), 5000))
    this.syncNow(true)
  }

  getSyncOffsetMs(): number {
    return this.syncOffsetMs
  }

  getSource(): PlaybackSource | null {
    return this.source
  }

  /** High-precision audio clock (with sync offset) read directly by the 3D render loop every frame. */
  getTime(): number {
    const duration = this.source?.duration() ?? this.song.durationSec ?? null
    const raw = (this.source?.getTime() ?? 0) + this.syncOffsetMs / 1000
    return duration !== null ? Math.min(Math.max(raw, 0), duration) : Math.max(raw, 0)
  }

  getActiveLyrics(currentTime = this.getTime()): LyricWord[] {
    return lyricEngine.getActiveLyrics(currentTime)
  }

  isPlaying(): boolean {
    return this.source?.isPlaying() ?? false
  }

  getSnapshot(): SynchronizerSnapshot {
    return this.cachedSnapshot
  }

  subscribe(listener: SnapshotListener): () => void {
    this.listeners.add(listener)
    listener(this.cachedSnapshot)
    return () => {
      this.listeners.delete(listener)
    }
  }

  /** Immediately recalculates timeline state (e.g., on seek, pause, resume, track swap, mode change). */
  syncNow(forceEmit = false) {
    const time = this.getTime()
    const next = this.buildSnapshot(time)
    const quantizedTime = Math.floor(next.currentTime * 10)
    const key = [
      next.status,
      next.mode,
      next.lineCount,
      next.activeTrackId,
      next.currentWordIndex,
      next.nextWordIndex,
      next.activeLineIndex,
      next.renderedStarCount,
      next.connectionCount,
      quantizedTime,
      next.playbackRate,
      next.syncOffsetMs,
      next.acquisitionStatus,
      next.providerName,
      next.timestampType,
      next.failedWordCount,
      next.candidates.length,
      next.error ?? '',
    ].join('|')

    this.cachedSnapshot = next
    if (forceEmit || key !== this.lastSnapshotKey) {
      this.lastSnapshotKey = key
      for (const listener of this.listeners) {
        listener(next)
      }
    }
  }

  destroy() {
    this.stopLoop()
    this.source = null
  }

  private startLoop() {
    if (this.rafId !== null || typeof window === 'undefined') return
    const tick = () => {
      this.syncNow(false)
      this.rafId = window.requestAnimationFrame(tick)
    }
    this.rafId = window.requestAnimationFrame(tick)
  }

  private stopLoop() {
    if (this.rafId === null || typeof window === 'undefined') return
    window.cancelAnimationFrame(this.rafId)
    this.rafId = null
  }

  private currentStatus(time: number, duration: number | null): SynchronizerSnapshot['status'] {
    if (this.lastError) return 'error'
    if (this.pending) return 'loading'
    if (!this.source) return 'idle'
    if (this.source.isPlaying()) return 'playing'
    if (this.ended || (duration !== null && duration > 0 && time >= duration - 0.05)) return 'ended'
    return 'paused'
  }

  private buildSnapshot(time: number): SynchronizerSnapshot {
    const duration = this.source?.duration() ?? this.song.durationSec ?? null
    const evaluation = lyricEngine.evaluateAt(time)
    const status = this.currentStatus(time, duration)
    const currentWord = lyricEngine.getWord(evaluation.currentWordIndex)
    const nextWord = lyricEngine.getWord(evaluation.nextWordIndex)
    const timestampType =
      this.song.words.length === 0 ? 'none' : this.song.timestampType === 'line' ? 'line' : 'word'

    return {
      isPlaying: status === 'playing',
      status,
      mode: lyricEngine.getMode(),
      lineCount: this.song.lines.length,
      currentTime: Math.round(time * 100) / 100,
      duration,
      playbackRate: this.playbackRate,
      currentWordIndex: evaluation.currentWordIndex,
      nextWordIndex: evaluation.nextWordIndex,
      activeTrackId: this.song.id,
      activeTrackTitle: this.source?.title || this.song.title,
      activeTrackArtist: this.song.artist || '',
      activeKind: this.source?.kind ?? null,
      error: this.lastError,
      activeLineIndex: evaluation.activeLineIndex,
      currentWord,
      nextWord,
      activeWords: evaluation.activeWords,
      renderedStarCount: evaluation.renderedStarCount,
      connectionCount: evaluation.connectionCount,
      acquisitionStatus: this.acquisitionStatus,
      acquisitionMessage: this.acquisitionMessage,
      providerName: this.providerName,
      timestampType,
      retrievedWordCount: this.song.words.length,
      failedWordCount: Math.max(this.failedWordCount, evaluation.failedWordCount),
      syncOffsetMs: this.syncOffsetMs,
      candidates: this.candidates,
    }
  }
}

export const lyricTimelineSynchronizer = new LyricTimelineSynchronizer()
