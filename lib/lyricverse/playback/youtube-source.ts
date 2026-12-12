import type { PlaybackSource } from './types'
import {
  youtubePlayerManager,
  type ManagedYouTubeHandle,
  type YouTubeLifecycleState,
} from './youtube-player-manager'

export function registerYouTubePlayerHost(el: HTMLElement | null) {
  youtubePlayerManager.registerHostContainer(el)
}

export interface YouTubeSourceCallbacks {
  onStatusChange?: (state: {
    playing: boolean
    buffering: boolean
    ended: boolean
    error: string | null
    lifecycleState?: YouTubeLifecycleState
    autoplayBlocked?: boolean
  }) => void
  onTimeSync?: () => void
}

/**
 * Official YouTube IFrame Player API PlaybackSource coordinated by `youtubePlayerManager`.
 * Reads playback time directly from `YT.Player.getCurrentTime()` so the
 * YouTube video timeline drives the constellation without clock drift.
 */
export async function createYouTubeSource(
  videoId: string,
  title: string,
  knownDurationSec: number | null,
  callbacks?: YouTubeSourceCallbacks,
): Promise<PlaybackSource> {
  let handle: ManagedYouTubeHandle | null = null
  let playing = false
  let buffering = false
  let destroyed = false
  let playbackRate = 1
  let pendingVolume = 90
  let endedHandler: (() => void) | null = null
  let autoplayWatchTimer: number | null = null
  let currentLifecycle: YouTubeLifecycleState = 'unstarted'

  // Authoritative anchor from player.getCurrentTime() with monotonic sub-tick smoothing while playing
  let anchorPlayerTime = 0
  let anchorPerfMs = performance.now()
  let lastRawPlayerTime = 0
  let lastReportedTime = 0
  let seekTargetTime: number | null = null
  let seekSettleUntilMs = 0

  const clearAutoplayTimer = () => {
    if (autoplayWatchTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(autoplayWatchTimer)
      autoplayWatchTimer = null
    }
  }

  const syncAnchorFromPlayer = () => {
    if (!handle || handle.isDestroyed()) return 0
    const raw = handle.player.getCurrentTime()
    if (!Number.isFinite(raw) || raw < 0) return anchorPlayerTime
    const now = performance.now()
    if (seekTargetTime !== null) {
      if (Math.abs(raw - seekTargetTime) <= 1.2) {
        seekTargetTime = null
        seekSettleUntilMs = 0
      } else if (now < seekSettleUntilMs) {
        return anchorPlayerTime
      } else {
        seekTargetTime = null
      }
    }
    // Detect an explicit user seek inside the YouTube iframe itself
    const userScrubbedInIframe = raw < lastReportedTime - 0.6 || raw > lastReportedTime + 1.5
    if (userScrubbedInIframe) {
      lastRawPlayerTime = raw
      anchorPlayerTime = raw
      anchorPerfMs = now
      lastReportedTime = raw
      return raw
    }
    if (Math.abs(raw - lastRawPlayerTime) > 0.002 || !playing || buffering) {
      lastRawPlayerTime = raw
      // Keep anchor >= lastReportedTime during active playback to prevent micro backward jitter between YT 250ms ticks
      anchorPlayerTime = playing && !buffering ? Math.max(raw, lastReportedTime) : raw
      anchorPerfMs = now
      if (!playing || buffering) {
        lastReportedTime = raw
      }
    }
    return raw
  }

  handle = await youtubePlayerManager.createManagedPlayer(videoId, {
    onReady: (player) => {
      player.setVolume(pendingVolume)
      player.setPlaybackRate(playbackRate)
      callbacks?.onTimeSync?.()
    },
    onStateChange: (lifecycleState) => {
      if (destroyed) return
      currentLifecycle = lifecycleState
      if (lifecycleState === 'playing') {
        clearAutoplayTimer()
        playing = true
        buffering = false
        syncAnchorFromPlayer()
        callbacks?.onStatusChange?.({
          playing: true,
          buffering: false,
          ended: false,
          error: null,
          lifecycleState,
          autoplayBlocked: false,
        })
      } else if (lifecycleState === 'paused') {
        clearAutoplayTimer()
        playing = false
        buffering = false
        syncAnchorFromPlayer()
        callbacks?.onStatusChange?.({
          playing: false,
          buffering: false,
          ended: false,
          error: null,
          lifecycleState,
          autoplayBlocked: false,
        })
      } else if (lifecycleState === 'buffering') {
        clearAutoplayTimer()
        buffering = true
        syncAnchorFromPlayer()
        callbacks?.onStatusChange?.({
          playing,
          buffering: true,
          ended: false,
          error: null,
          lifecycleState,
          autoplayBlocked: false,
        })
      } else if (lifecycleState === 'cued') {
        clearAutoplayTimer()
        playing = false
        buffering = false
        syncAnchorFromPlayer()
        callbacks?.onStatusChange?.({
          playing: false,
          buffering: false,
          ended: false,
          error: null,
          lifecycleState,
          autoplayBlocked: false,
        })
      } else if (lifecycleState === 'unstarted') {
        playing = false
        buffering = false
        syncAnchorFromPlayer()
        callbacks?.onStatusChange?.({
          playing: false,
          buffering: false,
          ended: false,
          error: null,
          lifecycleState,
          autoplayBlocked: false,
        })
      } else if (lifecycleState === 'ended') {
        clearAutoplayTimer()
        playing = false
        buffering = false
        syncAnchorFromPlayer()
        callbacks?.onStatusChange?.({
          playing: false,
          buffering: false,
          ended: true,
          error: null,
          lifecycleState,
          autoplayBlocked: false,
        })
        endedHandler?.()
      }
      callbacks?.onTimeSync?.()
    },
    onError: (err) => {
      clearAutoplayTimer()
      if (destroyed) return
      playing = false
      buffering = false
      callbacks?.onStatusChange?.({
        playing: false,
        buffering: false,
        ended: false,
        error: err.message,
        lifecycleState: currentLifecycle,
        autoplayBlocked: false,
      })
    },
  })

  const duration = (): number | null => {
    if (handle && !handle.isDestroyed()) {
      const d = handle.player.getDuration()
      if (Number.isFinite(d) && d > 0) return d
    }
    return knownDurationSec
  }

  const getTime = (): number => {
    const raw = syncAnchorFromPlayer()
    if (!playing || buffering) return raw
    // Interpolate purely between iframe ticks, clamped tightly against drift and never ticking backward
    const elapsedSinceTick = Math.min(0.26, Math.max(0, (performance.now() - anchorPerfMs) / 1000))
    const interpolated = Math.max(lastReportedTime, anchorPlayerTime + elapsedSinceTick * playbackRate)
    const maxDur = duration()
    const bounded = maxDur !== null ? Math.min(interpolated, maxDur) : interpolated
    lastReportedTime = bounded
    return bounded
  }

  const play = async () => {
    if (destroyed || !handle || handle.isDestroyed()) return
    clearAutoplayTimer()
    handle.player.playVideo()

    // Detect browser autoplay block if player stays unstarted or cued after calling playVideo()
    if (typeof window !== 'undefined') {
      autoplayWatchTimer = window.setTimeout(() => {
        if (destroyed || !handle || handle.isDestroyed()) return
        if (!playing && !buffering && (currentLifecycle === 'unstarted' || currentLifecycle === 'cued')) {
          callbacks?.onStatusChange?.({
            playing: false,
            buffering: false,
            ended: false,
            error: null,
            lifecycleState: currentLifecycle,
            autoplayBlocked: true,
          })
        }
      }, 1100)
    }
  }

  const pause = () => {
    clearAutoplayTimer()
    if (!handle || handle.isDestroyed() || destroyed) return
    handle.player.pauseVideo()
    playing = false
    buffering = false
    syncAnchorFromPlayer()
    callbacks?.onTimeSync?.()
  }

  const seek = (seconds: number) => {
    if (!handle || handle.isDestroyed() || destroyed) return
    const dur = duration()
    const clamped = Math.max(0, dur !== null ? Math.min(seconds, dur) : seconds)
    handle.player.seekTo(clamped, true)
    seekTargetTime = clamped
    seekSettleUntilMs = performance.now() + 1200
    lastRawPlayerTime = clamped
    anchorPlayerTime = clamped
    lastReportedTime = clamped
    anchorPerfMs = performance.now()
    callbacks?.onTimeSync?.()
  }

  const setVolume = (next: number) => {
    pendingVolume = Math.round(Math.min(Math.max(next, 0), 1) * 100)
    if (handle && !handle.isDestroyed() && !destroyed) {
      handle.player.setVolume(pendingVolume)
    }
  }

  const setPlaybackRate = (next: number) => {
    const clamped = Math.min(Math.max(next, 0.5), 2)
    playbackRate = clamped
    if (handle && !handle.isDestroyed() && !destroyed) {
      handle.player.setPlaybackRate(clamped)
    }
  }

  const destroy = () => {
    if (destroyed) return
    destroyed = true
    clearAutoplayTimer()
    endedHandler = null
    handle?.destroy()
    handle = null
  }

  return {
    kind: 'youtube',
    title,
    duration,
    getTime,
    isPlaying: () => playing && !buffering,
    play,
    pause,
    seek,
    setVolume,
    setPlaybackRate,
    onEnded: (handler) => {
      endedHandler = handler
    },
    destroy,
  }
}
