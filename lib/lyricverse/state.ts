import useSWR, { mutate } from 'swr'
import { emptySong } from './song'
import type { ConstellationMode, EffectSettings, QualitySetting, Song, ThemeId } from './types'

export type PlaybackStatus = 'idle' | 'loading' | 'playing' | 'paused' | 'error'

export interface PlaybackState {
  status: PlaybackStatus
  time: number
  duration: number | null
  title: string
  kind: 'demo' | 'youtube' | null
  error: string | null
}

export interface UiState {
  phase: 'intro' | 'experience'
  mode: ConstellationMode
  theme: ThemeId
  quality: QualitySetting
  reduceMotion: boolean | null
  lyricsVisible: boolean
  controlsVisible: boolean
  sheetOpen: boolean
  settingsOpen: boolean
  effects: EffectSettings
  /** 0 = muted, 1 = full. Applied to whichever source is active. */
  volume: number
  /** Scales how far the camera travels between lyric moments. */
  cameraIntensity: number
  /** Scales the amplitude of ripples, pulses and cosmic effects. */
  animationIntensity: number
}

export const UI_KEY = 'lyricverse:ui'
export const PLAYBACK_KEY = 'lyricverse:playback'
export const SONG_KEY = 'lyricverse:song'
export const FOCUS_KEY = 'lyricverse:focus'

export interface FocusedWord {
  index: number
  text: string
  /** Playback time when the star was clicked; the highlight fades from here. */
  pickedAt: number
}

export const DEFAULT_EFFECTS: EffectSettings = {
  nebula: true,
  shootingStars: true,
  supernova: true,
  aurora: true,
  gravity: true,
  floatingObjects: true,
}

export const DEFAULT_UI: UiState = {
  phase: 'intro',
  mode: 'sequential',
  theme: 'deep-space',
  quality: 'auto',
  reduceMotion: null,
  lyricsVisible: true,
  controlsVisible: true,
  sheetOpen: false,
  settingsOpen: false,
  effects: DEFAULT_EFFECTS,
  volume: 0.9,
  cameraIntensity: 1,
  animationIntensity: 1,
}

export const DEFAULT_PLAYBACK: PlaybackState = {
  status: 'idle',
  time: 0,
  duration: null,
  title: '',
  kind: null,
  error: null,
}

export function useUiState() {
  const { data = DEFAULT_UI } = useSWR<UiState>(UI_KEY, null, { fallbackData: DEFAULT_UI })
  return data
}

export function usePlaybackState() {
  const { data = DEFAULT_PLAYBACK } = useSWR<PlaybackState>(PLAYBACK_KEY, null, { fallbackData: DEFAULT_PLAYBACK })
  return data
}

const EMPTY_SONG = emptySong()

export function useSong() {
  const { data = EMPTY_SONG } = useSWR<Song>(SONG_KEY, null, { fallbackData: EMPTY_SONG })
  return data
}

export function updateUi(patch: Partial<UiState>) {
  return mutate<UiState>(
    UI_KEY,
    (previous) => ({ ...(previous ?? DEFAULT_UI), ...patch }),
    { revalidate: false },
  )
}

export function updateEffects(patch: Partial<EffectSettings>) {
  return mutate<UiState>(
    UI_KEY,
    (previous) => {
      const current = previous ?? DEFAULT_UI
      return { ...current, effects: { ...current.effects, ...patch } }
    },
    { revalidate: false },
  )
}

export function updatePlayback(patch: Partial<PlaybackState>) {
  return mutate<PlaybackState>(
    PLAYBACK_KEY,
    (previous) => ({ ...(previous ?? DEFAULT_PLAYBACK), ...patch }),
    { revalidate: false },
  )
}

export function setSong(song: Song) {
  return mutate<Song>(SONG_KEY, song, { revalidate: false })
}

export function useFocusedWord() {
  const { data = null } = useSWR<FocusedWord | null>(FOCUS_KEY, null, { fallbackData: null })
  return data
}

export function setFocusedWord(word: FocusedWord | null) {
  return mutate<FocusedWord | null>(FOCUS_KEY, word, { revalidate: false })
}
