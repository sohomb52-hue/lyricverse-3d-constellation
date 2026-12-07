'use client'

import { useEffect, useRef } from 'react'
import { PALETTES } from '@/lib/lyricverse/constellation/palettes'
import { setVolume } from '@/lib/lyricverse/session'
import { updateUi, usePlaybackState, useUiState } from '@/lib/lyricverse/state'
import { cn } from '@/lib/utils'
import { AuthProvider, useAuth } from './auth/auth-context'
import { CosmosCanvas } from './cosmos/cosmos-canvas'
import { VoidIntro } from './intro/void-intro'
import { LyricHud } from './hud/lyric-hud'
import { PlayerControls } from './controls/player-controls'
import { MediaSheet } from './sheets/media-sheet'
import { SettingsSheet } from './sheets/settings-sheet'

const MEDIA_HOST_ID = 'lyricverse-media-host'

export function LyricverseApp() {
  return (
    <AuthProvider>
      <PreferencesSync />
      <LyricverseShell />
    </AuthProvider>
  )
}

function LyricverseShell() {
  const ui = useUiState()
  const palette = PALETTES[ui.theme]

  return (
    <main className="relative h-dvh w-full overflow-hidden" style={{ backgroundColor: palette.backdrop }}>
      {ui.phase === 'intro' ? <VoidIntro /> : <Experience />}
    </main>
  )
}

function PreferencesSync() {
  const { user, getToken } = useAuth()
  const ui = useUiState()
  const hydratedUidRef = useRef<string | null>(null)
  const skipNextSaveRef = useRef(false)

  useEffect(() => {
    let active = true
    if (!user) {
      hydratedUidRef.current = null
      return
    }

    const uid = user.uid
    if (hydratedUidRef.current === uid) return

    ;(async () => {
      try {
        const token = await getToken()
        if (!token || !active) return
        const res = await fetch('/api/preferences', {
          headers: { Authorization: `Bearer ${token}` },
        })
        if (!res.ok || !active) return
        const data = (await res.json()) as {
          preferences?: {
            mode: typeof ui.mode
            theme: typeof ui.theme
            quality: typeof ui.quality
            lyricsVisible: boolean
            effects: typeof ui.effects
            volume: number
            cameraIntensity: number
            animationIntensity: number
          } | null
        }
        if (!active) return
        hydratedUidRef.current = uid
        if (data.preferences) {
          skipNextSaveRef.current = true
          await updateUi({
            mode: data.preferences.mode,
            theme: data.preferences.theme,
            quality: data.preferences.quality,
            lyricsVisible: data.preferences.lyricsVisible,
            effects: data.preferences.effects,
            cameraIntensity: data.preferences.cameraIntensity,
            animationIntensity: data.preferences.animationIntensity,
          })
          await setVolume(data.preferences.volume)
        }
      } catch (error) {
        console.error('Could not load saved preferences:', error)
      }
    })()

    return () => {
      active = false
    }
  }, [user, getToken, ui])

  useEffect(() => {
    if (!user || hydratedUidRef.current !== user.uid) return
    if (skipNextSaveRef.current) {
      skipNextSaveRef.current = false
      return
    }

    const timer = setTimeout(async () => {
      try {
        const token = await getToken()
        if (!token) return
        await fetch('/api/preferences', {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            mode: ui.mode,
            theme: ui.theme,
            quality: ui.quality,
            lyricsVisible: ui.lyricsVisible,
            effects: ui.effects,
            volume: ui.volume,
            cameraIntensity: ui.cameraIntensity,
            animationIntensity: ui.animationIntensity,
          }),
        })
      } catch (error) {
        console.error('Could not save preferences:', error)
      }
    }, 600)

    return () => clearTimeout(timer)
  }, [
    user,
    getToken,
    ui.mode,
    ui.theme,
    ui.quality,
    ui.lyricsVisible,
    ui.effects,
    ui.volume,
    ui.cameraIntensity,
    ui.animationIntensity,
  ])

  return null
}

function Experience() {
  return (
    <>
      <CosmosCanvas />
      <LyricHud />
      <PlayerControls />
      <MediaSheet />
      <SettingsSheet />
      <MediaHost />
    </>
  )
}

/** Stable container the YouTube adapter mounts into, so the player survives React re-renders. */
function MediaHost() {
  const playback = usePlaybackState()
  const showingVideo = playback.kind === 'youtube'

  return (
    <div
      id={MEDIA_HOST_ID}
      className={cn(
        showingVideo
          ? 'fixed right-4 bottom-28 z-20 aspect-video w-72 overflow-hidden rounded-xl border border-white/10 shadow-2xl [&_iframe]:size-full'
          : 'sr-only',
      )}
    />
  )
}
