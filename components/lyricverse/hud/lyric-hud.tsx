'use client'

import { sectionAt } from '@/lib/lyricverse/song'
import { useFocusedWord, usePlaybackState, useSong, useUiState } from '@/lib/lyricverse/state'
import { activeLineIndex } from '@/lib/lyricverse/timeline'

export function LyricHud() {
  const ui = useUiState()
  const song = useSong()
  const playback = usePlaybackState()
  const focused = useFocusedWord()

  if (!ui.lyricsVisible) return null

  const time = playback.time
  const lineIndex = activeLineIndex(song, time)
  const line = lineIndex >= 0 ? song.lines[lineIndex] : null
  const words = line ? song.words.filter((word) => word.lineIndex === lineIndex) : []
  const section = sectionAt(song, time)

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-36 z-10 flex flex-col items-center gap-3 px-6 text-center md:bottom-40">
      {song.words.length === 0 ? (
        <p className="max-w-md text-sm text-muted-foreground">
          {playback.kind === 'youtube'
            ? 'This video has no timed lyrics. Add LRC lyrics in Music to light them up.'
            : 'Open Music to start a song. Timed lyrics light up one star per word.'}
        </p>
      ) : line ? (
        <p className="max-w-3xl font-serif text-3xl leading-snug text-balance text-stellar-white md:text-5xl">
          {words.map((word, index) => {
            const lit = time >= word.start && time < word.end + 0.2
            return (
              <span
                key={word.index}
                className={
                  lit
                    ? 'text-star-glow transition-colors [text-shadow:0_0_18px_rgba(143,200,255,0.8)]'
                    : 'transition-colors'
                }
              >
                {word.text}
                {index < words.length - 1 ? ' ' : ''}
              </span>
            )
          })}
        </p>
      ) : (
        <p className="font-serif text-2xl text-stellar-white/70 italic capitalize">
          {section ? section.kind : 'Instrumental'}
        </p>
      )}
      {focused && (
        <p className="text-xs tracking-[0.2em] text-star-glow/80 uppercase">{`Selected: ${focused.text}`}</p>
      )}
    </div>
  )
}
