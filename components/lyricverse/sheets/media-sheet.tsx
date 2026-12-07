'use client'

import { useCallback, useEffect, useId, useState, type FormEvent } from 'react'
import { Trash2 } from 'lucide-react'
import { useAuth } from '@/components/lyricverse/auth/auth-context'
import { connectYouTube, enterDemo } from '@/lib/lyricverse/session'
import { updateUi, usePlaybackState, useUiState } from '@/lib/lyricverse/state'
import { SheetFrame } from './sheet-frame'

interface SavedTrack {
  id: number
  title: string
  youtubeUrl: string
  videoId: string
  lrcContent: string
  createdAt: string | null
  updatedAt: string | null
}

const PRIMARY_BUTTON =
  'inline-flex items-center justify-center rounded-full bg-stellar-white px-5 py-2.5 text-sm font-medium text-void-black transition hover:bg-star-glow focus-visible:outline-2 focus-visible:outline-star-glow disabled:opacity-50'
const SECONDARY_BUTTON =
  'inline-flex items-center justify-center rounded-full border border-star-glow/30 px-4 py-2 text-xs font-medium text-stellar-white transition hover:border-star-glow hover:bg-star-glow/10 focus-visible:outline-2 focus-visible:outline-star-glow disabled:opacity-50'
const FIELD =
  'w-full rounded-xl border border-star-glow/20 bg-void-black/60 px-3 py-2.5 text-sm text-stellar-white placeholder:text-stellar-white/35 focus-visible:outline-2 focus-visible:outline-star-glow'

export function MediaSheet() {
  const ui = useUiState()
  if (!ui.sheetOpen) return null
  return <MediaSheetPanel />
}

function MediaSheetPanel() {
  const playback = usePlaybackState()
  const { user, signingIn, authError, getToken, signInWithGoogle, signOut } = useAuth()
  const [title, setTitle] = useState('')
  const [url, setUrl] = useState('')
  const [lrc, setLrc] = useState('')
  const [saveToLibrary, setSaveToLibrary] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  const [tracks, setTracks] = useState<SavedTrack[]>([])
  const [tracksLoading, setTracksLoading] = useState(false)
  const [tracksError, setTracksError] = useState<string | null>(null)
  const [busyTrackId, setBusyTrackId] = useState<number | null>(null)

  const titleId = useId()
  const urlId = useId()
  const lrcId = useId()
  const saveId = useId()

  const close = () => void updateUi({ sheetOpen: false })

  const fetchTracks = useCallback(async () => {
    if (!user) {
      setTracks([])
      setTracksError(null)
      return
    }
    setTracksLoading(true)
    setTracksError(null)
    try {
      const token = await getToken()
      if (!token) return
      const res = await fetch('/api/tracks', {
        headers: { Authorization: `Bearer ${token}` },
      })
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string }
        throw new Error(body.error || 'Could not load your saved constellations.')
      }
      const data = (await res.json()) as { tracks?: SavedTrack[] }
      setTracks(data.tracks ?? [])
    } catch (err) {
      setTracksError(err instanceof Error ? err.message : 'Could not load your saved constellations.')
    } finally {
      setTracksLoading(false)
    }
  }, [user, getToken])

  useEffect(() => {
    void fetchTracks()
  }, [fetchTracks])

  async function handleYouTubeSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setPending(true)
    setError(null)
    const message = await connectYouTube(url, lrc)
    if (message) {
      setPending(false)
      setError(message)
      return
    }

    if (user && saveToLibrary) {
      try {
        const token = await getToken()
        if (token) {
          const res = await fetch('/api/tracks', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              title: title.trim(),
              youtubeUrl: url.trim(),
              lrcContent: lrc,
            }),
          })
          if (res.ok) {
            void fetchTracks()
          }
        }
      } catch (err) {
        console.error('Failed to save track to library:', err)
      }
    }

    setPending(false)
  }

  async function handlePlaySaved(track: SavedTrack) {
    setBusyTrackId(track.id)
    setTracksError(null)
    const message = await connectYouTube(track.youtubeUrl, track.lrcContent)
    setBusyTrackId(null)
    if (message) setTracksError(message)
  }

  async function handleDeleteSaved(trackId: number) {
    setBusyTrackId(trackId)
    setTracksError(null)
    try {
      const token = await getToken()
      if (!token) return
      const res = await fetch(`/api/tracks/${trackId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      })
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string }
        throw new Error(body.error || 'Could not remove this item.')
      }
      setTracks((prev) => prev.filter((t) => t.id !== trackId))
    } catch (err) {
      setTracksError(err instanceof Error ? err.message : 'Could not remove this item.')
    } finally {
      setBusyTrackId(null)
    }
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

        <section aria-labelledby="library-heading" className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3">
            <h3 id="library-heading" className="font-heading text-lg font-medium">
              {'Saved library'}
            </h3>
            {user && (
              <button type="button" onClick={() => void signOut()} className={SECONDARY_BUTTON}>
                {'Sign out'}
              </button>
            )}
          </div>

          {!user ? (
            <div className="flex flex-col gap-3 rounded-xl border border-star-glow/15 bg-void-black/40 p-4">
              <p className="text-sm leading-relaxed text-stellar-white/70">
                {'Sign in with Google to save your YouTube links, timed lyrics, and universe preferences across sessions.'}
              </p>
              {authError && (
                <p role="alert" className="text-sm text-red-300">
                  {authError}
                </p>
              )}
              <button
                type="button"
                className={PRIMARY_BUTTON}
                disabled={signingIn}
                onClick={() => void signInWithGoogle()}
              >
                {signingIn ? 'Signing in...' : 'Sign in with Google'}
              </button>
            </div>
          ) : (
            <div className="flex flex-col gap-3 rounded-xl border border-star-glow/15 bg-void-black/40 p-4">
              <p className="truncate text-xs text-stellar-white/60">
                {'Signed in as '}
                <span className="text-stellar-white/90">{user.email || user.displayName}</span>
              </p>

              {tracksError && (
                <p role="alert" className="text-sm text-red-300">
                  {tracksError}
                </p>
              )}

              {tracksLoading ? (
                <p className="text-sm text-stellar-white/60">{'Loading saved constellations...'}</p>
              ) : tracks.length === 0 ? (
                <p className="text-sm text-stellar-white/60">
                  {'No saved songs yet. Load a YouTube link below with Save to library enabled.'}
                </p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {tracks.map((track) => (
                    <li
                      key={track.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-void-black/50 px-3 py-2.5"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-stellar-white">{track.title}</p>
                        <p className="truncate text-xs text-stellar-white/55">
                          {track.lrcContent.trim() ? 'Timed lyrics attached' : 'Audio / video only'}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busyTrackId === track.id}
                          onClick={() => void handlePlaySaved(track)}
                          className={SECONDARY_BUTTON}
                        >
                          {busyTrackId === track.id ? 'Loading...' : 'Play'}
                        </button>
                        <button
                          type="button"
                          aria-label={`Remove ${track.title}`}
                          disabled={busyTrackId === track.id}
                          onClick={() => void handleDeleteSaved(track.id)}
                          className="grid size-8 place-items-center rounded-full text-stellar-white/60 transition hover:bg-white/10 hover:text-red-300 disabled:opacity-40"
                        >
                          <Trash2 className="size-4" aria-hidden="true" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </section>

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
            {user && (
              <>
                <label htmlFor={titleId} className="text-sm text-stellar-white/80">
                  {'Track title (optional, for library)'}
                </label>
                <input
                  id={titleId}
                  type="text"
                  maxLength={180}
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  placeholder="My favorite constellation"
                  className={FIELD}
                />
              </>
            )}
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
            {user && (
              <label htmlFor={saveId} className="flex items-center gap-2.5 text-sm text-stellar-white/85">
                <input
                  id={saveId}
                  type="checkbox"
                  checked={saveToLibrary}
                  onChange={(event) => setSaveToLibrary(event.target.checked)}
                  className="size-4 accent-star-glow"
                />
                <span>{'Save to my library'}</span>
              </label>
            )}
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
