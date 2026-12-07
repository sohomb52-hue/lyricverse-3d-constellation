import { sectionAtTime } from '@/src/engines/lyrics/LyricTimeline'
import type { Song } from '../types'

const SAMPLE_RATE = 44100
const MASTER_GAIN = 0.32

const CHORDS_TRACK_1: number[][] = [
  [57, 60, 64, 67],
  [53, 57, 60, 64],
  [48, 55, 60, 64],
  [55, 59, 62, 65],
]

const CHORDS_TRACK_2: number[][] = [
  [52, 59, 62, 66],
  [48, 55, 59, 64],
  [55, 59, 62, 67],
  [50, 57, 62, 66],
]

const midiToHz = (note: number) => 440 * Math.pow(2, (note - 69) / 12)

const renderedTracks = new Map<string, Promise<AudioBuffer>>()

/**
 * Renders an original built-in Web Audio arrangement offline for deterministic
 * pause, resume, and seek accuracy. Zero external samples or APIs are used.
 */
export function renderDemoTrack(song: Song, duration: number): Promise<AudioBuffer> {
  const key = `${song.id}:${duration}`
  const existing = renderedTracks.get(key)
  if (existing) return existing

  const promise = renderWithOfflineContext(song, duration).catch((error: unknown) => {
    renderedTracks.delete(key)
    throw error
  })
  renderedTracks.set(key, promise)
  return promise
}

async function renderWithOfflineContext(song: Song, duration: number) {
  const context = new OfflineAudioContext(2, Math.ceil(duration * SAMPLE_RATE), SAMPLE_RATE)
  arrange(context, song, duration)
  return context.startRendering()
}

function arrange(context: BaseAudioContext, song: Song, duration: number) {
  const isSecondTrack = song.id === 'demo-aether-drift'
  const bpm = isSecondTrack ? 76 : 84
  const beat = 60 / bpm
  const barLength = beat * 4
  const chords = isSecondTrack ? CHORDS_TRACK_2 : CHORDS_TRACK_1

  const master = context.createGain()
  master.gain.setValueAtTime(MASTER_GAIN, 0)
  master.gain.setValueAtTime(MASTER_GAIN, Math.max(0, duration - 3))
  master.gain.linearRampToValueAtTime(0, duration)
  master.connect(context.destination)

  const noise = createNoiseBuffer(context)
  const bars = Math.ceil(duration / barLength)

  for (let bar = 0; bar < bars; bar++) {
    const time = bar * barLength
    const section = sectionAtTime(song, time)?.kind ?? 'intro'
    scheduleBar({ context, out: master, noise, bar, time, beat, barLength, chords, section, isSecondTrack })
  }
}

interface BarContext {
  context: BaseAudioContext
  out: AudioNode
  noise: AudioBuffer
  bar: number
  time: number
  beat: number
  barLength: number
  chords: number[][]
  section: string
  isSecondTrack: boolean
}

function scheduleBar({
  context,
  out,
  noise,
  bar,
  time,
  beat,
  barLength,
  chords,
  section,
  isSecondTrack,
}: BarContext) {
  const chord = chords[bar % chords.length]
  const isChorus = section === 'chorus'
  const isBridge = section === 'bridge'
  const isVerse = section === 'verse'

  const padCutoff = isChorus ? 1900 : 950
  for (const note of chord) {
    pad(context, out, midiToHz(note), time, barLength + 0.25, isSecondTrack ? 0.055 : 0.06, padCutoff)
  }

  if (isSecondTrack) {
    bell(context, out, midiToHz(chord[0] + 12), time, 0.055)
    if (isVerse || isChorus) {
      const pattern = [0, 2, 1, 3, 2, 1]
      for (let step = 0; step < 6; step++) {
        const note = chord[pattern[step % pattern.length]] + 12
        pluck(context, out, midiToHz(note), time + step * (barLength / 6), isChorus ? 0.055 : 0.032)
      }
    }
    if (isChorus) {
      kick(context, out, time, 0.7)
      kick(context, out, time + 2 * beat, 0.65)
      for (let eighth = 0; eighth < 8; eighth++) {
        hat(context, out, noise, time + eighth * (beat / 2), eighth % 2 === 0 ? 0.7 : 0.35)
      }
    }
    return
  }

  if (isChorus) {
    for (let b = 0; b < 4; b++) {
      kick(context, out, time + b * beat, 1)
    }
    for (let eighth = 0; eighth < 8; eighth++) {
      hat(context, out, noise, time + eighth * (beat / 2), eighth % 2 === 0 ? 1 : 0.55)
    }
  } else if (isVerse) {
    kick(context, out, time, 0.5)
    kick(context, out, time + 2 * beat, 0.5)
  }

  if (isChorus || isBridge) {
    const octave = isChorus ? 12 : 0
    const pattern = [0, 1, 2, 1]
    for (let eighth = 0; eighth < 8; eighth++) {
      const note = chord[pattern[eighth % pattern.length]] + 12 + octave
      pluck(context, out, midiToHz(note), time + eighth * (beat / 2), isChorus ? 0.05 : 0.035)
    }
  }

  if (isBridge) {
    bell(context, out, midiToHz(chord[0] + 24), time, 0.07)
    bell(context, out, midiToHz(chord[2] + 12), time + 2 * beat, 0.05)
  }
}

function pad(
  context: BaseAudioContext,
  out: AudioNode,
  frequency: number,
  start: number,
  length: number,
  peak: number,
  cutoff: number,
) {
  const filter = context.createBiquadFilter()
  filter.type = 'lowpass'
  filter.frequency.value = cutoff
  filter.Q.value = 0.4

  const envelope = context.createGain()
  envelope.gain.setValueAtTime(0.0001, start)
  envelope.gain.exponentialRampToValueAtTime(peak, start + 0.9)
  envelope.gain.setValueAtTime(peak, start + length - 0.6)
  envelope.gain.exponentialRampToValueAtTime(0.0001, start + length)

  filter.connect(envelope)
  envelope.connect(out)

  for (const detune of [-7, 7]) {
    const oscillator = context.createOscillator()
    oscillator.type = 'sawtooth'
    oscillator.frequency.value = frequency
    oscillator.detune.value = detune
    oscillator.connect(filter)
    oscillator.start(start)
    oscillator.stop(start + length + 0.1)
  }
}

function kick(context: BaseAudioContext, out: AudioNode, time: number, amount: number) {
  const oscillator = context.createOscillator()
  oscillator.frequency.setValueAtTime(120, time)
  oscillator.frequency.exponentialRampToValueAtTime(42, time + 0.16)

  const gain = context.createGain()
  gain.gain.setValueAtTime(0.9 * amount, time)
  gain.gain.exponentialRampToValueAtTime(0.001, time + 0.35)

  oscillator.connect(gain)
  gain.connect(out)
  oscillator.start(time)
  oscillator.stop(time + 0.4)
}

function hat(context: BaseAudioContext, out: AudioNode, noise: AudioBuffer, time: number, amount: number) {
  const source = context.createBufferSource()
  source.buffer = noise

  const highpass = context.createBiquadFilter()
  highpass.type = 'highpass'
  highpass.frequency.value = 7000

  const gain = context.createGain()
  gain.gain.setValueAtTime(0.1 * amount, time)
  gain.gain.exponentialRampToValueAtTime(0.001, time + 0.05)

  source.connect(highpass)
  highpass.connect(gain)
  gain.connect(out)
  source.start(time, 0.1)
  source.stop(time + 0.08)
}

function pluck(context: BaseAudioContext, out: AudioNode, frequency: number, time: number, peak: number) {
  const oscillator = context.createOscillator()
  oscillator.type = 'triangle'
  oscillator.frequency.value = frequency

  const gain = context.createGain()
  gain.gain.setValueAtTime(peak, time)
  gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.36)

  oscillator.connect(gain)
  gain.connect(out)
  oscillator.start(time)
  oscillator.stop(time + 0.4)
}

function bell(context: BaseAudioContext, out: AudioNode, frequency: number, time: number, peak: number) {
  const gain = context.createGain()
  gain.gain.setValueAtTime(peak, time)
  gain.gain.exponentialRampToValueAtTime(0.0001, time + 2.4)
  gain.connect(out)

  for (const [ratio, level] of [
    [1, 1],
    [2.76, 0.35],
  ] as const) {
    const oscillator = context.createOscillator()
    oscillator.type = 'sine'
    oscillator.frequency.value = frequency * ratio
    const partial = context.createGain()
    partial.gain.value = level
    oscillator.connect(partial)
    partial.connect(gain)
    oscillator.start(time)
    oscillator.stop(time + 2.5)
  }
}

function createNoiseBuffer(context: BaseAudioContext) {
  const buffer = context.createBuffer(1, SAMPLE_RATE, SAMPLE_RATE)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < data.length; i++) {
    data[i] = Math.random() * 2 - 1
  }
  return buffer
}
