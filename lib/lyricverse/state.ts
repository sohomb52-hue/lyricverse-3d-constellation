import { useSyncExternalStore } from 'react'
import useSWR, { mutate } from 'swr'
import { lyricSynchronizer } from '@/src/engines/lyrics/LyricSynchronizer'
import type { SynchronizerSnapshot } from '@/src/engines/lyrics/types'
import { createEmptySong } from '@/src/engines/lyrics/LyricParser'
import type { ConstellationMode, EffectSettings, QualitySetting, Song, ThemeId } from './types'

export type PlaybackStatus = 'idle' | 'loading' | 'playing' | 'paused' | 'ended' | 'error'

export interface PlaybackState {
  status: PlaybackStatus
  time: number
  duration: number | null
  title: string
  kind: 'demo' | 'audio' | null
  error: string | null
  playbackRate: number
  activeTrackId: string
  currentWordIndex: number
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
  volume: number
  cameraIntensity: number
  animationIntensity: number
}

export const UI_KEY = 'lyricverse:ui'
export const SONG_KEY = 'lyricverse:song'
export const FOCUS_KEY = 'lyricverse:focus'

export interface FocusedWord {
  index: number
  text: string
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

const subscribeSync = (listener: () => void) => lyricSynchronizer.subscribe(listener)
const getSnapshotSync = () => lyricSynchronizer.getSnapshot()

export function useSynchronizerSnapshot(): SynchronizerSnapshot {
  return useSyncExternalStore(subscribeSync, getSnapshotSync, getSnapshotSync)
}

export function useUiState() {
  const { data = DEFAULT_UI } = useSWR<UiState>(UI_KEY, null, { fallbackData: DEFAULT_UI })
  return data
}

export function usePlaybackState(): PlaybackState {
  const snap = useSynchronizerSnapshot()
  return {
    status: snap.status,
    time: snap.currentTime,
    duration: snap.duration,
    title: snap.activeTrackTitle,
    kind: snap.activeKind,
    error: snap.error,
    playbackRate: snap.playbackRate,
    activeTrackId: snap.activeTrackId,
    currentWordIndex: snap.currentWordIndex,
  }
}

const EMPTY_SONG = createEmptySong()

export function useSong() {
  const { data = EMPTY_SONG } = useSWR<Song>(SONG_KEY, null, { fallbackData: EMPTY_SONG })
  return data
}

export function updateUi(patch: Partial<UiState>) {
  if (patch.mode) {
    lyricSynchronizer.setMode(patch.mode)
  }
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
