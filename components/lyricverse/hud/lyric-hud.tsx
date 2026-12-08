'use client'

import { sectionAt } from '@/lib/lyricverse/song'
import { updateUi, useFocusedWord, useSong, useSynchronizerSnapshot, useUiState } from '@/lib/lyricverse/state'

/**
 * LyricHud intentionally renders NO ordinary karaoke/subtitle overlay when the
 * 3D word-star constellation engine is active — every lyric word lives directly on
 * its glowing star in 3D space. Only acquisition/status notices and clicked-star
 * selection indicators appear here.
 */
export function LyricHud() {
  const ui = useUiState()
  const song = useSong()
  const snap = useSynchronizerSnapshot()
  const focused = useFocusedWord()

  if (!ui.lyricsVisible) return null

  const time = snap.currentTime
  const lineIndex = snap.activeLineIndex
  const line = lineIndex >= 0 ? song.lines[lineIndex] : null
  const section = sectionAt(song, time)
  const isWordLevel = snap.timestampType === 'word' && song.words.length > 0
  const isLineOnly = snap.timestampType === 'line'

  if (snap.acquisitionStatus === 'LOADING') {
    return (
      <div className="pointer-events-none absolute inset-x-0 bottom-32 z-10 flex flex-col items-center gap-3 px-6 text-center md:bottom-36">
        <p className="rounded-full border border-star-glow/25 bg-void-black/70 px-5 py-2 text-sm text-star-glow">
          {snap.acquisitionMessage}
        </p>
      </div>
    )
  }

  if (
    snap.acquisitionStatus === 'NO_LYRICS' ||
    snap.acquisitionStatus === 'TRANSCRIPTION_REQUIRED' ||
    snap.acquisitionStatus === 'UNSUPPORTED_SOURCE'
  ) {
    return (
      <div className="pointer-events-none absolute inset-x-0 bottom-32 z-10 flex flex-col items-center gap-3 px-6 text-center md:bottom-36">
        <div className="pointer-events-auto flex flex-col items-center gap-2 rounded-2xl border border-star-glow/20 bg-void-black/75 px-5 py-3">
          <p className="text-sm text-stellar-white/90">{snap.acquisitionMessage}</p>
          <button
            type="button"
            onClick={() => void updateUi({ sheetOpen: true })}
            className="text-xs font-medium text-star-glow underline underline-offset-4 hover:text-stellar-white"
          >
            {'Open Music to search lyrics or run authorised audio alignment'}
          </button>
        </div>
      </div>
    )
  }

  if (isLineOnly) {
    return (
      <div className="pointer-events-none absolute inset-x-0 bottom-32 z-10 flex flex-col items-center gap-3 px-6 text-center md:bottom-36">
        <div className="pointer-events-auto flex max-w-2xl flex-col items-center gap-2">
          <p className="rounded-full border border-amber-300/30 bg-void-black/75 px-4 py-1 text-xs text-amber-200">
            {snap.acquisitionMessage}
          </p>
          {line ? (
            <p className="font-sans text-2xl font-semibold leading-snug tracking-tight text-stellar-white/90 md:text-4xl">
              {line.text}
            </p>
          ) : (
            <p className="font-sans text-lg font-medium tracking-wide text-stellar-white/55 capitalize">
              {snap.status === 'ended' ? 'Track complete' : section ? section.kind : 'Instrumental'}
            </p>
          )}
          <button
            type="button"
            onClick={() => void updateUi({ sheetOpen: true })}
            className="text-xs text-star-glow/90 underline underline-offset-4 hover:text-stellar-white"
          >
            {'Run authorised audio alignment for word-level stars'}
          </button>
        </div>
      </div>
    )
  }

  if (song.words.length === 0) {
    return (
      <div className="pointer-events-none absolute inset-x-0 bottom-32 z-10 flex flex-col items-center gap-3 px-6 text-center md:bottom-36">
        <p className="max-w-md text-sm text-muted-foreground">
          {'Open Music to start a demo, import audio from YouTube, or load local audio.'}
        </p>
      </div>
    )
  }

  if (isWordLevel && !focused) {
    return null
  }

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-32 z-10 flex flex-col items-center gap-3 px-6 text-center md:bottom-36">
      {focused && (
        <p className="text-xs tracking-[0.2em] text-star-glow/85 uppercase">{`Selected: ${focused.text}`}</p>
      )}
    </div>
  )
}
