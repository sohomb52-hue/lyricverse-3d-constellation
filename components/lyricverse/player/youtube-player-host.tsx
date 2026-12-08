'use client'

import { useEffect, useRef, useState } from 'react'
import { Maximize2, Minimize2, PlaySquare } from 'lucide-react'
import { registerYouTubePlayerHost } from '@/lib/lyricverse/playback/youtube-source'
import { useSong, useSynchronizerSnapshot } from '@/lib/lyricverse/state'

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

  return (
    <aside
      aria-label="Official YouTube Player"
      className={`fixed top-4 right-4 z-20 flex flex-col overflow-hidden rounded-2xl border border-star-glow/25 bg-void-black/90 shadow-2xl backdrop-blur-md transition-all ${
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
      <div
        ref={slotRef}
        className={`w-full bg-black ${compact ? 'aspect-video h-28' : 'aspect-video'}`}
      />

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
