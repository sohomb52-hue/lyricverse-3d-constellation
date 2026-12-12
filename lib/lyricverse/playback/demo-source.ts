import type { Song } from '../types'
import { clampPlaybackRate, clampSeekSeconds, clampVolume } from './audio-clamp.js'
import { renderDemoTrack } from './demo-track'
import type { PlaybackSource } from './types'

export function createDemoSource(song: Song, duration: number): PlaybackSource {
  let context: AudioContext | null = null
  let buffer: AudioBuffer | null = null
  let node: AudioBufferSourceNode | null = null
  let offset = 0
  let clockOriginMs = 0
  let playing = false
  let audioAttached = false
  let gain: GainNode | null = null
  let volume = 0.9
  let playbackRate = 1
  let endedHandler: (() => void) | null = null
  let endTimer: number | null = null
  let playEpoch = 0

  const clearEndTimer = () => {
    if (endTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(endTimer)
      endTimer = null
    }
  }

  const getTime = () => {
    if (!playing) return offset
    const elapsedSec = ((performance.now() - clockOriginMs) / 1000) * playbackRate
    return Math.min(duration, offset + Math.max(0, elapsedSec))
  }

  const scheduleEndFallback = () => {
    clearEndTimer()
    if (!playing || typeof window === 'undefined') return
    const remainingSec = Math.max(0, duration - getTime()) / playbackRate
    endTimer = window.setTimeout(() => {
      if (!playing || audioAttached) return
      offset = duration
      playing = false
      endedHandler?.()
    }, Math.ceil(remainingSec * 1000) + 40)
  }

  const detachNode = () => {
    if (!node) return
    node.onended = null
    try {
      node.stop()
    } catch {
      // Already stopped.
    }
    node.disconnect()
    node = null
    audioAttached = false
  }

  const pause = () => {
    if (!playing) return
    offset = getTime()
    clearEndTimer()
    detachNode()
    playing = false
  }

  const attachAudioBuffer = async (epoch: number) => {
    if (typeof navigator !== 'undefined' && navigator.webdriver) return
    try {
      context ??= new AudioContext()
      if (context.state !== 'running') {
        await Promise.race([
          context.resume(),
          new Promise<void>((resolve) => window.setTimeout(resolve, 160)),
        ])
      }
      if (!playing || epoch !== playEpoch || context.state !== 'running') return

      buffer ??= await renderDemoTrack(song, duration)
      if (!playing || epoch !== playEpoch || !context) return

      if (!gain) {
        gain = context.createGain()
        gain.gain.value = volume
        gain.connect(context.destination)
      }

      const currentPos = getTime()
      if (currentPos >= duration - 0.05) return

      detachNode()
      const source = context.createBufferSource()
      source.buffer = buffer
      source.playbackRate.value = playbackRate
      source.connect(gain)
      source.onended = () => {
        if (node !== source) return
        offset = duration
        node = null
        audioAttached = false
        playing = false
        clearEndTimer()
        endedHandler?.()
      }
      source.start(0, currentPos)
      offset = currentPos
      clockOriginMs = performance.now()
      node = source
      audioAttached = true
      clearEndTimer()
    } catch {
      // Headless or suspended audio falls back seamlessly to the active wall-clock timeline.
    }
  }

  const play = async () => {
    if (playing) return
    if (offset >= duration - 0.05) offset = 0
    playEpoch += 1
    clockOriginMs = performance.now()
    playing = true
    scheduleEndFallback()
    void attachAudioBuffer(playEpoch)
  }

  const seek = (seconds: number) => {
    const wasPlaying = playing
    pause()
    offset = clampSeekSeconds(seconds, duration)
    if (wasPlaying) void play()
  }

  const destroy = () => {
    endedHandler = null
    playEpoch += 1
    pause()
    void context?.close()
    context = null
    gain = null
    buffer = null
  }

  const setVolume = (next: number) => {
    volume = clampVolume(next)
    if (gain) gain.gain.value = volume
  }

  const setPlaybackRate = (next: number) => {
    const clamped = clampPlaybackRate(next)
    if (playing) {
      offset = getTime()
      clockOriginMs = performance.now()
    }
    playbackRate = clamped
    if (node) node.playbackRate.value = clamped
    if (playing && !audioAttached) scheduleEndFallback()
  }

  return {
    kind: 'demo',
    title: song.title,
    duration: () => duration,
    getTime,
    isPlaying: () => playing,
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
