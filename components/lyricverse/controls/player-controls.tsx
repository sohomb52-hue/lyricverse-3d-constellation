'use client'

import { useRef, type ReactNode } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  HelpCircle,
  ListMusic,
  Pause,
  Play,
  RotateCcw,
  Settings2,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import { MODES } from '@/lib/lyricverse/constellation/layout'
import { MODE_DESCRIPTIONS, MODE_LABELS } from '@/lib/lyricverse/constellation/palettes'
import {
  exitExperience,
  nextTrack,
  previousTrack,
  restartPlayback,
  seekTo,
  setPlaybackRate,
  setVolume,
  togglePlayback,
} from '@/lib/lyricverse/session'
import { updateUi, usePlaybackState, useSong, useUiState } from '@/lib/lyricverse/state'
import { nextLineStart, previousLineStart } from '@/lib/lyricverse/timeline'
import { useActivityVisibility } from '../hooks/use-activity-visibility'
import { cn } from '@/lib/utils'

const DEFAULT_VOLUME = 0.9
const IDLE_HIDE_MS = 25000
const PLAYBACK_SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2] as const

export function PlayerControls() {
  const ui = useUiState()
  const song = useSong()
  const playback = usePlaybackState()
  const { visible, wake } = useActivityVisibility(
    IDLE_HIDE_MS,
    ui.sheetOpen || ui.settingsOpen || ui.tutorialOpen,
  )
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
          'fixed inset-x-0 bottom-0 z-30 flex justify-center px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] transition-opacity duration-700',
          visible ? 'opacity-100' : 'pointer-events-none opacity-0',
        )}
      >
        <div className="flex w-full max-w-3xl flex-col gap-2 rounded-2xl border border-white/10 bg-void-black/92 px-3.5 py-2.5 shadow-2xl md:gap-2.5 md:px-5 md:py-3">
          {/* Top metadata + mode selector + speed + time */}
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 text-xs text-stellar-white/70">
            <p className="flex min-w-0 items-baseline gap-1.5">
              <span className="max-w-[180px] truncate font-medium text-stellar-white sm:max-w-[220px]">
                {playback.title || 'No source playing'}
              </span>
              {song.artist && (
                <span className="hidden truncate text-stellar-white/55 sm:inline">{`· ${song.artist}`}</span>
              )}
              {playback.kind && (
                <span className="hidden shrink-0 text-star-glow/80 lg:inline">
                  {playback.kind === 'demo'
                    ? '· Demo Timing'
                    : song.timingMethod === 'lrc-word'
                      ? '· Enhanced LRC'
                      : song.timingMethod === 'lrc-line'
                        ? '· Synced LRC'
                        : playback.kind === 'youtube'
                          ? song.discoveryState === 'WORD_TIMING'
                            ? '· YouTube Word Sync'
                            : song.discoveryState === 'LINE_TIMING'
                              ? '· YouTube Line Fallback'
                              : '· YouTube Video'
                          : song.timingMethod === 'accurate-alignment'
                            ? '· Accurate Alignment'
                            : '· Manual Timing'}
                </span>
              )}
            </p>

            <div className="flex items-center gap-2">
              <div
                role="group"
                aria-label="Constellation mode"
                className="flex items-center gap-0.5 rounded-lg border border-white/10 bg-white/[0.03] p-0.5"
              >
                {MODES.map((mode) => {
                  const active = ui.mode === mode
                  return (
                    <button
                      key={mode}
                      type="button"
                      aria-pressed={active}
                      title={MODE_DESCRIPTIONS[mode]}
                      onClick={() => void updateUi({ mode })}
                      className={cn(
                        'shrink-0 whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-medium transition focus-visible:outline-2 focus-visible:outline-star-glow sm:px-2.5',
                        active
                          ? 'bg-star-glow/20 text-stellar-white ring-1 ring-star-glow/50'
                          : 'text-stellar-white/65 hover:text-stellar-white',
                      )}
                    >
                      {MODE_LABELS[mode]}
                    </button>
                  )
                })}
              </div>

              <label className="sr-only" htmlFor="lv-speed">
                Playback speed
              </label>
              <select
                id="lv-speed"
                aria-label="Playback speed"
                value={playback.playbackRate}
                onChange={(event) => setPlaybackRate(Number(event.target.value))}
                className="h-7 shrink-0 rounded-lg border border-white/10 bg-void-black/90 px-1.5 text-[11px] font-medium tabular-nums text-stellar-white/85 transition hover:border-star-glow/40 focus-visible:outline-2 focus-visible:outline-star-glow"
              >
                {PLAYBACK_SPEEDS.map((speed) => (
                  <option key={speed} value={speed}>
                    {`${speed}×`}
                  </option>
                ))}
              </select>

              <p className="shrink-0 tabular-nums text-stellar-white/80">
                {formatTime(playback.time)} / {playback.duration ? formatTime(playback.duration) : '--:--'}
              </p>
            </div>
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

          {/* Primary Transport & Actions */}
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 sm:flex-nowrap">
            <div className="flex items-center gap-0.5 sm:gap-1">
              <ControlButton label="Music sources" onClick={() => void updateUi({ sheetOpen: true })}>
                <ListMusic />
              </ControlButton>
              <ControlButton label="Restart track" disabled={!hasSource} onClick={() => void restartPlayback()}>
                <RotateCcw />
              </ControlButton>
            </div>

            <div className="order-first flex w-full items-center justify-center gap-1 sm:order-none sm:w-auto md:gap-1.5">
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
                data-tutorial-target="play-button"
                aria-label={isPlaying ? 'Pause' : 'Play'}
                disabled={!hasSource || isLoading}
                onClick={() => void togglePlayback()}
                className="grid size-10 place-items-center rounded-full bg-stellar-white text-void-black transition hover:bg-star-glow focus-visible:outline-2 focus-visible:outline-star-glow disabled:opacity-40 sm:size-11"
              >
                {isPlaying ? (
                  <Pause className="size-4 fill-current" aria-hidden="true" />
                ) : (
                  <Play className="size-4 fill-current" aria-hidden="true" />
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

            <div className="flex items-center gap-0.5 sm:gap-1 md:gap-1.5">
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
              <ControlButton label="Tutorial" onClick={() => void updateUi({ tutorialOpen: true })}>
                <HelpCircle />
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
      className="grid size-9 place-items-center rounded-full text-stellar-white/80 transition hover:bg-white/10 hover:text-stellar-white focus-visible:outline-2 focus-visible:outline-star-glow disabled:opacity-35 sm:size-10 [&_svg]:size-4"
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
