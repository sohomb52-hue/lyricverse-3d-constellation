'use client'

import { useEffect, useRef, useState } from 'react'
import { Maximize2, Minimize2, PlaySquare, RotateCw } from 'lucide-react'
import { registerYouTubePlayerHost } from '@/lib/lyricverse/playback/youtube-source'
import { retryActiveYouTubeVideo } from '@/lib/lyricverse/session'
import { updateUi, useSong, useSynchronizerSnapshot } from '@/lib/lyricverse/state'

/**
 * Keeps the official YouTube embedded player mounted and visible inside the
 * Experience view whenever a YouTube track is loaded — respecting YouTube IFrame
 * guidelines and keeping playback available even when no authorised transcript exists.
 */
export function YouTubePlayerHost() {
  const song = useSong()
  const snap = useSynchronizerSnapshot()
  const slotRef = useRef<HTMLDivElement>(null)
  const [compact, setCompact] = useState(false)
  const [retrying, setRetrying] = useState(false)

  const isYouTube = song.origin === 'youtube' || snap.activeKind === 'youtube'

  useEffect(() => {
    if (isYouTube && slotRef.current) {
      registerYouTubePlayerHost(slotRef.current)
      return () => registerYouTubePlayerHost(null)
    }
    registerYouTubePlayerHost(null)
    return undefined
  }, [isYouTube])

  if (!isYouTube) return null

  const videoTitle = snap.youtubeVideo?.title || song.title
  const channel = snap.youtubeVideo?.channelTitle || song.artist
  const playerError = snap.error

  async function handleRetry() {
    if (retrying) return
    setRetrying(true)
    try {
      await retryActiveYouTubeVideo()
    } finally {
      setRetrying(false)
    }
  }

  return (
    <aside
      aria-label="Official YouTube Player"
      className={`fixed top-4 right-4 z-20 flex flex-col overflow-hidden rounded-2xl border border-star-glow/25 bg-void-black/95 shadow-2xl transition-all ${
        compact ? 'w-56' : 'w-72 sm:w-80'
      }`}
    >
      <div className="flex items-center justify-between gap-2 border-b border-white/10 px-3 py-2 text-xs">
        <div className="flex min-w-0 items-center gap-1.5">
          <PlaySquare className="size-3.5 shrink-0 text-star-glow" aria-hidden="true" />
          <span className="truncate font-medium text-stellar-white">{videoTitle}</span>
        </div>
        <button
          type="button"
          onClick={() => setCompact((prev) => !prev)}
          aria-label={compact ? 'Expand YouTube player' : 'Compact YouTube player'}
          className="grid size-6 shrink-0 place-items-center rounded-md text-stellar-white/65 transition hover:bg-white/10 hover:text-stellar-white"
        >
          {compact ? <Maximize2 className="size-3.5" /> : <Minimize2 className="size-3.5" />}
        </button>
      </div>

      {/* Persistent non-hidden iframe host owned exclusively by YT.Player */}
      <div className={`relative w-full bg-black ${compact ? 'aspect-video h-28' : 'aspect-video'}`}>
        <div ref={slotRef} className="size-full" />

        {playerError && (
          <div
            role="alert"
            className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 bg-void-black/92 p-3 text-center"
          >
            <p className="line-clamp-3 text-xs leading-relaxed text-red-200">{playerError}</p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                disabled={retrying}
                onClick={() => void handleRetry()}
                className="inline-flex items-center gap-1.5 rounded-full bg-stellar-white px-3 py-1 text-[11px] font-medium text-void-black transition hover:bg-star-glow disabled:opacity-50"
              >
                <RotateCw className="size-3" aria-hidden="true" />
                <span>{retrying ? 'Retrying...' : 'Retry'}</span>
              </button>
              <button
                type="button"
                onClick={() => void updateUi({ sheetOpen: true })}
                className="rounded-full border border-white/20 px-3 py-1 text-[11px] text-stellar-white/85 transition hover:border-star-glow hover:text-stellar-white"
              >
                Sources
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="flex items-center justify-between gap-2 px-3 py-1.5 text-[11px] text-stellar-white/65">
        <span className="truncate">{channel || 'Official YouTube Embed'}</span>
        <span className="shrink-0 font-mono text-[10px] text-star-glow/90">
          {snap.timingMethod === 'lrc-word'
            ? 'Enhanced LRC'
            : snap.timingMethod === 'lrc-line'
              ? 'LRC Approx'
              : snap.discoveryState === 'WORD_TIMING'
                ? 'Word Sync'
                : snap.discoveryState === 'LINE_TIMING'
                  ? 'Line Fallback'
                  : 'No Lyrics'}
        </span>
      </div>
    </aside>
  )
}
