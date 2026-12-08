import { sectionAtTime } from '@/src/engines/lyrics/LyricTimeline'
import type { Song } from '../types'

const SAMPLE_RATE = 44100
const MASTER_GAIN = 0.34

// Track 1: 80 BPM -> beat = 0.75s, bar = 3.0s (matches TRACK_1_BAR_SECONDS)
const CHORDS_TRACK_1: number[][] = [
  [57, 60, 64, 67], // Am7
  [53, 57, 60, 64], // Fmaj7
  [48, 55, 60, 64], // C
  [55, 59, 62, 67], // G6
]
const MELODY_TRACK_1 = [69, 72, 74, 76, 79, 76, 74, 72]

// Track 2: 75 BPM -> beat = 0.80s, bar = 3.2s (matches TRACK_2_BAR_SECONDS)
const CHORDS_TRACK_2: number[][] = [
  [52, 59, 62, 66], // Em9
  [48, 55, 59, 64], // Cmaj7
  [55, 59, 62, 67], // G
  [50, 57, 62, 66], // D
]
const MELODY_TRACK_2 = [71, 74, 76, 79, 83, 79, 76, 74]

const midiToHz = (note: number) => 440 * Math.pow(2, (note - 69) / 12)

const renderedTracks = new Map<string, Promise<AudioBuffer>>()

/**
 * Renders an original built-in Web Audio arrangement offline with a pitched
 * lead voice triggered on every word's exact start/end timestamp so the music
 * and word stars stay 100% locked across pause, resume, and seeking.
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
  const bpm = isSecondTrack ? 75 : 80
  const beat = 60 / bpm
  const barLength = beat * 4
  const chords = isSecondTrack ? CHORDS_TRACK_2 : CHORDS_TRACK_1
  const melody = isSecondTrack ? MELODY_TRACK_2 : MELODY_TRACK_1

  const master = context.createGain()
  master.gain.setValueAtTime(MASTER_GAIN, 0)
  master.gain.setValueAtTime(MASTER_GAIN, Math.max(0, duration - 2.4))
  master.gain.linearRampToValueAtTime(0, duration)
  master.connect(context.destination)

  const noise = createNoiseBuffer(context)
  const bars = Math.ceil(duration / barLength)

  for (let bar = 0; bar < bars; bar++) {
    const time = bar * barLength
    const section = sectionAtTime(song, time + 0.05)?.kind ?? 'intro'
    scheduleBar({ context, out: master, noise, bar, time, beat, barLength, chords, section, isSecondTrack })
  }

  // Schedule a clear, warm melodic lead phrase on every individual word's exact timestamp
  for (let i = 0; i < song.words.length; i++) {
    const word = song.words[i]
    if (word.start >= duration - 0.1) continue
    const section = sectionAtTime(song, word.start + 0.01)?.kind ?? 'verse'
    const barIdx = Math.floor(word.start / barLength)
    const chord = chords[barIdx % chords.length]
    const scaleNote = melody[(i + word.lineIndex) % melody.length]
    const octaveShift = section === 'chorus' ? 12 : 0
    const rootShift = chord[0] % 12
    const freq = midiToHz(scaleNote + Math.round((rootShift - 9) * 0.25) + octaveShift)
    const noteLength = Math.max(0.12, Math.min(word.end - word.start, 1.4))
    leadVoice(context, master, freq, word.start, noteLength, section === 'chorus' ? 0.13 : 0.1)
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

  const padCutoff = isChorus ? 1850 : 950
  for (const note of chord) {
    pad(context, out, midiToHz(note), time, barLength + 0.15, isSecondTrack ? 0.048 : 0.052, padCutoff)
  }

  if (isSecondTrack) {
    bell(context, out, midiToHz(chord[0] + 12), time, 0.048)
    if (isVerse || isChorus) {
      const pattern = [0, 2, 1, 3, 2, 1]
      for (let step = 0; step < 6; step++) {
        const note = chord[pattern[step % pattern.length]] + 12
        pluck(context, out, midiToHz(note), time + step * (barLength / 6), isChorus ? 0.045 : 0.028)
      }
    }
    if (isChorus) {
      kick(context, out, time, 0.65)
      kick(context, out, time + 2 * beat, 0.6)
      for (let eighth = 0; eighth < 8; eighth++) {
        hat(context, out, noise, time + eighth * (beat / 2), eighth % 2 === 0 ? 0.6 : 0.3)
      }
    }
    return
  }

  if (isChorus) {
    for (let b = 0; b < 4; b++) {
      kick(context, out, time + b * beat, 0.9)
    }
    for (let eighth = 0; eighth < 8; eighth++) {
      hat(context, out, noise, time + eighth * (beat / 2), eighth % 2 === 0 ? 0.85 : 0.45)
    }
  } else if (isVerse) {
    kick(context, out, time, 0.48)
    kick(context, out, time + 2 * beat, 0.48)
  }

  if (isChorus || isBridge) {
    const octave = isChorus ? 12 : 0
    const pattern = [0, 1, 2, 1]
    for (let eighth = 0; eighth < 8; eighth++) {
      const note = chord[pattern[eighth % pattern.length]] + 12 + octave
      pluck(context, out, midiToHz(note), time + eighth * (beat / 2), isChorus ? 0.042 : 0.03)
    }
  }

  if (isBridge) {
    bell(context, out, midiToHz(chord[0] + 24), time, 0.06)
    bell(context, out, midiToHz(chord[2] + 12), time + 2 * beat, 0.045)
  }
}

function leadVoice(
  context: BaseAudioContext,
  out: AudioNode,
  frequency: number,
  start: number,
  length: number,
  peak: number,
) {
  const filter = context.createBiquadFilter()
  filter.type = 'lowpass'
  filter.frequency.value = 2100
  filter.Q.value = 1.2

  const gain = context.createGain()
  const attack = Math.min(0.025, length * 0.25)
  const release = Math.min(0.11, length * 0.4)
  gain.gain.setValueAtTime(0.0001, start)
  gain.gain.exponentialRampToValueAtTime(peak, start + attack)
  gain.gain.setValueAtTime(peak * 0.82, Math.max(start + attack, start + length - release))
  gain.gain.exponentialRampToValueAtTime(0.0001, start + length)

  filter.connect(gain)
  gain.connect(out)

  const mainOsc = context.createOscillator()
  mainOsc.type = 'triangle'
  mainOsc.frequency.value = frequency

  const warmOsc = context.createOscillator()
  warmOsc.type = 'sine'
  warmOsc.frequency.value = frequency * 2
  const overtoneGain = context.createGain()
  overtoneGain.gain.value = 0.22

  mainOsc.connect(filter)
  warmOsc.connect(overtoneGain)
  overtoneGain.connect(filter)

  mainOsc.start(start)
  mainOsc.stop(start + length + 0.04)
  warmOsc.start(start)
  warmOsc.stop(start + length + 0.04)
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
  envelope.gain.exponentialRampToValueAtTime(peak, start + 0.7)
  envelope.gain.setValueAtTime(peak, Math.max(start + 0.75, start + length - 0.5))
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
  gain.gain.setValueAtTime(0.85 * amount, time)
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
  gain.gain.setValueAtTime(0.09 * amount, time)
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
