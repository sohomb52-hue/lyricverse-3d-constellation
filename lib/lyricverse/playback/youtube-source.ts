import type { PlaybackSource } from './types'

interface YTPlayerInstance {
  playVideo(): void
  pauseVideo(): void
  seekTo(seconds: number, allowSeekAhead: boolean): void
  getCurrentTime(): number
  getDuration(): number
  getPlayerState(): number
  setVolume(volume: number): void
  setPlaybackRate(suggestedRate: number): void
  destroy(): void
}

interface YTNamespace {
  Player: new (
    element: HTMLElement,
    options: {
      videoId: string
      width?: string | number
      height?: string | number
      playerVars?: Record<string, number | string>
      events?: {
        onReady?: () => void
        onStateChange?: (event: { data: number }) => void
        onError?: (event: { data: number }) => void
      }
    },
  ) => YTPlayerInstance
  PlayerState?: {
    UNSTARTED: number
    ENDED: number
    PLAYING: number
    PAUSED: number
    BUFFERING: number
    CUED: number
  }
}

declare global {
  interface Window {
    YT?: YTNamespace
    onYouTubeIframeAPIReady?: () => void
  }
}

let apiPromise: Promise<YTNamespace> | null = null
let hostContainer: HTMLElement | null = null
const hostListeners = new Set<() => void>()

export function registerYouTubePlayerHost(el: HTMLElement | null) {
  hostContainer = el
  for (const fn of hostListeners) fn()
}

function waitForHostContainer(timeoutMs = 3000): Promise<HTMLElement> {
  if (hostContainer && hostContainer.isConnected) return Promise.resolve(hostContainer)
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => {
      hostListeners.delete(check)
      reject(new Error('YouTube player container is unavailable.'))
    }, timeoutMs)

    const check = () => {
      if (hostContainer && hostContainer.isConnected) {
        window.clearTimeout(timer)
        hostListeners.delete(check)
        resolve(hostContainer)
      }
    }
    hostListeners.add(check)
  })
}

function loadYouTubeIframeApi(): Promise<YTNamespace> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('YouTube IFrame API can only run in a browser.'))
  }
  if (window.YT?.Player) {
    return Promise.resolve(window.YT)
  }
  if (apiPromise) return apiPromise

  apiPromise = new Promise<YTNamespace>((resolve, reject) => {
    const prevReady = window.onYouTubeIframeAPIReady
    window.onYouTubeIframeAPIReady = () => {
      prevReady?.()
      if (window.YT?.Player) resolve(window.YT)
      else reject(new Error('YouTube IFrame API loaded without Player constructor.'))
    }

    const existing = document.querySelector('script[src="https://www.youtube.com/iframe_api"]')
    if (!existing) {
      const script = document.createElement('script')
      script.src = 'https://www.youtube.com/iframe_api'
      script.async = true
      script.onerror = () => {
        apiPromise = null
        reject(new Error('Failed to load the official YouTube IFrame Player API.'))
      }
      document.head.appendChild(script)
    }

    window.setTimeout(() => {
      if (!window.YT?.Player) {
        apiPromise = null
        reject(new Error('Timed out waiting for YouTube IFrame Player API.'))
      }
    }, 12000)
  })

  return apiPromise
}

function mapYouTubePlayerError(code: number): string {
  switch (code) {
    case 2:
      return 'Invalid YouTube video ID.'
    case 5:
      return 'YouTube HTML5 playback error occurred in this browser.'
    case 100:
      return 'This YouTube video was removed or marked private.'
    case 101:
    case 150:
      return 'The video owner disabled embedded playback on external sites.'
    default:
      return `YouTube player reported error code ${code}.`
  }
}

export interface YouTubeSourceCallbacks {
  onStatusChange?: (state: {
    playing: boolean
    buffering: boolean
    ended: boolean
    error: string | null
  }) => void
  onTimeSync?: () => void
}

/**
 * Official YouTube IFrame Player API PlaybackSource.
 * Reads playback time directly from `YT.Player.getCurrentTime()` so the
 * YouTube video timeline drives the constellation directly.
 */
export async function createYouTubeSource(
  videoId: string,
  title: string,
  knownDurationSec: number | null,
  callbacks?: YouTubeSourceCallbacks,
): Promise<PlaybackSource> {
  const [YT, container] = await Promise.all([loadYouTubeIframeApi(), waitForHostContainer()])

  // Create an inner mount element owned by YT.Player so React never conflicts with DOM replacement
  container.replaceChildren()
  const mountEl = document.createElement('div')
  mountEl.className = 'w-full h-full'
  container.appendChild(mountEl)

  let player: YTPlayerInstance | null = null
  let playing = false
  let buffering = false
  let ready = false
  let destroyed = false
  let playbackRate = 1
  let pendingPlay = false
  let pendingVolume = 90
  let endedHandler: (() => void) | null = null

  // Authoritative anchor from player.getCurrentTime() with monotonic sub-tick smoothing while playing
  let anchorPlayerTime = 0
  let anchorPerfMs = performance.now()
  let lastRawPlayerTime = 0
  let lastReportedTime = 0
  let seekTargetTime: number | null = null
  let seekSettleUntilMs = 0

  const playerStatePlaying = YT.PlayerState?.PLAYING ?? 1
  const playerStatePaused = YT.PlayerState?.PAUSED ?? 2
  const playerStateEnded = YT.PlayerState?.ENDED ?? 0
  const playerStateBuffering = YT.PlayerState?.BUFFERING ?? 3

  const syncAnchorFromPlayer = () => {
    if (!player || !ready) return 0
    const raw = player.getCurrentTime()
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
    // Detect an explicit user seek inside the YouTube iframe itself (> 0.6s jump backward or > 1.5s jump forward)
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
      // Keep anchor at least at lastReportedTime during active playback to avoid 20-80ms backward snaps on YT 250ms ticks
      anchorPlayerTime = playing && !buffering ? Math.max(raw, lastReportedTime) : raw
      anchorPerfMs = now
      if (!playing || buffering) {
        lastReportedTime = raw
      }
    }
    return raw
  }

  await new Promise<void>((resolve, reject) => {
    const readyTimeout = window.setTimeout(() => {
      if (!ready && !destroyed) {
        reject(new Error('YouTube player took too long to initialize.'))
      }
    }, 14000)

    player = new YT.Player(mountEl, {
      videoId,
      width: '100%',
      height: '100%',
      playerVars: {
        autoplay: 0,
        controls: 1,
        enablejsapi: 1,
        modestbranding: 1,
        playsinline: 1,
        rel: 0,
        origin: window.location.origin,
      },
      events: {
        onReady: () => {
          window.clearTimeout(readyTimeout)
          if (destroyed) return
          ready = true
          player?.setVolume(pendingVolume)
          player?.setPlaybackRate(playbackRate)
          if (pendingPlay) {
            pendingPlay = false
            player?.playVideo()
          }
          callbacks?.onTimeSync?.()
          resolve()
        },
        onStateChange: (event) => {
          if (destroyed) return
          const st = event.data
          if (st === playerStatePlaying) {
            playing = true
            buffering = false
            syncAnchorFromPlayer()
            callbacks?.onStatusChange?.({ playing: true, buffering: false, ended: false, error: null })
          } else if (st === playerStatePaused) {
            playing = false
            buffering = false
            syncAnchorFromPlayer()
            callbacks?.onStatusChange?.({ playing: false, buffering: false, ended: false, error: null })
          } else if (st === playerStateBuffering) {
            buffering = true
            syncAnchorFromPlayer()
            callbacks?.onStatusChange?.({ playing, buffering: true, ended: false, error: null })
          } else if (st === playerStateEnded) {
            playing = false
            buffering = false
            syncAnchorFromPlayer()
            callbacks?.onStatusChange?.({ playing: false, buffering: false, ended: true, error: null })
            endedHandler?.()
          }
          callbacks?.onTimeSync?.()
        },
        onError: (event) => {
          window.clearTimeout(readyTimeout)
          if (destroyed) return
          playing = false
          buffering = false
          const msg = mapYouTubePlayerError(event.data)
          callbacks?.onStatusChange?.({ playing: false, buffering: false, ended: false, error: msg })
          if (!ready) {
            reject(new Error(msg))
          }
        },
      },
    })
  })

  const duration = (): number | null => {
    if (player && ready) {
      const d = player.getDuration()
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
    if (destroyed) return
    if (!ready || !player) {
      pendingPlay = true
      return
    }
    player.playVideo()
  }

  const pause = () => {
    if (!ready || !player || destroyed) return
    player.pauseVideo()
    playing = false
    syncAnchorFromPlayer()
    callbacks?.onTimeSync?.()
  }

  const seek = (seconds: number) => {
    if (!ready || !player || destroyed) return
    const clamped = Math.max(0, duration() !== null ? Math.min(seconds, duration()!) : seconds)
    player.seekTo(clamped, true)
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
    if (ready && player && !destroyed) {
      player.setVolume(pendingVolume)
    }
  }

  const setPlaybackRate = (next: number) => {
    const clamped = Math.min(Math.max(next, 0.5), 2)
    playbackRate = clamped
    if (ready && player && !destroyed) {
      player.setPlaybackRate(clamped)
    }
  }

  const destroy = () => {
    if (destroyed) return
    destroyed = true
    endedHandler = null
    try {
      player?.destroy()
    } catch {
      // Ignore cleanup failures
    }
    player = null
    if (container && container.isConnected) {
      container.replaceChildren()
    }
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
