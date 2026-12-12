'use client'

import { useEffect, useRef } from 'react'
import { PALETTES } from '@/lib/lyricverse/constellation/palettes'
import { enterDemo, setVolume } from '@/lib/lyricverse/session'
import { updateUi, useUiState, type UiState } from '@/lib/lyricverse/state'
import { AuthProvider, useAuth } from './auth/auth-context'
import { CosmosCanvas } from './cosmos/cosmos-canvas'
import { VoidIntro } from './intro/void-intro'
import { LyricHud } from './hud/lyric-hud'
import { PlayerControls } from './controls/player-controls'
import { YouTubePlayerHost } from './player/youtube-player-host'
import { MediaSheet } from './sheets/media-sheet'
import { SettingsSheet } from './sheets/settings-sheet'
import { SyncDebugPanel } from './debug/sync-debug-panel'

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

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    if (params.get('autostart') === '1') {
      if (params.get('sheet') === '1') {
        void updateUi({
          phase: 'experience',
          sheetOpen: true,
        })
      } else {
        void enterDemo(0)
      }
    }
  }, [])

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
            mode: UiState['mode']
            theme: UiState['theme']
            quality: UiState['quality']
            lyricsVisible: boolean
            effects: UiState['effects']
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
  }, [user, getToken])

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
      <YouTubePlayerHost />
      <LyricHud />
      <PlayerControls />
      <MediaSheet />
      <SettingsSheet />
      <SyncDebugPanel />
    </>
  )
}
