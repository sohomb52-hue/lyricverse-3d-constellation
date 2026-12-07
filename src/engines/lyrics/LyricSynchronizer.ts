import type { PlaybackSource } from '@/lib/lyricverse/playback/types'
import { lyricEngine } from './LyricEngine'
import type { ConstellationMode, Song, SynchronizerSnapshot } from './types'

type SnapshotListener = (snapshot: SynchronizerSnapshot) => void

export class LyricSynchronizer {
  private source: PlaybackSource | null = null
  private song: Song = lyricEngine.getSong()
  private rafId: number | null = null
  private playbackRate = 1
  private lastError: string | null = null
  private pending = false
  private ended = false
  private listeners = new Set<SnapshotListener>()
  private lastSnapshotKey = ''
  private cachedSnapshot: SynchronizerSnapshot = this.buildSnapshot(0)

  attach(source: PlaybackSource | null, song: Song) {
    this.source = source
    this.song = song
    this.lastError = null
    this.pending = false
    this.ended = false
    lyricEngine.setSong(song)
    this.syncNow(true)
    this.startLoop()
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

  getSource(): PlaybackSource | null {
    return this.source
  }

  /** High-precision audio clock read directly by the 3D render loop every frame. */
  getTime(): number {
    const duration = this.source?.duration() ?? this.song.durationSec ?? null
    const raw = this.source?.getTime() ?? 0
    return duration !== null ? Math.min(Math.max(raw, 0), duration) : Math.max(raw, 0)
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

  /** Immediately recalculates timeline state (e.g., on seek, pause, resume, track swap). */
  syncNow(forceEmit = false) {
    const time = this.getTime()
    const next = this.buildSnapshot(time)
    const quantizedTime = Math.floor(next.currentTime * 10)
    const key = `${next.status}|${next.activeTrackId}|${next.currentWordIndex}|${next.nextWordIndex}|${next.activeLineIndex}|${next.renderedStarCount}|${next.connectionCount}|${quantizedTime}|${next.playbackRate}|${next.error ?? ''}`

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

    return {
      isPlaying: status === 'playing',
      status,
      currentTime: Math.round(time * 100) / 100,
      duration,
      playbackRate: this.playbackRate,
      currentWordIndex: evaluation.currentWordIndex,
      nextWordIndex: evaluation.nextWordIndex,
      activeTrackId: this.song.id,
      activeTrackTitle: this.source?.title || this.song.title,
      activeKind: this.source?.kind ?? null,
      error: this.lastError,
      activeLineIndex: evaluation.activeLineIndex,
      currentWord,
      nextWord,
      renderedStarCount: evaluation.renderedStarCount,
      connectionCount: evaluation.connectionCount,
    }
  }
}

export const lyricSynchronizer = new LyricSynchronizer()
