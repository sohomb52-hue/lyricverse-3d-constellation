import type { PlaybackSource } from './types'

interface YouTubePlayer {
  getCurrentTime(): number
  getDuration(): number
  getPlayerState(): number
  getVideoData(): { title?: string }
  playVideo(): void
  pauseVideo(): void
  seekTo(seconds: number, allowSeekAhead: boolean): void
  setVolume(volume: number): void
  destroy(): void
}

interface YouTubeNamespace {
  Player: new (
    element: HTMLElement,
    options: {
      videoId: string
      width: string
      height: string
      playerVars: Record<string, number>
      events: {
        onReady: () => void
        onError: (event: { data: number }) => void
      }
    },
  ) => YouTubePlayer
  PlayerState: { PLAYING: number; BUFFERING: number }
}

declare global {
  interface Window {
    YT?: YouTubeNamespace
    onYouTubeIframeAPIReady?: () => void
  }
}

const YOUTUBE_API_SRC = 'https://www.youtube.com/iframe_api'
const VIDEO_ID_PATTERN = /^[A-Za-z0-9_-]{11}$/
const PLAYER_STATE = { PLAYING: 1, BUFFERING: 3 }
const UNPLAYABLE_ERROR_CODES = new Set([2, 5, 100, 101, 150])

let apiReady: Promise<void> | null = null

/** Extracts the 11-character video ID from a user-provided YouTube URL or bare ID. */
export function parseYouTubeVideoId(input: string): string | null {
  const value = input.trim()
  if (VIDEO_ID_PATTERN.test(value)) return value

  let url: URL
  try {
    url = new URL(value)
  } catch {
    return null
  }

  const host = url.hostname.replace(/^www\./, '')
  let candidate: string | null = null
  if (host === 'youtu.be') {
    candidate = url.pathname.slice(1)
  } else if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com') {
    const segments = url.pathname.split('/').filter(Boolean)
    if (url.pathname === '/watch') candidate = url.searchParams.get('v')
    else if (['embed', 'shorts', 'live'].includes(segments[0] ?? '')) candidate = segments[1] ?? null
  }

  return candidate && VIDEO_ID_PATTERN.test(candidate) ? candidate : null
}

function loadYouTubeApi(): Promise<void> {
  if (window.YT?.Player) return Promise.resolve()
  apiReady ??= new Promise<void>((resolve, reject) => {
    const previous = window.onYouTubeIframeAPIReady
    window.onYouTubeIframeAPIReady = () => {
      previous?.()
      resolve()
    }
    const script = document.createElement('script')
    script.src = YOUTUBE_API_SRC
    script.async = true
    script.onerror = () => {
      apiReady = null
      reject(new Error('The YouTube player could not be loaded. Check your connection and try again.'))
    }
    document.head.appendChild(script)
  })
  return apiReady
}

/**
 * Wraps the official YouTube IFrame Player API. The video plays through YouTube's
 * own player; LYRICVERSE only reads its playback state and time.
 */
export async function createYouTubeSource(videoId: string, host: HTMLElement): Promise<PlaybackSource> {
  await loadYouTubeApi()

  const mount = document.createElement('div')
  host.appendChild(mount)

  return new Promise<PlaybackSource>((resolve, reject) => {
    let player: YouTubePlayer | null = null

    const source: PlaybackSource = {
      kind: 'youtube',
      get title() {
        return player?.getVideoData().title || 'YouTube video'
      },
      duration: () => {
        const length = player?.getDuration() ?? 0
        return length > 0 ? length : null
      },
      getTime: () => player?.getCurrentTime() ?? 0,
      isPlaying: () => {
        const state = player?.getPlayerState() ?? -1
        return state === PLAYER_STATE.PLAYING || state === PLAYER_STATE.BUFFERING
      },
      async play() {
        player?.playVideo()
      },
      pause() {
        player?.pauseVideo()
      },
      seek(seconds) {
        player?.seekTo(seconds, true)
      },
      setVolume(volume) {
        player?.setVolume(Math.round(Math.min(Math.max(volume, 0), 1) * 100))
      },
      destroy() {
        player?.destroy()
        mount.remove()
      },
    }

    const YT = window.YT
    if (!YT) {
      reject(new Error('The YouTube player API is unavailable.'))
      return
    }

    player = new YT.Player(mount, {
      videoId,
      width: '320',
      height: '180',
      playerVars: { playsinline: 1, rel: 0, modestbranding: 1 },
      events: {
        onReady: () => resolve(source),
        onError: ({ data }) => {
          mount.remove()
          reject(
            new Error(
              UNPLAYABLE_ERROR_CODES.has(data)
                ? 'This video cannot be played here. Its owner may have disabled embedding.'
                : 'YouTube reported an error while loading this video.',
            ),
          )
        },
      },
    })
  })
}
