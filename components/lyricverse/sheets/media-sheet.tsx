'use client'

import { useCallback, useEffect, useId, useState, type FormEvent } from 'react'
import { CheckCircle2, Link2, Search, Sparkles, Trash2, Upload } from 'lucide-react'
import { useAuth } from '@/components/lyricverse/auth/auth-context'
import { DEMO_SONGS } from '@/lib/lyricverse/demo-song'
import { extractYouTubeVideoId } from '@/lib/lyricverse/playback/youtube-source'
import {
  applyMatchedCandidate,
  applyTimedLyricsOnly,
  connectLocalAudio,
  connectYoutube,
  enterDemo,
  searchAndApplyTimedLyrics,
  transcribeAndApplyAudio,
} from '@/lib/lyricverse/session'
import { updateUi, usePlaybackState, useSynchronizerSnapshot, useUiState } from '@/lib/lyricverse/state'
import type { LyricMatchCandidate } from '@/src/services/lyrics/lyricProvider'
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
  'inline-flex items-center justify-center gap-2 rounded-full bg-stellar-white px-5 py-2.5 text-sm font-medium text-void-black transition hover:bg-star-glow focus-visible:outline-2 focus-visible:outline-star-glow disabled:opacity-50'
const SECONDARY_BUTTON =
  'inline-flex items-center justify-center gap-1.5 rounded-full border border-star-glow/30 px-4 py-2 text-xs font-medium text-stellar-white transition hover:border-star-glow hover:bg-star-glow/10 focus-visible:outline-2 focus-visible:outline-star-glow disabled:opacity-50'
const FIELD =
  'w-full rounded-xl border border-star-glow/20 bg-void-black/60 px-3 py-2.5 text-sm text-stellar-white placeholder:text-stellar-white/35 focus-visible:outline-2 focus-visible:outline-star-glow'

export function MediaSheet() {
  const ui = useUiState()
  if (!ui.sheetOpen) return null
  return <MediaSheetPanel />
}

function MediaSheetPanel() {
  const playback = usePlaybackState()
  const snap = useSynchronizerSnapshot()
  const { user, signingIn, authError, getToken, signInWithGoogle, signOut } = useAuth()

  const [sourceMode, setSourceMode] = useState<'youtube' | 'local'>('youtube')
  const [youtubeUrl, setYoutubeUrl] = useState('')
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [title, setTitle] = useState('')
  const [artist, setArtist] = useState('')
  const [lrc, setLrc] = useState('')
  const [authorizedTranscription, setAuthorizedTranscription] = useState(false)
  const [saveToLibrary, setSaveToLibrary] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [statusNote, setStatusNote] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const [searchingLyrics, setSearchingLyrics] = useState(false)
  const [transcribing, setTranscribing] = useState(false)
  const [candidates, setCandidates] = useState<LyricMatchCandidate[]>([])

  const [tracks, setTracks] = useState<SavedTrack[]>([])
  const [tracksLoading, setTracksLoading] = useState(false)
  const [tracksError, setTracksError] = useState<string | null>(null)
  const [busyTrackId, setBusyTrackId] = useState<number | null>(null)

  const youtubeId = useId()
  const fileId = useId()
  const titleId = useId()
  const artistId = useId()
  const lrcId = useId()
  const lrcFileId = useId()
  const authCheckId = useId()
  const saveId = useId()

  const close = () => void updateUi({ sheetOpen: false })

  useEffect(() => {
    if (snap.candidates.length > 0) {
      setCandidates(snap.candidates)
    }
  }, [snap.candidates])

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

  async function handleSearchTimedLyrics() {
    setError(null)
    setStatusNote(null)
    const searchTitle =
      title.trim() || (playback.kind === 'audio' || playback.kind === 'youtube' ? playback.title : '')
    if (!searchTitle) {
      setError('Enter a track title to search synchronised lyrics.')
      return
    }

    setSearchingLyrics(true)
    const result = await searchAndApplyTimedLyrics({
      title: searchTitle,
      artist: artist.trim() || undefined,
      duration: playback.duration,
    })
    setSearchingLyrics(false)
    setCandidates(result.candidates)
    setStatusNote(result.message)
    if (result.error) setError(result.error)
  }

  async function handleSelectCandidate(candidate: LyricMatchCandidate) {
    setError(null)
    setStatusNote(null)
    const result = await applyMatchedCandidate(candidate)
    setStatusNote(result.message)
    if (result.error) setError(result.error)
  }

  async function handleTranscribeAudio() {
    setError(null)
    setStatusNote(null)
    if (!selectedFile) {
      setError('Choose a local audio file first to run authorised transcription.')
      return
    }
    if (!authorizedTranscription) {
      setError('Please confirm you own or are authorised to transcribe this audio.')
      return
    }

    setTranscribing(true)
    const result = await transcribeAndApplyAudio({
      file: selectedFile,
      title: title.trim() || undefined,
      artist: artist.trim() || undefined,
      authorized: true,
    })
    setTranscribing(false)
    setStatusNote(result.message)
    if (result.error) setError(result.error)
  }

  async function handleAudioImportSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    setStatusNote(null)

    const hasYoutube = sourceMode === 'youtube' && youtubeUrl.trim().length > 0
    const hasFile = sourceMode === 'local' && selectedFile !== null

    if (!hasYoutube && !hasFile && !lrc.trim()) {
      setError(
        sourceMode === 'youtube'
          ? 'Paste a YouTube link or timed LRC lyrics.'
          : 'Select an audio file or paste timed LRC lyrics.',
      )
      return
    }

    let resolvedTitle = title.trim()
    let savedVideoId = 'local'
    let savedYoutubeUrl = 'local-audio'

    setPending(true)
    if (hasYoutube) {
      const outcome = await connectYoutube(youtubeUrl, lrc, title, artist)
      setPending(false)
      if (outcome.error) {
        setError(outcome.error)
        return
      }
      if (outcome.resolvedTitle && !resolvedTitle) {
        resolvedTitle = outcome.resolvedTitle
        setTitle(outcome.resolvedTitle)
      }
      if (outcome.resolvedArtist && !artist.trim()) {
        setArtist(outcome.resolvedArtist)
      }
      if (outcome.videoId) {
        savedVideoId = outcome.videoId
        savedYoutubeUrl = `https://www.youtube.com/watch?v=${outcome.videoId}`
      }
      if (outcome.acquisition) {
        setCandidates(outcome.acquisition.candidates)
        setStatusNote(outcome.acquisition.message)
      }
    } else if (hasFile && selectedFile) {
      const outcome = await connectLocalAudio(selectedFile, lrc, title, artist)
      setPending(false)
      if (outcome.error) {
        setError(outcome.error)
        return
      }
      if (outcome.acquisition) {
        setCandidates(outcome.acquisition.candidates)
        setStatusNote(outcome.acquisition.message)
      }
    } else {
      const message = await applyTimedLyricsOnly(lrc, title.trim() || undefined, artist.trim() || undefined)
      setPending(false)
      if (message) {
        setError(message)
        return
      }
    }

    if (user && saveToLibrary && (resolvedTitle || lrc.trim() || hasYoutube)) {
      try {
        const token = await getToken()
        if (token) {
          const fallbackTitle =
            (hasFile && selectedFile?.name.replace(/\.[^.]+$/, '')) || 'Custom Constellation'
          const res = await fetch('/api/tracks', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              title: resolvedTitle || fallbackTitle,
              youtubeUrl: savedYoutubeUrl,
              videoId: savedVideoId,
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
  }

  async function handlePlaySaved(track: SavedTrack) {
    setBusyTrackId(track.id)
    setTracksError(null)
    const savedYtId = extractYouTubeVideoId(track.youtubeUrl || track.videoId)
    if (savedYtId) {
      setSourceMode('youtube')
      setYoutubeUrl(track.youtubeUrl)
      setLrc(track.lrcContent)
      setTitle(track.title)
      const outcome = await connectYoutube(track.youtubeUrl, track.lrcContent, track.title)
      if (outcome.error) setTracksError(outcome.error)
      else if (outcome.acquisition) {
        setCandidates(outcome.acquisition.candidates)
        setStatusNote(outcome.acquisition.message)
      }
    } else if (track.lrcContent.trim()) {
      setLrc(track.lrcContent)
      setTitle(track.title)
      const message = await applyTimedLyricsOnly(track.lrcContent, track.title)
      if (message) setTracksError(message)
    } else {
      setTracksError('This entry has no YouTube URL or timed lyrics. Select a local audio file below to play.')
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
          <div className="flex flex-col gap-1 rounded-xl border border-star-glow/15 bg-void-black/40 p-4 text-sm text-stellar-white/80">
            <p>
              {'Now playing: '}
              <span className="text-stellar-white">{playback.title}</span>
            </p>
            {snap.acquisitionMessage && (
              <p className="text-xs text-star-glow/90">
                {snap.acquisitionMessage}
                {snap.providerName !== 'none' ? ` · ${snap.providerName}` : ''}
                {snap.timestampType !== 'none' ? ` · ${snap.timestampType}-level` : ''}
              </p>
            )}
          </div>
        )}

        <section aria-labelledby="demo-heading" className="flex flex-col gap-3">
          <h3 id="demo-heading" className="font-heading text-xl font-normal tracking-tight">
            {'Built-in demos'}
          </h3>
          <p className="text-sm leading-relaxed text-stellar-white/70">
            {'Original ambient arrangements synthesized live with Web Audio and synchronized word-by-word without external API credentials.'}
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
                      {demo.artist} · {demo.words.length} words · {formatDuration(demo.durationSec)}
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

        <section aria-labelledby="audio-import-heading" className="flex flex-col gap-3">
          <h3 id="audio-import-heading" className="font-heading text-xl font-normal tracking-tight">
            {'Import audio & lyric acquisition'}
          </h3>
          <p className="text-sm leading-relaxed text-stellar-white/70">
            {'Import audio from YouTube or a local audio file, search synchronised timed lyrics by title and artist, paste Enhanced LRC (<mm:ss.xx> word), or run optional authorised alignment on local files.'}
          </p>

          <div role="tablist" aria-label="Audio source" className="grid grid-cols-2 gap-2 rounded-xl border border-star-glow/20 bg-void-black/50 p-1">
            <button
              type="button"
              role="tab"
              aria-selected={sourceMode === 'youtube'}
              onClick={() => setSourceMode('youtube')}
              className={`inline-flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-medium transition ${
                sourceMode === 'youtube'
                  ? 'bg-star-glow/20 text-stellar-white ring-1 ring-star-glow/50'
                  : 'text-stellar-white/65 hover:text-stellar-white'
              }`}
            >
              <Link2 className="size-3.5" aria-hidden="true" />
              <span>{'Import from YouTube'}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={sourceMode === 'local'}
              onClick={() => setSourceMode('local')}
              className={`inline-flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-medium transition ${
                sourceMode === 'local'
                  ? 'bg-star-glow/20 text-stellar-white ring-1 ring-star-glow/50'
                  : 'text-stellar-white/65 hover:text-stellar-white'
              }`}
            >
              <Upload className="size-3.5" aria-hidden="true" />
              <span>{'Local audio file'}</span>
            </button>
          </div>

          <form onSubmit={handleAudioImportSubmit} className="flex flex-col gap-3">
            {sourceMode === 'youtube' ? (
              <div className="flex flex-col gap-1.5">
                <label htmlFor={youtubeId} className="text-sm text-stellar-white/80">
                  {'YouTube URL or video ID (audio only — keeps 3D cosmos unobstructed)'}
                </label>
                <input
                  id={youtubeId}
                  type="text"
                  maxLength={500}
                  value={youtubeUrl}
                  onChange={(event) => setYoutubeUrl(event.target.value)}
                  placeholder="https://www.youtube.com/watch?v=... or youtu.be/..."
                  className={FIELD}
                />
              </div>
            ) : (
              <>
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
              </>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <label htmlFor={titleId} className="text-sm text-stellar-white/80">
                  {'Track title'}
                </label>
                <input
                  id={titleId}
                  type="text"
                  maxLength={180}
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  placeholder="Song title for matching"
                  className={FIELD}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor={artistId} className="text-sm text-stellar-white/80">
                  {'Artist (for match verification)'}
                </label>
                <input
                  id={artistId}
                  type="text"
                  maxLength={180}
                  value={artist}
                  onChange={(event) => setArtist(event.target.value)}
                  placeholder="Artist name"
                  className={FIELD}
                />
              </div>
            </div>

            <button
              type="button"
              onClick={() => void handleSearchTimedLyrics()}
              disabled={searchingLyrics}
              className={SECONDARY_BUTTON}
            >
              <Search className="size-3.5" aria-hidden="true" />
              <span>{searchingLyrics ? 'Searching timed lyrics...' : 'Method A: Search timed lyrics'}</span>
            </button>

            {candidates.length > 0 && (
              <div className="flex flex-col gap-2 rounded-xl border border-star-glow/20 bg-void-black/50 p-3">
                <p className="text-xs font-medium text-star-glow">
                  {`Track matches (${candidates.length}) — verify and select:`}
                </p>
                <ul className="flex max-h-44 flex-col gap-2 overflow-y-auto">
                  {candidates.map((candidate) => (
                    <li
                      key={candidate.candidateId}
                      className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-deep-navy/60 px-3 py-2"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-medium text-stellar-white">
                          {candidate.title}
                          {candidate.artist ? ` — ${candidate.artist}` : ''}
                        </p>
                        <p className="truncate text-[11px] text-stellar-white/60">
                          {`${Math.round(candidate.matchScore * 100)}% match · ${candidate.timestampType}-level · ${formatDuration(candidate.duration)}`}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleSelectCandidate(candidate)}
                        className={SECONDARY_BUTTON}
                      >
                        <CheckCircle2 className="size-3.5" aria-hidden="true" />
                        <span>{'Use'}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="flex items-center justify-between gap-2">
              <label htmlFor={lrcId} className="text-sm text-stellar-white/80">
                {'Timed lyrics (Enhanced word LRC or standard .lrc)'}
              </label>
              <label
                htmlFor={lrcFileId}
                className="cursor-pointer rounded-lg border border-star-glow/25 px-2.5 py-1 text-xs font-medium text-star-glow transition hover:border-star-glow hover:bg-star-glow/10"
              >
                {'Upload .lrc'}
                <input
                  id={lrcFileId}
                  type="file"
                  accept=".lrc,.txt,text/plain"
                  className="sr-only"
                  onChange={async (event) => {
                    const file = event.target.files?.[0]
                    if (!file) return
                    const content = await file.text()
                    setLrc(content)
                    setError(null)
                    if (!title.trim()) {
                      setTitle(file.name.replace(/\.[^.]+$/, ''))
                    }
                    event.target.value = ''
                  }}
                />
              </label>
            </div>
            <textarea
              id={lrcId}
              rows={5}
              value={lrc}
              onChange={(event) => setLrc(event.target.value)}
              placeholder={'[00:04.20] Somewhere over the rainbow\nor\n[00:04.20] <00:04.20> Somewhere <00:04.90> over <00:05.50> the <00:05.80> rainbow'}
              className={`${FIELD} font-mono text-xs`}
            />

            {sourceMode === 'local' ? (
              <div className="flex flex-col gap-2.5 rounded-xl border border-star-glow/15 bg-void-black/45 p-3">
                <p className="text-xs font-medium text-stellar-white/85">
                  {'Method B: Authorised audio transcription & word alignment (optional)'}
                </p>
                <label htmlFor={authCheckId} className="flex items-start gap-2 text-xs text-stellar-white/75">
                  <input
                    id={authCheckId}
                    type="checkbox"
                    checked={authorizedTranscription}
                    onChange={(event) => setAuthorizedTranscription(event.target.checked)}
                    className="mt-0.5 size-4 shrink-0 accent-star-glow"
                  />
                  <span>{'I confirm I own or am authorised to transcribe and align this audio file.'}</span>
                </label>
                <button
                  type="button"
                  disabled={transcribing || !selectedFile || !authorizedTranscription}
                  onClick={() => void handleTranscribeAudio()}
                  className={SECONDARY_BUTTON}
                >
                  <Sparkles className="size-3.5" aria-hidden="true" />
                  <span>{transcribing ? 'Transcribing & aligning...' : 'Transcribe & align audio'}</span>
                </button>
              </div>
            ) : (
              <p className="rounded-xl border border-star-glow/15 bg-void-black/35 px-3 py-2 text-xs text-stellar-white/65">
                {'YouTube streams play audio-only behind the 3D universe and synchronise via Method A timed lyrics search or pasted LRC. Direct audio transcription applies only to uploaded local audio files.'}
              </p>
            )}

            {user && (
              <label htmlFor={saveId} className="flex items-center gap-2.5 text-sm text-stellar-white/85">
                <input
                  id={saveId}
                  type="checkbox"
                  checked={saveToLibrary}
                  onChange={(event) => setSaveToLibrary(event.target.checked)}
                  className="size-4 accent-star-glow"
                />
                <span>{'Save track & lyrics to my library'}</span>
              </label>
            )}

            {statusNote && (
              <p className="text-xs text-star-glow">{statusNote}</p>
            )}

            {error && (
              <p role="alert" className="text-sm text-red-300">
                {error}
              </p>
            )}

            <button type="submit" className={PRIMARY_BUTTON} disabled={pending}>
              {pending
                ? 'Loading audio...'
                : sourceMode === 'youtube' && youtubeUrl.trim()
                  ? 'Import YouTube audio'
                  : sourceMode === 'local' && selectedFile
                    ? 'Play local audio'
                    : 'Apply timed lyrics'}
            </button>
          </form>
        </section>

        <section aria-labelledby="library-heading" className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3">
            <h3 id="library-heading" className="font-heading text-xl font-normal tracking-tight">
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
                          {extractYouTubeVideoId(track.youtubeUrl || track.videoId)
                            ? track.lrcContent.trim()
                              ? 'YouTube audio · Timed LRC'
                              : 'YouTube audio'
                            : track.lrcContent.trim()
                              ? 'Timed LRC lyrics'
                              : 'Saved entry'}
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
