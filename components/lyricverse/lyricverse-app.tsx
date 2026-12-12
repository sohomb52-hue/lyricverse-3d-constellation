'use client'

import { Component, useEffect, useRef, useState, type ReactNode } from 'react'
import { PALETTES } from '@/lib/lyricverse/constellation/palettes'
import { errorRecoveryManager, type NormalizedRecoveryError } from '@/lib/lyricverse/error-recovery'
import { enterDemo, setVolume } from '@/lib/lyricverse/session'
import { updateUi, useUiState, type UiState } from '@/lib/lyricverse/state'
import { isTutorialCompleted } from '@/lib/lyricverse/tutorial-storage'
import { AuthProvider, useAuth } from './auth/auth-context'
import { CosmosCanvas } from './cosmos/cosmos-canvas'
import { VoidIntro } from './intro/void-intro'
import { LyricHud } from './hud/lyric-hud'
import { PlayerControls } from './controls/player-controls'
import { YouTubePlayerHost } from './player/youtube-player-host'
import { MediaSheet } from './sheets/media-sheet'
import { SettingsSheet } from './sheets/settings-sheet'
import { SyncDebugPanel } from './debug/sync-debug-panel'
import { AriaTutorialModal } from './tutorial/aria-tutorial-modal'

interface BoundaryProps {
  children: ReactNode
  fallbackTitle?: string
  onReset?: () => void
}

interface BoundaryState {
  hasError: boolean
  message: string
}

class SafeRenderBoundary extends Component<BoundaryProps, BoundaryState> {
  state: BoundaryState = { hasError: false, message: '' }

  static getDerivedStateFromError(error: Error): BoundaryState {
    return {
      hasError: true,
      message: error?.message || 'An unexpected display error occurred.',
    }
  }

  componentDidCatch(error: Error) {
    errorRecoveryManager.report(error, {
      source: 'react-boundary',
      fallback: 'The cosmic visualizer encountered an issue. You can retry safely.',
    })
  }

  private handleReset = () => {
    this.setState({ hasError: false, message: '' })
    this.props.onReset?.()
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-void-black/95 p-6 text-center text-stellar-white">
          <div className="flex max-w-md flex-col items-center gap-3 rounded-2xl border border-star-glow/20 bg-deep-navy/85 p-6 shadow-2xl">
            <h2 className="font-heading text-2xl font-normal">
              {this.props.fallbackTitle ?? 'Display paused to recover'}
            </h2>
            <p className="text-sm leading-relaxed text-stellar-white/70">
              {this.state.message || 'Please retry to restore the visualizer. Your music and lyrics are preserved.'}
            </p>
            <button
              type="button"
              onClick={this.handleReset}
              className="rounded-full bg-stellar-white px-5 py-2 text-sm font-medium text-void-black transition hover:bg-star-glow"
            >
              Retry
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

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
  const [globalAlert, setGlobalAlert] = useState<NormalizedRecoveryError | null>(null)

  useEffect(() => {
    const uninstallHandlers = errorRecoveryManager.installGlobalHandlers()
    const unsubscribe = errorRecoveryManager.subscribe((err) => {
      if (err.code !== 'CANCELLED') {
        setGlobalAlert(err)
      }
    })
    return () => {
      unsubscribe()
      uninstallHandlers()
    }
  }, [])

  useEffect(() => {
    if (!globalAlert) return
    const timer = window.setTimeout(() => setGlobalAlert(null), 7000)
    return () => window.clearTimeout(timer)
  }, [globalAlert])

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
      return
    }
    if (!isTutorialCompleted()) {
      void updateUi({ tutorialOpen: true })
    }
  }, [])

  return (
    <main className="relative h-dvh w-full overflow-hidden" style={{ backgroundColor: palette.backdrop }}>
      <SafeRenderBoundary fallbackTitle="Stage recovery">
        {ui.phase === 'intro' ? <VoidIntro /> : <Experience />}
      </SafeRenderBoundary>
      <AriaTutorialModal />

      {globalAlert && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 left-4 z-50 flex max-w-sm items-center gap-3 rounded-xl border border-amber-300/30 bg-void-black/95 px-4 py-2.5 text-xs text-stellar-white shadow-2xl"
        >
          <span className="flex-1 leading-relaxed text-amber-100/95">{globalAlert.userMessage}</span>
          <button
            type="button"
            onClick={() => setGlobalAlert(null)}
            className="shrink-0 rounded-full border border-white/20 px-2.5 py-0.5 text-[11px] text-stellar-white/80 hover:border-white/45 hover:text-stellar-white"
          >
            Dismiss
          </button>
        </div>
      )}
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
        if (process.env.NODE_ENV === 'development') {
          console.error('Could not load saved preferences:', error)
        }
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
        if (process.env.NODE_ENV === 'development') {
          console.error('Could not save preferences:', error)
        }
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
      <SafeRenderBoundary fallbackTitle="Star-chart canvas paused">
        <CosmosCanvas />
      </SafeRenderBoundary>
      <YouTubePlayerHost />
      <LyricHud />
      <PlayerControls />
      <MediaSheet />
      <SettingsSheet />
      <SyncDebugPanel />
    </>
  )
}
