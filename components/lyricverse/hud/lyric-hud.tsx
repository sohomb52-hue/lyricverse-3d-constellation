'use client'

import { updateUi, useFocusedWord, useSong, useSynchronizerSnapshot, useUiState } from '@/lib/lyricverse/state'

/**
 * LyricHud intentionally renders NO ordinary karaoke/subtitle overlay.
 * Every lyric word lives directly on its glowing star in the 2D constellation.
 * Only empty/unavailable prompts and clicked-star selection indicators appear here.
 */
export function LyricHud() {
  const ui = useUiState()
  const song = useSong()
  const snap = useSynchronizerSnapshot()
  const focused = useFocusedWord()

  if (!ui.lyricsVisible) return null

  const hasWords = song.words.length > 0

  if (snap.alignmentStatus === 'preprocessing' || snap.alignmentStatus === 'aligning') {
    return (
      <div className="pointer-events-none absolute inset-x-0 bottom-36 z-10 flex flex-col items-center gap-3 px-6 text-center md:bottom-40">
        <p className="rounded-xl border border-white/10 bg-void-black/75 px-4 py-2 text-sm text-star-glow">
          {snap.alignmentMessage}
        </p>
      </div>
    )
  }

  if (!hasWords) {
    return (
      <div className="pointer-events-none absolute inset-x-0 bottom-36 z-10 flex flex-col items-center gap-3 px-6 text-center md:bottom-40">
        <button
          type="button"
          onClick={() => void updateUi({ sheetOpen: true })}
          className="pointer-events-auto max-w-md rounded-xl border border-white/10 bg-void-black/70 px-4 py-2 text-sm text-stellar-white/75 transition hover:border-star-glow/40 hover:text-stellar-white focus-visible:outline-2 focus-visible:outline-star-glow"
        >
          {'Open Audio & Sync to play a built-in demo, upload audio, or time your lyrics.'}
        </button>
      </div>
    )
  }

  if (!focused) {
    return null
  }

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-36 z-10 flex flex-col items-center gap-3 px-6 text-center md:bottom-40">
      <p className="rounded-lg border border-white/10 bg-void-black/70 px-3 py-1 text-xs tracking-wide text-star-glow/90">
        {`Selected · ${focused.text}`}
      </p>
    </div>
  )
}
