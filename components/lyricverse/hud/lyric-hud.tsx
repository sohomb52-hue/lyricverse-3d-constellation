'use client'

import { updateUi, useFocusedWord, useSong, useSynchronizerSnapshot, useUiState } from '@/lib/lyricverse/state'

/**
 * LyricHud intentionally renders NO ordinary karaoke/subtitle overlay.
 * Every lyric word lives directly on its glowing star in 3D space.
 * Only loading/missing-lyrics notices and clicked-star selection indicators appear here.
 */
export function LyricHud() {
  const ui = useUiState()
  const song = useSong()
  const snap = useSynchronizerSnapshot()
  const focused = useFocusedWord()

  if (!ui.lyricsVisible) return null

  const hasWords = song.words.length > 0

  if (snap.acquisitionStatus === 'LOADING') {
    return (
      <div className="pointer-events-none absolute inset-x-0 bottom-36 z-10 flex flex-col items-center gap-3 px-6 text-center md:bottom-40">
        <p className="rounded-xl border border-white/10 bg-void-black/75 px-4 py-2 text-sm text-star-glow">
          {snap.acquisitionMessage}
        </p>
      </div>
    )
  }

  if (
    !hasWords &&
    (snap.acquisitionStatus === 'NO_LYRICS' ||
      snap.acquisitionStatus === 'TRANSCRIPTION_REQUIRED' ||
      snap.acquisitionStatus === 'UNSUPPORTED_SOURCE')
  ) {
    return (
      <div className="pointer-events-none absolute inset-x-0 bottom-36 z-10 flex flex-col items-center gap-3 px-6 text-center md:bottom-40">
        <div className="pointer-events-auto flex max-w-lg flex-col items-center gap-2 rounded-2xl border border-white/10 bg-void-black/75 px-5 py-3">
          <p className="text-sm text-stellar-white/90">{snap.acquisitionMessage}</p>
          <button
            type="button"
            onClick={() => void updateUi({ sheetOpen: true })}
            className="text-xs font-medium text-star-glow underline underline-offset-4 hover:text-stellar-white focus-visible:outline-2 focus-visible:outline-star-glow"
          >
            {'Open Music to paste LRC, search lyrics, or run audio alignment'}
          </button>
        </div>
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
          {'Open Music to start a demo, paste LRC, import YouTube audio, or load local audio.'}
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
