import type { Song } from '../types'
import { renderDemoTrack } from './demo-track'
import type { PlaybackSource } from './types'

export function createDemoSource(song: Song, duration: number): PlaybackSource {
  let context: AudioContext | null = null
  let buffer: AudioBuffer | null = null
  let node: AudioBufferSourceNode | null = null
  let offset = 0
  let startedAt = 0
  let playing = false
  let gain: GainNode | null = null
  let volume = 0.9
  let playbackRate = 1
  let endedHandler: (() => void) | null = null

  const getTime = () => {
    if (!playing || !context) return offset
    return Math.min(duration, offset + (context.currentTime - startedAt) * playbackRate)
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
  }

  const pause = () => {
    if (!playing) return
    offset = getTime()
    detachNode()
    playing = false
  }

  const play = async () => {
    if (playing) return
    context ??= new AudioContext()
    if (context.state !== 'running') await context.resume()
    buffer ??= await renderDemoTrack(song, duration)
    if (!gain) {
      gain = context.createGain()
      gain.gain.value = volume
      gain.connect(context.destination)
    }

    if (offset >= duration - 0.05) offset = 0

    const source = context.createBufferSource()
    source.buffer = buffer
    source.playbackRate.value = playbackRate
    source.connect(gain)
    source.onended = () => {
      if (node !== source) return
      offset = duration
      node = null
      playing = false
      endedHandler?.()
    }
    source.start(0, offset)
    startedAt = context.currentTime
    node = source
    playing = true
  }

  const seek = (seconds: number) => {
    const wasPlaying = playing
    pause()
    offset = Math.min(Math.max(seconds, 0), duration)
    if (wasPlaying) void play()
  }

  const destroy = () => {
    endedHandler = null
    pause()
    void context?.close()
    context = null
    gain = null
    buffer = null
  }

  const setVolume = (next: number) => {
    volume = Math.min(Math.max(next, 0), 1)
    if (gain) gain.gain.value = volume
  }

  const setPlaybackRate = (next: number) => {
    const clamped = Math.min(Math.max(next, 0.5), 2)
    if (playing && context) {
      offset = getTime()
      startedAt = context.currentTime
    }
    playbackRate = clamped
    if (node) node.playbackRate.value = clamped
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
