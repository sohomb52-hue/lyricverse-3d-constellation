import {
  clampPlaybackRate,
  clampSeekSeconds,
  clampVolume,
  sanitizePlaybackTime,
} from './audio-clamp.js'
import type { PlaybackSource } from './types'

export function createAudioFileSource(file: File, titleOverride?: string): Promise<PlaybackSource> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file)
    const audio = new Audio()
    audio.preload = 'auto'
    audio.src = objectUrl

    let playing = false
    let destroyed = false
    let currentRate = 1
    let currentVolume = 0.9
    let endedHandler: (() => void) | null = null

    const cleanUpListeners = () => {
      audio.removeEventListener('loadedmetadata', onLoaded)
      audio.removeEventListener('error', onError)
    }

    const onLoaded = () => {
      cleanUpListeners()
      if (destroyed) return

      const onPlay = () => {
        playing = true
        audio.playbackRate = currentRate
        audio.volume = currentVolume
      }
      const onPause = () => {
        playing = false
      }
      const onEnded = () => {
        playing = false
        endedHandler?.()
      }

      audio.addEventListener('play', onPlay)
      audio.addEventListener('pause', onPause)
      audio.addEventListener('ended', onEnded)

      const fallbackTitle = file.name.replace(/\.[^.]+$/, '') || 'Local audio'

      resolve({
        kind: 'audio',
        title: titleOverride?.trim() || fallbackTitle,
        duration: () => (Number.isFinite(audio.duration) ? audio.duration : null),
        getTime: () => sanitizePlaybackTime(audio.currentTime),
        isPlaying: () => playing && !audio.paused,
        play: async () => {
          if (audio.ended || (Number.isFinite(audio.duration) && audio.currentTime >= audio.duration - 0.05)) {
            audio.currentTime = 0
          }
          audio.playbackRate = currentRate
          audio.volume = currentVolume
          await audio.play()
          playing = true
        },
        pause: () => {
          audio.pause()
          playing = false
        },
        seek: (seconds: number) => {
          audio.currentTime = clampSeekSeconds(seconds, audio.duration)
        },
        setVolume: (next: number) => {
          currentVolume = clampVolume(next)
          audio.volume = currentVolume
        },
        setPlaybackRate: (next: number) => {
          currentRate = clampPlaybackRate(next)
          audio.playbackRate = currentRate
        },
        onEnded: (handler) => {
          endedHandler = handler
        },
        destroy: () => {
          destroyed = true
          endedHandler = null
          audio.pause()
          audio.removeEventListener('play', onPlay)
          audio.removeEventListener('pause', onPause)
          audio.removeEventListener('ended', onEnded)
          audio.removeAttribute('src')
          audio.load()
          URL.revokeObjectURL(objectUrl)
        },
      })
    }

    const onError = () => {
      cleanUpListeners()
      URL.revokeObjectURL(objectUrl)
      reject(new Error('This audio file could not be decoded by the browser.'))
    }

    audio.addEventListener('loadedmetadata', onLoaded)
    audio.addEventListener('error', onError)
  })
}
