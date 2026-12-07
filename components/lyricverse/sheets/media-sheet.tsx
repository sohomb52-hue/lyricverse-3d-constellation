'use client'

import { useId, useState, type FormEvent } from 'react'
import { connectYouTube, enterDemo } from '@/lib/lyricverse/session'
import { updateUi, usePlaybackState, useUiState } from '@/lib/lyricverse/state'
import { SheetFrame } from './sheet-frame'

const PRIMARY_BUTTON =
  'inline-flex items-center justify-center rounded-full bg-stellar-white px-5 py-2.5 text-sm font-medium text-void-black transition hover:bg-star-glow focus-visible:outline-2 focus-visible:outline-star-glow disabled:opacity-50'
const FIELD =
  'w-full rounded-xl border border-star-glow/20 bg-void-black/60 px-3 py-2.5 text-sm text-stellar-white placeholder:text-stellar-white/35 focus-visible:outline-2 focus-visible:outline-star-glow'

export function MediaSheet() {
  const ui = useUiState()
  if (!ui.sheetOpen) return null
  return <MediaSheetPanel />
}

function MediaSheetPanel() {
  const playback = usePlaybackState()
  const [url, setUrl] = useState('')
  const [lrc, setLrc] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const urlId = useId()
  const lrcId = useId()

  const close = () => void updateUi({ sheetOpen: false })

  async function handleYouTubeSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setPending(true)
    setError(null)
    const message = await connectYouTube(url, lrc)
    setPending(false)
    if (message) setError(message)
  }

  return (
    <SheetFrame title="Music" onClose={close}>
      <div className="flex flex-col gap-8">
        {playback.kind && (
          <p className="rounded-xl border border-star-glow/15 bg-void-black/40 p-4 text-sm text-stellar-white/80">
            {'Now playing: '}
            <span className="text-stellar-white">{playback.title}</span>
          </p>
        )}

        <section aria-labelledby="demo-heading" className="flex flex-col gap-3">
          <h3 id="demo-heading" className="font-heading text-lg font-medium">
            {'Original demo'}
          </h3>
          <p className="text-sm leading-relaxed text-stellar-white/70">
            {'A short track written for LYRICVERSE, synthesised in your browser with timed lyrics that fully drive the constellation.'}
          </p>
          <button
            type="button"
            className={PRIMARY_BUTTON}
            disabled={playback.status === 'loading'}
            onClick={() => void enterDemo()}
          >
            {'Play the original demo'}
          </button>
        </section>

        <section aria-labelledby="youtube-heading" className="flex flex-col gap-3">
          <h3 id="youtube-heading" className="font-heading text-lg font-medium">
            {'YouTube'}
          </h3>
          <p className="text-sm leading-relaxed text-stellar-white/70">
            {'Paste a link to a video that allows embedding. Add timed lyrics in LRC format, with lines such as [00:12.50] to light up the constellation. Without lyrics the video still plays.'}
          </p>
          <form onSubmit={handleYouTubeSubmit} className="flex flex-col gap-3">
            <label htmlFor={urlId} className="text-sm text-stellar-white/80">
              {'Video link'}
            </label>
            <input
              id={urlId}
              type="url"
              required
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              placeholder="https://www.youtube.com/watch?v=..."
              className={FIELD}
            />
            <label htmlFor={lrcId} className="text-sm text-stellar-white/80">
              {'Timed lyrics (optional, LRC)'}
            </label>
            <textarea
              id={lrcId}
              rows={6}
              value={lrc}
              onChange={(event) => setLrc(event.target.value)}
              placeholder={'[00:12.50] First line of the song\n[00:16.20] Second line'}
              className={`${FIELD} font-mono text-xs`}
            />
            {error && (
              <p role="alert" className="text-sm text-red-300">
                {error}
              </p>
            )}
            <button type="submit" className={PRIMARY_BUTTON} disabled={pending}>
              {pending ? 'Loading video' : 'Load video'}
            </button>
          </form>
        </section>

        <section aria-labelledby="spotify-heading" className="flex flex-col gap-3">
          <h3 id="spotify-heading" className="font-heading text-lg font-medium">
            {'Spotify'}
          </h3>
          <p className="text-sm leading-relaxed text-stellar-white/70">
            {'Spotify playback needs a registered Spotify app, an OAuth sign-in, and a Premium account. Those credentials are not configured for this build, so Spotify is not available yet.'}
          </p>
          <button type="button" disabled className={PRIMARY_BUTTON}>
            {'Not connected'}
          </button>
        </section>
      </div>
    </SheetFrame>
  )
}
