'use client'

import { useEffect } from 'react'
import { PALETTES } from '@/lib/lyricverse/constellation/palettes'
import { DEMO_DURATION, DEMO_SONG } from '@/lib/lyricverse/demo-song'
import { prefetchDemoTrack } from '@/lib/lyricverse/playback/demo-track'
import { usePlaybackState, useUiState } from '@/lib/lyricverse/state'
import { cn } from '@/lib/utils'
import { CosmosCanvas } from './cosmos/cosmos-canvas'
import { VoidIntro } from './intro/void-intro'
import { LyricHud } from './hud/lyric-hud'
import { SyncDebugPanel } from './hud/sync-debug-panel'
import { PlayerControls } from './controls/player-controls'
import { MediaSheet } from './sheets/media-sheet'
import { SettingsSheet } from './sheets/settings-sheet'

const MEDIA_HOST_ID = 'lyricverse-media-host'

export function LyricverseApp() {
  const ui = useUiState()
  const palette = PALETTES[ui.theme]

  useEffect(() => {
    prefetchDemoTrack(DEMO_SONG, DEMO_DURATION)
  }, [])

  return (
    <main className="relative h-dvh w-full overflow-hidden" style={{ backgroundColor: palette.backdrop }}>
      {ui.phase === 'intro' ? (
        <VoidIntro />
      ) : (
        <Experience />
      )}
    </main>
  )
}

function Experience() {
  return (
    <>
      <CosmosCanvas />
      <LyricHud />
      {process.env.NODE_ENV !== 'production' && <SyncDebugPanel />}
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
