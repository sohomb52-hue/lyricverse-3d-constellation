import type { PlaybackSource } from './types'

interface YTPlayerInstance {
  playVideo: () => void
  pauseVideo: () => void
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void
  getCurrentTime: () => number
  getDuration: () => number
  getPlayerState: () => number
  setVolume: (volume: number) => void
  setPlaybackRate: (rate: number) => void
  getVideoData?: () => { title?: string; author?: string; video_id?: string }
  destroy: () => void
}

interface YTGlobal {
  Player: new (
    element: HTMLElement | string,
    options: {
      videoId: string
      width?: number | string
      height?: number | string
      playerVars?: Record<string, string | number>
      events?: {
        onReady?: (event: { target: YTPlayerInstance }) => void
        onStateChange?: (event: { data: number; target: YTPlayerInstance }) => void
        onError?: (event: { data: number }) => void
      }
    },
  ) => YTPlayerInstance
  PlayerState?: {
    ENDED: number
    PLAYING: number
    PAUSED: number
    BUFFERING: number
    CUED: number
  }
}

declare global {
  interface Window {
    YT?: YTGlobal
    onYouTubeIframeAPIReady?: () => void
  }
}

const VIDEO_ID_PATTERN = /^[a-zA-Z0-9_-]{11}$/
let apiPromise: Promise<YTGlobal> | null = null

/**
 * Extracts a canonical 11-character YouTube video ID from a URL or ID string.
 */
export function extractYouTubeVideoId(raw: string): string | null {
  const input = raw.trim()
  if (!input) return null
  if (VIDEO_ID_PATTERN.test(input)) return input

  let parsed: URL
  try {
    parsed = new URL(input.startsWith('http') ? input : `https://${input}`)
  } catch {
    return null
  }

  const host = parsed.hostname.replace(/^(www\.|m\.|music\.)/, '').toLowerCase()
  if (host === 'youtu.be') {
    const candidate = parsed.pathname.split('/').filter(Boolean)[0] ?? ''
    return VIDEO_ID_PATTERN.test(candidate) ? candidate : null
  }

  if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    const vParam = parsed.searchParams.get('v') ?? ''
    if (VIDEO_ID_PATTERN.test(vParam)) return vParam

    const segments = parsed.pathname.split('/').filter(Boolean)
    if (segments.length >= 2 && ['embed', 'shorts', 'live', 'v'].includes(segments[0])) {
      return VIDEO_ID_PATTERN.test(segments[1]) ? segments[1] : null
    }
  }

  return null
}

/**
 * Attempts to read public track title/author metadata from YouTube oEmbed.
 */
export async function fetchYouTubeMetadata(
  videoId: string,
): Promise<{ title?: string; author?: string }> {
  try {
    const targetUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`
    const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(targetUrl)}&format=json`
    const response = await fetch(oembedUrl, { signal: AbortSignal.timeout(4000) })
    if (!response.ok) return {}
    const data = (await response.json()) as { title?: unknown; author_name?: unknown }
    return {
      title: typeof data.title === 'string' && data.title.trim() ? data.title.trim() : undefined,
      author: typeof data.author_name === 'string' && data.author_name.trim() ? data.author_name.trim() : undefined,
    }
  } catch {
    return {}
  }
}

function loadYouTubeIframeApi(): Promise<YTGlobal> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('YouTube playback requires a browser environment.'))
  }
  if (window.YT?.Player) {
    return Promise.resolve(window.YT)
  }
  if (apiPromise) return apiPromise

  apiPromise = new Promise<YTGlobal>((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      apiPromise = null
      reject(new Error('Timed out loading YouTube audio player.'))
    }, 12000)

    const previousReady = window.onYouTubeIframeAPIReady
    window.onYouTubeIframeAPIReady = () => {
      previousReady?.()
      window.clearTimeout(timeout)
      if (window.YT?.Player) {
        resolve(window.YT)
      } else {
        apiPromise = null
        reject(new Error('YouTube IFrame API failed to initialize.'))
      }
    }

    const existing = document.querySelector('script[src="https://www.youtube.com/iframe_api"]')
    if (!existing) {
      const script = document.createElement('script')
      script.src = 'https://www.youtube.com/iframe_api'
      script.async = true
      script.onerror = () => {
        window.clearTimeout(timeout)
        apiPromise = null
        reject(new Error('Could not load the YouTube player script.'))
      }
      document.head.appendChild(script)
    }
  })

  return apiPromise
}

function mapYouTubeError(code: number): string {
  switch (code) {
    case 2:
      return 'Invalid YouTube video ID.'
    case 5:
      return 'HTML5 player error occurred while loading this YouTube audio.'
    case 100:
      return 'This YouTube video was not found or has been removed.'
    case 101:
    case 150:
      return 'The owner of this YouTube video disabled embedded playback.'
    default:
      return 'Unable to play audio from this YouTube link.'
  }
}

/**
 * Audio-only hidden YouTube IFrame Player source.
 * Never displays video over the 3D cosmic universe; provides live playback time for lyric sync.
 */
export async function createYouTubeSource(
  videoId: string,
  titleOverride?: string,
): Promise<PlaybackSource> {
  const YT = await loadYouTubeIframeApi()

  return new Promise<PlaybackSource>((resolve, reject) => {
    const container = document.createElement('div')
    container.setAttribute('aria-hidden', 'true')
    container.style.position = 'fixed'
    container.style.left = '-9999px'
    container.style.top = '0'
    container.style.width = '1px'
    container.style.height = '1px'
    container.style.overflow = 'hidden'
    container.style.opacity = '0'
    container.style.pointerEvents = 'none'

    const mountNode = document.createElement('div')
    container.appendChild(mountNode)
    document.body.appendChild(container)

    let destroyed = false
    let settled = false
    let playing = false
    let endedHandler: (() => void) | null = null
    let player: YTPlayerInstance | null = null

    const readyTimeout = window.setTimeout(() => {
      if (!settled) {
        settled = true
        container.remove()
        reject(new Error('YouTube player took too long to become ready.'))
      }
    }, 15000)

    const cleanRemove = () => {
      destroyed = true
      endedHandler = null
      try {
        player?.destroy()
      } catch {
        // Ignore teardown errors
      }
      container.remove()
    }

    player = new YT.Player(mountNode, {
      videoId,
      width: 1,
      height: 1,
      playerVars: {
        autoplay: 0,
        controls: 0,
        disablekb: 1,
        fs: 0,
        iv_load_policy: 3,
        modestbranding: 1,
        playsinline: 1,
        rel: 0,
        origin: window.location.origin,
      },
      events: {
        onReady: ({ target }) => {
          if (destroyed) {
            cleanRemove()
            return
          }
          window.clearTimeout(readyTimeout)
          if (settled) return
          settled = true

          const videoData = target.getVideoData?.()
          const resolvedTitle = titleOverride?.trim() || videoData?.title?.trim() || `YouTube (${videoId})`

          resolve({
            kind: 'youtube',
            title: resolvedTitle,
            duration: () => {
              const d = target.getDuration()
              return Number.isFinite(d) && d > 0 ? d : null
            },
            getTime: () => {
              const t = target.getCurrentTime()
              return Number.isFinite(t) && t >= 0 ? t : 0
            },
            isPlaying: () => {
              const state = target.getPlayerState()
              return state === (YT.PlayerState?.PLAYING ?? 1) || playing
            },
            play: async () => {
              const dur = target.getDuration()
              const curr = target.getCurrentTime()
              if (Number.isFinite(dur) && dur > 0 && curr >= dur - 0.15) {
                target.seekTo(0, true)
              }
              target.playVideo()
              playing = true
            },
            pause: () => {
              target.pauseVideo()
              playing = false
            },
            seek: (seconds: number) => {
              const dur = target.getDuration()
              const max = Number.isFinite(dur) && dur > 0 ? dur : seconds
              const clamped = Math.min(Math.max(seconds, 0), max)
              target.seekTo(clamped, true)
            },
            setVolume: (next: number) => {
              target.setVolume(Math.round(Math.min(Math.max(next, 0), 1) * 100))
            },
            setPlaybackRate: (next: number) => {
              target.setPlaybackRate(Math.min(Math.max(next, 0.5), 2))
            },
            onEnded: (handler) => {
              endedHandler = handler
            },
            destroy: cleanRemove,
          })
        },
        onStateChange: ({ data }) => {
          const playingCode = YT.PlayerState?.PLAYING ?? 1
          const endedCode = YT.PlayerState?.ENDED ?? 0
          if (data === playingCode) {
            playing = true
          } else if (data === endedCode) {
            playing = false
            endedHandler?.()
          } else {
            playing = false
          }
        },
        onError: ({ data }) => {
          window.clearTimeout(readyTimeout)
          const msg = mapYouTubeError(data)
          if (!settled) {
            settled = true
            cleanRemove()
            reject(new Error(msg))
          } else {
            playing = false
          }
        },
      },
    })
  })
}
