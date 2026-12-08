'use client'

import { useRef, type ReactNode } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  ListMusic,
  Pause,
  Play,
  RotateCcw,
  Settings2,
  SkipBack,
  SkipForward,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import { MODES } from '@/lib/lyricverse/constellation/layout'
import { MODE_LABELS } from '@/lib/lyricverse/constellation/palettes'
import {
  exitExperience,
  nextTrack,
  previousTrack,
  restartPlayback,
  seekTo,
  setVolume,
  togglePlayback,
} from '@/lib/lyricverse/session'
import { updateUi, usePlaybackState, useSong, useUiState } from '@/lib/lyricverse/state'
import { nextLineStart, previousLineStart } from '@/lib/lyricverse/timeline'
import { useActivityVisibility } from '../hooks/use-activity-visibility'
import { cn } from '@/lib/utils'

const DEFAULT_VOLUME = 0.9
const IDLE_HIDE_MS = 3200

export function PlayerControls() {
  const ui = useUiState()
  const song = useSong()
  const playback = usePlaybackState()
  const { visible, wake } = useActivityVisibility(IDLE_HIDE_MS, ui.sheetOpen || ui.settingsOpen)
  const lastAudibleVolume = useRef(DEFAULT_VOLUME)

  const hasSource = playback.kind !== null
  const isPlaying = playback.status === 'playing'
  const isLoading = playback.status === 'loading'
  const muted = ui.volume === 0
  const nextLine = nextLineStart(song, playback.time)

  function toggleMute() {
    if (muted) {
      void setVolume(lastAudibleVolume.current || DEFAULT_VOLUME)
      return
    }
    lastAudibleVolume.current = ui.volume
    void setVolume(0)
  }

  function cycleConstellationMode() {
    const idx = MODES.indexOf(ui.mode)
    const nextMode = MODES[(idx + 1) % MODES.length]
    void updateUi({ mode: nextMode })
  }

  return (
    <>
      <button
        type="button"
        onClick={wake}
        aria-label="Show controls"
        className={cn(
          'fixed right-5 bottom-5 z-30 grid size-12 place-items-center rounded-full border border-star-glow/25 bg-void-black/80 text-star-glow transition-opacity md:hidden',
          visible ? 'pointer-events-none opacity-0' : 'opacity-100',
        )}
      >
        <Play className="size-4 fill-current" aria-hidden="true" />
      </button>

      <div
        className={cn(
          'fixed inset-x-0 bottom-0 z-30 flex justify-center px-3 pb-[max(1rem,env(safe-area-inset-bottom))] transition-opacity duration-700',
          visible ? 'opacity-100' : 'pointer-events-none opacity-0',
        )}
      >
        <div className="flex w-full max-w-2xl flex-col gap-3 rounded-3xl border border-white/10 bg-void-black/80 px-4 py-3 shadow-2xl md:px-6">
          <div className="flex items-center justify-between gap-3 text-xs text-stellar-white/70">
            <p className="flex min-w-0 items-baseline gap-2">
              <span className="truncate font-medium text-stellar-white">{playback.title || 'No source playing'}</span>
              {song.artist && <span className="truncate text-stellar-white/55">{`· ${song.artist}`}</span>}
              {playback.kind && (
                <span className="hidden shrink-0 text-star-glow/80 sm:inline">
                  {playback.kind === 'demo'
                    ? 'Built-in demo'
                    : playback.kind === 'youtube'
                      ? 'YouTube audio'
                      : 'Local audio'}
                </span>
              )}
            </p>
            <p className="shrink-0 tabular-nums">
              {formatTime(playback.time)} / {playback.duration ? formatTime(playback.duration) : '--:--'}
            </p>
          </div>

          <label className="sr-only" htmlFor="lv-seek">
            Seek
          </label>
          <input
            id="lv-seek"
            type="range"
            min={0}
            max={playback.duration ?? 0}
            step={0.05}
            value={Math.min(playback.time, playback.duration ?? 0)}
            disabled={!hasSource || !playback.duration}
            onChange={(event) => void seekTo(Number(event.target.value))}
            className="w-full accent-star-glow disabled:opacity-40"
          />

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              <ControlButton label="Music sources" onClick={() => void updateUi({ sheetOpen: true })}>
                <ListMusic />
              </ControlButton>
              <ControlButton label="Restart track" disabled={!hasSource} onClick={() => void restartPlayback()}>
                <RotateCcw />
              </ControlButton>
              <button
                type="button"
                aria-label={`Switch constellation mode (${MODE_LABELS[ui.mode]})`}
                title={`Mode: ${MODE_LABELS[ui.mode]}`}
                onClick={cycleConstellationMode}
                className="flex h-10 items-center gap-1.5 rounded-full border border-white/10 px-2.5 text-xs text-stellar-white/80 transition hover:border-star-glow/40 hover:bg-white/5 hover:text-stellar-white focus-visible:outline-2 focus-visible:outline-star-glow"
              >
                <Sparkles className="size-3.5 text-star-glow" aria-hidden="true" />
                <span className="hidden sm:inline">{MODE_LABELS[ui.mode]}</span>
              </button>
            </div>

            <div className="flex items-center gap-1 md:gap-1.5">
              <ControlButton label="Previous track" onClick={() => void previousTrack()}>
                <ChevronLeft />
              </ControlButton>
              <ControlButton
                label="Previous line"
                disabled={!hasSource}
                onClick={() => void seekTo(previousLineStart(song, playback.time))}
              >
                <SkipBack />
              </ControlButton>
              <button
                type="button"
                aria-label={isPlaying ? 'Pause' : 'Play'}
                disabled={!hasSource || isLoading}
                onClick={() => void togglePlayback()}
                className="grid size-12 place-items-center rounded-full bg-stellar-white text-void-black transition hover:bg-star-glow focus-visible:outline-2 focus-visible:outline-star-glow disabled:opacity-40"
              >
                {isPlaying ? (
                  <Pause className="size-5 fill-current" aria-hidden="true" />
                ) : (
                  <Play className="size-5 fill-current" aria-hidden="true" />
                )}
              </button>
              <ControlButton
                label="Next line"
                disabled={!hasSource || nextLine === null}
                onClick={() => {
                  if (nextLine !== null) void seekTo(nextLine)
                }}
              >
                <SkipForward />
              </ControlButton>
              <ControlButton label="Next track" onClick={() => void nextTrack()}>
                <ChevronRight />
              </ControlButton>
            </div>

            <div className="flex items-center gap-1 md:gap-1.5">
              <input
                type="range"
                aria-label="Volume"
                min={0}
                max={1}
                step={0.05}
                value={ui.volume}
                onChange={(event) => void setVolume(Number(event.target.value))}
                className="hidden w-20 accent-star-glow md:block"
              />
              <ControlButton label={muted ? 'Unmute' : 'Mute'} onClick={toggleMute}>
                {muted ? <VolumeX /> : <Volume2 />}
              </ControlButton>
              <ControlButton
                label={ui.lyricsVisible ? 'Hide constellation labels' : 'Show constellation labels'}
                pressed={ui.lyricsVisible}
                onClick={() => void updateUi({ lyricsVisible: !ui.lyricsVisible })}
              >
                {ui.lyricsVisible ? <Eye /> : <EyeOff />}
              </ControlButton>
              <ControlButton label="Settings" onClick={() => void updateUi({ settingsOpen: true })}>
                <Settings2 />
              </ControlButton>
              <ControlButton label="Leave the universe" onClick={() => void exitExperience()}>
                <X />
              </ControlButton>
            </div>
          </div>
        </div>
      </div>
    </>
  )
}

function ControlButton({
  label,
  onClick,
  disabled,
  pressed,
  children,
}: {
  label: string
  onClick: () => void
  disabled?: boolean
  pressed?: boolean
  children: ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={pressed}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="grid size-10 place-items-center rounded-full text-stellar-white/80 transition hover:bg-white/10 hover:text-stellar-white focus-visible:outline-2 focus-visible:outline-star-glow disabled:opacity-35 [&_svg]:size-4"
    >
      <span aria-hidden="true" className="contents">
        {children}
      </span>
    </button>
  )
}

function formatTime(seconds: number) {
  const whole = Math.max(0, Math.floor(seconds))
  const minutes = Math.floor(whole / 60)
  const remainder = (whole % 60).toString().padStart(2, '0')
  return `${minutes}:${remainder}`
}
