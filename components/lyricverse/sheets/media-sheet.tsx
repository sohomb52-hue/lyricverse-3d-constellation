'use client'

import { useCallback, useEffect, useId, useState, type FormEvent } from 'react'
import { Trash2, Upload } from 'lucide-react'
import { useAuth } from '@/components/lyricverse/auth/auth-context'
import { DEMO_SONGS } from '@/lib/lyricverse/demo-song'
import { applyTimedLyricsOnly, connectLocalAudio, enterDemo } from '@/lib/lyricverse/session'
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
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [title, setTitle] = useState('')
  const [lrc, setLrc] = useState('')
  const [saveToLibrary, setSaveToLibrary] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  const [tracks, setTracks] = useState<SavedTrack[]>([])
  const [tracksLoading, setTracksLoading] = useState(false)
  const [tracksError, setTracksError] = useState<string | null>(null)
  const [busyTrackId, setBusyTrackId] = useState<number | null>(null)

  const fileId = useId()
  const titleId = useId()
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

  async function handleLocalAudioSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)

    if (!selectedFile && !lrc.trim()) {
      setError('Select an audio file or paste timed LRC lyrics.')
      return
    }

    setPending(true)
    const message = selectedFile
      ? await connectLocalAudio(selectedFile, lrc, title)
      : await applyTimedLyricsOnly(lrc, title.trim() || undefined)

    if (message) {
      setPending(false)
      setError(message)
      return
    }

    if (user && saveToLibrary && (title.trim() || lrc.trim())) {
      try {
        const token = await getToken()
        if (token) {
          const fallbackTitle = selectedFile?.name.replace(/\.[^.]+$/, '') || 'Custom Constellation'
          const res = await fetch('/api/tracks', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              title: title.trim() || fallbackTitle,
              lrcContent: lrc,
            }),
          })
          if (res.ok) {
            void fetchTracks()
          }
        }
      } catch (err) {
        console.error('Failed to save constellation:', err)
      }
    }

    setPending(false)
  }

  async function handlePlaySaved(track: SavedTrack) {
    setBusyTrackId(track.id)
    setTracksError(null)
    if (track.lrcContent.trim()) {
      setLrc(track.lrcContent)
      setTitle(track.title)
      const message = await applyTimedLyricsOnly(track.lrcContent, track.title)
      if (message) setTracksError(message)
    } else {
      setTracksError('This entry has no timed lyrics. Select a local audio file below to play.')
    }
    setBusyTrackId(null)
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

        <section aria-labelledby="demo-heading" className="flex flex-col gap-3">
          <h3 id="demo-heading" className="font-heading text-lg font-medium">
            {'Built-in demos'}
          </h3>
          <p className="text-sm leading-relaxed text-stellar-white/70">
            {'Original ambient arrangements synthesized live with Web Audio and synchronized word-by-word to the constellation.'}
          </p>
          <div className="flex flex-col gap-2.5">
            {DEMO_SONGS.map((demo, index) => {
              const active = playback.activeTrackId === demo.id
              return (
                <div
                  key={demo.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-star-glow/20 bg-void-black/45 p-3.5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-stellar-white">{demo.title}</p>
                    <p className="text-xs text-stellar-white/60">
                      {demo.artist} · {demo.words.length} stars · {formatDuration(demo.durationSec)}
                    </p>
                  </div>
                  <button
                    type="button"
                    className={active ? SECONDARY_BUTTON : PRIMARY_BUTTON}
                    disabled={playback.status === 'loading'}
                    onClick={() => void enterDemo(index)}
                  >
                    {active ? 'Replay' : 'Play'}
                  </button>
                </div>
              )
            })}
          </div>
        </section>

        <section aria-labelledby="local-audio-heading" className="flex flex-col gap-3">
          <h3 id="local-audio-heading" className="font-heading text-lg font-medium">
            {'Local audio & timed lyrics'}
          </h3>
          <p className="text-sm leading-relaxed text-stellar-white/70">
            {'Upload any audio file from your device and pair it with LRC timestamps such as [00:12.50] to light up each word in space.'}
          </p>
          <form onSubmit={handleLocalAudioSubmit} className="flex flex-col gap-3">
            <label htmlFor={fileId} className="text-sm text-stellar-white/80">
              {'Audio file (MP3, WAV, OGG, M4A)'}
            </label>
            <label
              htmlFor={fileId}
              className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-dashed border-star-glow/30 bg-void-black/50 px-3.5 py-3 text-sm text-stellar-white/80 transition hover:border-star-glow"
            >
              <span className="truncate">
                {selectedFile ? selectedFile.name : 'Choose an audio file...'}
              </span>
              <Upload className="size-4 shrink-0 text-star-glow" aria-hidden="true" />
              <input
                id={fileId}
                type="file"
                accept="audio/*"
                className="sr-only"
                onChange={(event) => {
                  const file = event.target.files?.[0] ?? null
                  setSelectedFile(file)
                  if (file && !title.trim()) {
                    setTitle(file.name.replace(/\.[^.]+$/, ''))
                  }
                }}
              />
            </label>

            <label htmlFor={titleId} className="text-sm text-stellar-white/80">
              {'Track title (optional)'}
            </label>
            <input
              id={titleId}
              type="text"
              maxLength={180}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="My custom constellation"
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
              placeholder={'[00:04.20] Somewhere beyond the stars\n[00:07.00] We find our light'}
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
                <span>{'Save lyrics to my library'}</span>
              </label>
            )}

            {error && (
              <p role="alert" className="text-sm text-red-300">
                {error}
              </p>
            )}

            <button type="submit" className={PRIMARY_BUTTON} disabled={pending}>
              {pending ? 'Loading audio...' : selectedFile ? 'Play local audio' : 'Apply timed lyrics'}
            </button>
          </form>
        </section>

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
                {'Sign in with Google to save custom LRC lyrics and universe preferences across sessions.'}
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
                  {'No saved lyrics yet. Load local audio or LRC lyrics above with Save enabled.'}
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
                          {track.lrcContent.trim() ? 'Timed LRC lyrics' : 'Saved entry'}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busyTrackId === track.id}
                          onClick={() => void handlePlaySaved(track)}
                          className={SECONDARY_BUTTON}
                        >
                          {busyTrackId === track.id ? 'Loading...' : 'Load'}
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
      </div>
    </SheetFrame>
  )
}

function formatDuration(seconds: number | null) {
  if (!seconds) return '--:--'
  const whole = Math.round(seconds)
  const mins = Math.floor(whole / 60)
  const secs = String(whole % 60).padStart(2, '0')
  return `${mins}:${secs}`
}
