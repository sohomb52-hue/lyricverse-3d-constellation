import type { PlaybackSource } from '@/lib/lyricverse/playback/types'
import { lyricEngine } from './LyricEngine'
import type {
  AlignmentStatus,
  ConstellationMode,
  DiscoveryState,
  LyricWord,
  Song,
  SynchronizerSnapshot,
  TimingMethod,
  YouTubeVideoMetadata,
} from './types'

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
  private timingMethod: TimingMethod = 'demo-timing'
  private alignmentStatus: AlignmentStatus = 'idle'
  private discoveryState: DiscoveryState = 'NO_TRANSCRIPT'
  private alignmentMessage = ''
  private failedWordCount = 0
  private listeners = new Set<SnapshotListener>()
  private lastSnapshotKey = ''
  private cachedSnapshot: SynchronizerSnapshot = this.buildSnapshot(0)

  attach(
    source: PlaybackSource | null,
    song: Song,
    meta?: {
      timingMethod?: TimingMethod
      alignmentStatus?: AlignmentStatus
      discoveryState?: DiscoveryState
      alignmentMessage?: string
      failedWordCount?: number
    },
  ) {
    this.source = source
    this.song = song
    this.lastError = null
    this.pending = false
    this.ended = false

    this.timingMethod =
      meta?.timingMethod ??
      song.timingMethod ??
      (song.origin === 'demo' ? 'demo-timing' : 'manual-timing')

    this.alignmentStatus =
      meta?.alignmentStatus ??
      song.alignmentStatus ??
      (song.words.length > 0 ? 'aligned' : 'idle')

    this.discoveryState =
      meta?.discoveryState ??
      song.discoveryState ??
      (song.words.length === 0
        ? 'NO_TRANSCRIPT'
        : song.timestampType === 'line'
          ? 'LINE_TIMING'
          : 'WORD_TIMING')

    this.alignmentMessage =
      meta?.alignmentMessage ?? defaultAlignmentMessage(this.timingMethod, this.alignmentStatus)
    this.failedWordCount = meta?.failedWordCount ?? song.failedWordCount ?? 0

    lyricEngine.setSong(song)
    this.syncNow(true)
    this.installVisibilityListener()
    if (this.source || this.pending) {
      this.startLoop()
    } else {
      this.stopLoop()
    }
  }

  setAlignmentState(state: {
    timingMethod?: TimingMethod
    alignmentStatus: AlignmentStatus
    discoveryState?: DiscoveryState
    alignmentMessage?: string
    failedWordCount?: number
  }) {
    if (state.timingMethod) this.timingMethod = state.timingMethod
    if (state.discoveryState) this.discoveryState = state.discoveryState
    this.alignmentStatus = state.alignmentStatus
    this.alignmentMessage =
      state.alignmentMessage ?? defaultAlignmentMessage(this.timingMethod, state.alignmentStatus)
    if (state.failedWordCount !== undefined) this.failedWordCount = state.failedWordCount
    this.syncNow(true)
  }

  setMode(mode: ConstellationMode) {
    lyricEngine.setMode(mode)
    this.syncNow(true)
  }

  setPending(pending: boolean) {
    this.pending = pending
    if (pending) {
      this.installVisibilityListener()
      this.startLoop()
    } else if (!this.source) {
      this.stopLoop()
    }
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

  /** High-precision audio/YouTube clock (with sync offset) read directly every animation frame. */
  getTime(): number {
    const duration = this.source?.duration() ?? this.song.durationSec ?? null
    const sourceTime = this.source?.getTime() ?? 0
    const safeSourceTime = Number.isFinite(sourceTime) ? sourceTime : 0
    const raw = safeSourceTime + this.syncOffsetMs / 1000
    return duration !== null && Number.isFinite(duration)
      ? Math.min(Math.max(raw, 0), duration)
      : Math.max(raw, 0)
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

  /** Immediately recalculates timeline state (on seek, pause, resume, track swap, mode change). */
  syncNow(forceEmit = false) {
    const time = this.getTime()
    const next = this.buildSnapshot(time)
    const quantizedTime = Math.floor(next.currentTime * 5)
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
      next.timingMethod,
      next.alignmentStatus,
      next.discoveryState,
      next.timestampType,
      next.youtubeVideo?.videoId ?? '',
      next.totalWordCount,
      next.alignedWordCount,
      next.failedWordCount,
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

  private visibilityListenerInstalled = false

  private handleVisibilityChange = () => {
    if (typeof document === 'undefined') return
    if (document.hidden) {
      this.stopLoop()
    } else if (this.source || this.pending) {
      this.syncNow(true)
      this.startLoop()
    }
  }

  private installVisibilityListener() {
    if (this.visibilityListenerInstalled || typeof document === 'undefined') return
    this.visibilityListenerInstalled = true
    document.addEventListener('visibilitychange', this.handleVisibilityChange)
  }

  private removeVisibilityListener() {
    if (!this.visibilityListenerInstalled || typeof document === 'undefined') return
    this.visibilityListenerInstalled = false
    document.removeEventListener('visibilitychange', this.handleVisibilityChange)
  }

  destroy() {
    this.stopLoop()
    this.removeVisibilityListener()
    this.source = null
  }

  private startLoop() {
    if (this.rafId !== null || typeof window === 'undefined') return
    if (typeof document !== 'undefined' && document.hidden) return
    const tick = () => {
      this.syncNow(false)
      if (!this.source && !this.pending) {
        this.rafId = null
        return
      }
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
    const alignedWordCount = this.song.words.reduce(
      (acc, w) => acc + ((w.confidence ?? 1) >= 0.5 ? 1 : 0),
      0,
    )
    const timestampType: 'word' | 'line' | 'none' =
      this.song.words.length === 0 ? 'none' : this.song.timestampType ?? 'word'
    const youtubeVideo: YouTubeVideoMetadata | null = this.song.youtubeVideo ?? null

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
      timingMethod: this.timingMethod,
      alignmentStatus: this.alignmentStatus,
      discoveryState: this.discoveryState,
      timestampType,
      alignmentMessage: this.alignmentMessage,
      youtubeVideo,
      totalWordCount: this.song.words.length,
      alignedWordCount,
      failedWordCount: Math.max(this.failedWordCount, evaluation.failedWordCount),
      syncOffsetMs: this.syncOffsetMs,
    }
  }
}

function defaultAlignmentMessage(method: TimingMethod, status: AlignmentStatus): string {
  if (status === 'discovering') return 'Checking official YouTube metadata and authorised transcripts...'
  if (status === 'preprocessing') return 'Decoding audio waveform for local alignment...'
  if (status === 'aligning') return 'Aligning spoken lyrics onto audio timeline...'
  if (status === 'line-fallback' || method === 'line-fallback') {
    return 'Line Timing Only · Lower-precision phrase constellation (word timestamps unavailable).'
  }
  if (status === 'unavailable') {
    return "We couldn't find an authorised transcript for this video. Attach an LRC file or upload your own audio and LRC."
  }
  if (status === 'error') return 'Alignment encountered an error.'
  if (method === 'demo-timing') return 'Demo Timing · Pre-authored beat-locked word constellation.'
  if (method === 'lrc-word') return 'Enhanced LRC · Word-by-word timestamp constellation.'
  if (method === 'lrc-line') return 'Synced LRC · Line-timed lyrics paced word-by-word.'
  if (method === 'accurate-alignment') return 'Accurate Alignment · Word-level lyric synchronization.'
  return 'Manual Timing · User-assigned word timestamps.'
}

export const lyricTimelineSynchronizer = new LyricTimelineSynchronizer()
