'use client'

import { updateUi, useFocusedWord, useSong, useSynchronizerSnapshot, useUiState } from '@/lib/lyricverse/state'
import { LyricStatusBanner } from './lyric-status-banner.jsx'
import styles from './lyric-hud.module.css'

/**
 * LyricHud intentionally renders NO ordinary karaoke/subtitle overlay.
 * Every lyric word lives directly on its glowing star in the 2D constellation.
 * Only state/availability prompts, lower-precision notices, and selected-star tags appear here.
 */
export function LyricHud() {
  const ui = useUiState()
  const song = useSong()
  const snap = useSynchronizerSnapshot()
  const focused = useFocusedWord()

  if (!ui.lyricsVisible) return null

  const hasWords = song.words.length > 0

  if (
    snap.alignmentStatus === 'discovering' ||
    snap.alignmentStatus === 'preprocessing' ||
    snap.alignmentStatus === 'aligning'
  ) {
    return (
      <div
        className={`pointer-events-none absolute inset-x-0 bottom-36 z-10 flex flex-col items-center gap-3 px-6 text-center md:bottom-40 ${styles.hudContainer}`}
      >
        <p className={`rounded-xl border border-white/10 bg-void-black/75 px-4 py-2 text-sm text-star-glow ${styles.statusPillGlow}`}>
          {snap.alignmentMessage}
        </p>
      </div>
    )
  }

  // STATE C — NO AUTHORISED TRANSCRIPT AVAILABLE (YouTube player remains active)
  if (!hasWords) {
    const isYouTubeMissingTranscript = song.origin === 'youtube' || snap.activeKind === 'youtube'
    return (
      <div
        className={`pointer-events-none absolute inset-x-0 bottom-36 z-10 flex flex-col items-center gap-3 px-6 text-center md:bottom-40 ${styles.hudContainer}`}
      >
        <div className="pointer-events-auto flex max-w-lg flex-col items-center gap-2.5 rounded-2xl border border-white/15 bg-void-black/92 px-5 py-4 text-sm text-stellar-white/85 shadow-xl">
          <p className="leading-relaxed">
            {isYouTubeMissingTranscript
              ? "We couldn't find an authorised transcript for this video. You can still use VESPERA with an audio file and lyrics you have permission to process."
              : 'Open Music Sources to paste a YouTube link, play a built-in demo, or upload audio & lyrics.'}
          </p>
          <button
            type="button"
            onClick={() => void updateUi({ sheetOpen: true })}
            className="rounded-full border border-star-glow/40 bg-star-glow/15 px-4 py-1.5 text-xs font-medium text-stellar-white transition hover:border-star-glow hover:bg-star-glow/25 focus-visible:outline-2 focus-visible:outline-star-glow"
          >
            {isYouTubeMissingTranscript ? 'Use Your Audio File & Lyrics' : 'Open Music Sources'}
          </button>
        </div>
      </div>
    )
  }

  return (
    <LyricStatusBanner
      isLineTiming={snap.discoveryState === 'LINE_TIMING'}
      timingMethod={snap.timingMethod}
      focusedText={focused?.text ?? null}
      containerClassName={styles.hudContainer}
      lineNoticeClassName={styles.statusPillGlow}
      selectedClassName={styles.statusPillGlow}
    />
  )
}
