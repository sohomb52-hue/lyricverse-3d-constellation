import { useSyncExternalStore } from 'react'
import { createEmptySong } from '@/src/engines/lyrics/LyricParser'
import { lyricSynchronizer } from '@/src/engines/lyrics/LyricSynchronizer'
import type { SynchronizerSnapshot } from '@/src/engines/lyrics/types'
import type { ConstellationMode, EffectSettings, QualitySetting, Song, ThemeId } from './types'

export type PlaybackStatus = 'idle' | 'loading' | 'playing' | 'paused' | 'ended' | 'error'

export interface PlaybackState {
  status: PlaybackStatus
  time: number
  duration: number | null
  title: string
  kind: 'demo' | 'audio' | 'youtube' | null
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
  tutorialOpen: boolean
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
  mode: 'organic',
  theme: 'deep-space',
  quality: 'auto',
  reduceMotion: null,
  lyricsVisible: true,
  controlsVisible: true,
  sheetOpen: false,
  settingsOpen: false,
  tutorialOpen: false,
  effects: DEFAULT_EFFECTS,
  volume: 0.9,
  cameraIntensity: 1,
  animationIntensity: 1,
}

function createStore<T>(initialValue: T) {
  let value = initialValue
  const listeners = new Set<() => void>()
  return {
    getSnapshot: () => value,
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    set: (next: T | ((prev: T) => T)) => {
      value = typeof next === 'function' ? (next as (prev: T) => T)(value) : next
      for (const listener of listeners) {
        listener()
      }
      return value
    },
  }
}

const EMPTY_SONG = createEmptySong()
const uiStore = createStore<UiState>(DEFAULT_UI)
const songStore = createStore<Song>(EMPTY_SONG)
const focusStore = createStore<FocusedWord | null>(null)

const subscribeSync = (listener: () => void) => lyricSynchronizer.subscribe(listener)
const getSnapshotSync = () => lyricSynchronizer.getSnapshot()

export function useSynchronizerSnapshot(): SynchronizerSnapshot {
  return useSyncExternalStore(subscribeSync, getSnapshotSync, getSnapshotSync)
}

export function useUiState(): UiState {
  return useSyncExternalStore(uiStore.subscribe, uiStore.getSnapshot, () => DEFAULT_UI)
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

export function useSong(): Song {
  return useSyncExternalStore(songStore.subscribe, songStore.getSnapshot, () => EMPTY_SONG)
}

export function updateUi(patch: Partial<UiState>) {
  if (patch.mode) {
    lyricSynchronizer.setMode(patch.mode)
  }
  return Promise.resolve(uiStore.set((previous) => ({ ...previous, ...patch })))
}

export function updateEffects(patch: Partial<EffectSettings>) {
  return Promise.resolve(
    uiStore.set((previous) => ({
      ...previous,
      effects: { ...previous.effects, ...patch },
    })),
  )
}

export function setSong(song: Song) {
  return Promise.resolve(songStore.set(song))
}

export function useFocusedWord(): FocusedWord | null {
  return useSyncExternalStore(focusStore.subscribe, focusStore.getSnapshot, () => null)
}

export function setFocusedWord(word: FocusedWord | null) {
  return Promise.resolve(focusStore.set(word))
}
