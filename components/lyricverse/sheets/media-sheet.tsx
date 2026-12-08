'use client'

import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { FileText, Link2, PlaySquare, Search, Sparkles, Trash2, Upload } from 'lucide-react'
import { DEMO_SONGS } from '@/lib/lyricverse/demo-song'
import {
  applyLrcToActiveSource,
  attachAudioWithSong,
  attachYouTubeVideo,
  enterDemo,
  getLastLocalAudioFile,
  setSyncOffsetMs,
  updateActiveSongTimings,
} from '@/lib/lyricverse/session'
import { updateUi, usePlaybackState, useSynchronizerSnapshot, useUiState } from '@/lib/lyricverse/state'
import { automaticLyricAlignmentEngine } from '@/src/engines/lyrics/AutomaticLyricAlignmentEngine'
import { buildSongFromTimedWords, parsePlainLyrics } from '@/src/engines/lyrics/InternalLyricAlignmentEngine'
import { LrcParseError, parseLrc } from '@/src/engines/lyrics/LyricParser'
import {
  youtubeLyricDiscoveryEngine,
  type YouTubeDiscoveryResult,
} from '@/src/engines/lyrics/YouTubeLyricDiscoveryEngine'
import type { TimingMethod, WordTimingEntry } from '@/src/engines/lyrics/types'
import { toEngineSong, type LyricMatchCandidate } from '@/src/services/lyrics/lyricProvider'
import { searchTimedLyrics, selectMatchedCandidate } from '@/src/services/lyrics/timedLyricsProvider'
import { useAuth } from '../auth/auth-context'
import { ManualTimingEditor } from './manual-timing-editor'
import { SheetFrame } from './sheet-frame'

interface LocalSavedConstellation {
  id: string
  title: string
  artist: string
  lrcText: string
  timingMethod: TimingMethod
  words?: WordTimingEntry[]
  savedAt: string
}

const LOCAL_SAVED_KEY = 'lyricverse:saved-constellations-v2'

const PRIMARY_BUTTON =
  'inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 rounded-full bg-stellar-white px-5 py-2.5 text-sm font-medium text-void-black transition hover:bg-star-glow focus-visible:outline-2 focus-visible:outline-star-glow disabled:opacity-50'
const SECONDARY_BUTTON =
  'inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 rounded-full border border-star-glow/30 px-4 py-2 text-xs font-medium text-stellar-white transition hover:border-star-glow hover:bg-star-glow/10 focus-visible:outline-2 focus-visible:outline-star-glow disabled:opacity-50'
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
  const { youtubeAccessToken, youtubeAuthBusy, connectYouTubeCaptions, clearYouTubeAccess } = useAuth()

  // YouTube link discovery state
  const [youtubeUrl, setYoutubeUrl] = useState('')
  const [ytPending, setYtPending] = useState(false)
  const [ytError, setYtError] = useState<string | null>(null)
  const [ytDiscovery, setYtDiscovery] = useState<YouTubeDiscoveryResult | null>(null)

  // Audio + LRC state
  const [selectedFile, setSelectedFile] = useState<File | null>(() => getLastLocalAudioFile())
  const [audioDurationSec, setAudioDurationSec] = useState<number | null>(null)
  const [title, setTitle] = useState('')
  const [artist, setArtist] = useState('')
  const [lrcText, setLrcText] = useState('')
  const [lrcFileName, setLrcFileName] = useState<string | null>(null)
  const [lrcSearching, setLrcSearching] = useState(false)
  const [lrcCandidates, setLrcCandidates] = useState<LyricMatchCandidate[]>([])
  const [statusNote, setStatusNote] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  // Optional collapsible Manual Timing fallback only when no .lrc exists
  const [showManualFallback, setShowManualFallback] = useState(false)
  const [manualWords, setManualWords] = useState<WordTimingEntry[]>([])
  const [savedTracks, setSavedTracks] = useState<LocalSavedConstellation[]>(() => readLocalTracks())

  const lrcSectionRef = useRef<HTMLElement>(null)

  const ytInputId = useId()
  const audioFileId = useId()
  const lrcFileId = useId()
  const titleId = useId()
  const artistId = useId()
  const lrcTextId = useId()

  const close = () => void updateUi({ sheetOpen: false })

  // Probe audio duration automatically when a local audio file is chosen
  useEffect(() => {
    if (!selectedFile) {
      setAudioDurationSec(null)
      return
    }
    let cancelled = false
    const url = URL.createObjectURL(selectedFile)
    const probe = new Audio()
    probe.preload = 'metadata'
    probe.src = url
    probe.onloadedmetadata = () => {
      if (!cancelled && Number.isFinite(probe.duration) && probe.duration > 0) {
        setAudioDurationSec(probe.duration)
      }
      URL.revokeObjectURL(url)
    }
    probe.onerror = () => {
      URL.revokeObjectURL(url)
    }
    return () => {
      cancelled = true
    }
  }, [selectedFile])

  // Live LRC preview & validation
  const lrcPreview = useMemo(() => {
    const trimmed = lrcText.trim()
    if (!trimmed) return { song: null, error: null as string | null }
    try {
      const parsed = parseLrc(trimmed, {
        id: 'preview',
        title: title.trim() || 'Untitled track',
        artist: artist.trim(),
        durationSec: audioDurationSec ?? playback.duration,
      })
      return { song: parsed, error: null as string | null }
    } catch (err) {
      return {
        song: null,
        error: err instanceof LrcParseError ? err.message : 'Could not parse LRC timestamps.',
      }
    }
  }, [lrcText, title, artist, audioDurationSec, playback.duration])

  // Sync manual fallback words only when user explicitly expands it
  useEffect(() => {
    if (!showManualFallback) return
    const parsed = parsePlainLyrics(lrcText.replace(/\[\d{1,3}:\d{2}(?:[.,:]\d{1,3})?\]|<\d{1,3}:\d{2}(?:[.,:]\d{1,3})?>/g, ''))
    setManualWords((prev) => {
      if (parsed.length === 0) return []
      return parsed.map((entry, idx) => {
        const existing = prev[idx]
        if (existing && existing.text === entry.text && existing.endTime > existing.startTime) {
          return {
            ...entry,
            startTime: existing.startTime,
            endTime: existing.endTime,
            confidence: existing.confidence,
          }
        }
        return entry
      })
    })
  }, [lrcText, showManualFallback])

  async function handleYouTubeSubmit(tokenOverride?: string | null) {
    setYtError(null)
    const validation = youtubeLyricDiscoveryEngine.validateUrl(youtubeUrl)
    if (!validation.valid) {
      setYtError(validation.error ?? 'Enter a supported YouTube URL.')
      return
    }

    setYtPending(true)
    const discovery = await youtubeLyricDiscoveryEngine.discover(youtubeUrl, {
      oauthAccessToken: tokenOverride ?? youtubeAccessToken,
    })
    setYtPending(false)

    if (!discovery.ok || !discovery.video) {
      setYtDiscovery(null)
      setYtError(discovery.error ?? discovery.message)
      return
    }

    setYtDiscovery(discovery)
    if (discovery.video.title) setTitle(discovery.video.title)
    if (discovery.video.artist || discovery.video.channelTitle) {
      setArtist(discovery.video.artist || discovery.video.channelTitle)
    }

    if (!discovery.video.embeddable && discovery.video.availabilityError) {
      setYtError(discovery.video.availabilityError.message)
      return
    }

    const aligned = automaticLyricAlignmentEngine.fromDiscovery(discovery)
    const res = await attachYouTubeVideo({
      video: discovery.video,
      song: aligned.song,
      timingMethod: aligned.timingMethod,
      alignmentStatus: aligned.alignmentStatus,
      discoveryState: aligned.discoveryState,
      alignmentMessage: aligned.alignmentMessage,
      autoPlay: true,
      closeSheet: aligned.discoveryState !== 'NO_TRANSCRIPT',
    })

    if (res.error) {
      setYtError(res.error)
      return
    }

    // Automatically search timed LRC for the YouTube video to provide high-precision word/line sync instantly
    if (discovery.video.title) {
      try {
        const searchRes = await searchTimedLyrics({
          title: discovery.video.title,
          artist: discovery.video.artist || discovery.video.channelTitle || '',
          duration: discovery.video.durationSec,
        })
        if (searchRes.candidates.length > 0) {
          setLrcCandidates(searchRes.candidates)
          const best = searchRes.candidates[0]
          if (best && best.matchScore >= 0.70) {
            setLrcText(best.rawSyncedLyrics)
            setLrcFileName(null)
            const acquired = selectMatchedCandidate(best)
            if (acquired.track) {
              const engineSong = toEngineSong(acquired.track, { origin: 'youtube' })
              const timingMethod: TimingMethod = acquired.track.timestampType === 'word' ? 'lrc-word' : 'lrc-line'
              await applyLrcToActiveSource(engineSong, {
                closeSheet: true,
                alignmentMessage: `YouTube + ${timingMethod === 'lrc-word' ? 'Enhanced LRC' : 'Synced LRC'} (${engineSong.words.length} words)`,
              })
            }
          }
        }
      } catch {
        // Ignore background search errors
      }
    }
  }

  async function handleSearchLrc(customTitle?: string, customArtist?: string, customDuration?: number | null) {
    setError(null)
    setStatusNote(null)
    const qTitle = (customTitle ?? title).trim()
    const qArtist = (customArtist ?? artist).trim()
    const qDuration = customDuration ?? audioDurationSec ?? playback.duration

    if (!qTitle) {
      setError('Enter a track title (or upload an audio file) before searching for LRC.')
      return
    }

    setLrcSearching(true)
    const res = await searchTimedLyrics({
      title: qTitle,
      artist: qArtist || undefined,
      duration: qDuration,
    })
    setLrcSearching(false)

    if (res.candidates.length === 0) {
      setLrcCandidates([])
      setError(res.error || 'No synced LRC found for that title. You can upload or paste an .lrc file below.')
      return
    }

    setLrcCandidates(res.candidates)
    if (res.track && res.candidates[0]) {
      applyCandidateLrc(res.candidates[0])
    } else {
      setStatusNote(`Found ${res.candidates.length} LRC matches. Select the best match below.`)
    }
  }

  function applyCandidateLrc(candidate: LyricMatchCandidate) {
    setError(null)
    setLrcText(candidate.rawSyncedLyrics)
    setLrcFileName(null)
    if (candidate.title) setTitle(candidate.title)
    if (candidate.artist) setArtist(candidate.artist)
    const checked = selectMatchedCandidate(candidate)
    setStatusNote(
      `Loaded ${candidate.timestampType === 'word' ? 'Enhanced (word-timed)' : 'Line-timed'} LRC from ${candidate.provider} (${checked.track?.words.length ?? 0} timed entries).`,
    )
  }

  async function handleLrcFileUpload(file: File | null) {
    if (!file) return
    setError(null)
    setStatusNote(null)
    try {
      const content = await file.text()
      setLrcText(content)
      setLrcFileName(file.name)
      const parsed = parseLrc(content, {
        id: `lrc-${file.name}`,
        title: title.trim() || file.name.replace(/\.[^.]+$/, ''),
        artist: artist.trim(),
        durationSec: audioDurationSec ?? playback.duration,
      })
      if (!title.trim() && parsed.title && parsed.title !== 'Untitled track') {
        setTitle(parsed.title)
      }
      if (!artist.trim() && parsed.artist) {
        setArtist(parsed.artist)
      }
      setStatusNote(
        `Loaded "${file.name}" · ${parsed.timestampType === 'word' ? 'Enhanced LRC' : 'Synced LRC'} (${parsed.words.length} word stars across ${parsed.lines.length} lines).`,
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read that LRC file.')
    }
  }

  async function handleLaunchLrc() {
    setError(null)
    setStatusNote(null)

    if (!lrcText.trim()) {
      setError('Upload or paste .lrc lyrics (or click Find Timed LRC) first.')
      return
    }

    let parsedSong
    try {
      parsedSong = parseLrc(lrcText, {
        id: selectedFile ? `lrc-${selectedFile.name}-${selectedFile.size}` : `lrc-${Date.now()}`,
        title: title.trim() || selectedFile?.name.replace(/\.[^.]+$/, '') || playback.title || 'Untitled track',
        artist: artist.trim(),
        durationSec: audioDurationSec ?? playback.duration,
        origin: selectedFile ? 'audio' : playback.kind === 'youtube' ? 'youtube' : 'lrc',
      })
    } catch (err) {
      setError(err instanceof LrcParseError ? err.message : 'Invalid LRC format.')
      return
    }

    const timingMethod: TimingMethod = parsedSong.timestampType === 'word' ? 'lrc-word' : 'lrc-line'
    const alignmentMessage =
      timingMethod === 'lrc-word'
        ? `Enhanced LRC · ${parsedSong.words.length} word timestamps.`
        : `Synced LRC · ${parsedSong.lines.length} timed lines · ${parsedSong.words.length} words.`

    if (selectedFile) {
      const attached = await attachAudioWithSong({
        file: selectedFile,
        song: parsedSong,
        timingMethod,
        alignmentStatus: 'aligned',
        alignmentMessage,
        autoPlay: true,
        closeSheet: true,
      })
      if (attached.error) {
        setError(attached.error)
        return
      }
    } else if (playback.kind === 'youtube' || playback.kind === 'audio' || playback.kind === 'demo') {
      const applied = await applyLrcToActiveSource(parsedSong, {
        closeSheet: true,
        alignmentMessage,
      })
      if (!applied) {
        setError('Upload an audio file or load a YouTube video first.')
        return
      }
    } else {
      setError('Upload an audio file or load a YouTube video first to play your LRC constellation.')
      return
    }

    saveTrackLocally({
      id: parsedSong.id,
      title: parsedSong.title,
      artist: parsedSong.artist,
      lrcText,
      timingMethod,
      savedAt: new Date().toISOString(),
    })
    setSavedTracks(readLocalTracks())
  }

  async function ensureAudioAttached(autoPlay = false): Promise<boolean> {
    if (!selectedFile) {
      setError('Upload an MP3, WAV, OGG, or M4A audio file first.')
      return false
    }
    const baseWords =
      manualWords.length > 0
        ? manualWords
        : parsePlainLyrics(
            lrcText.replace(/\[\d{1,3}:\d{2}(?:[.,:]\d{1,3})?\]|<\d{1,3}:\d{2}(?:[.,:]\d{1,3})?>/g, ''),
          )
    const draftSong = buildSongFromTimedWords({
      id: `audio-${selectedFile.name}-${selectedFile.size}`,
      title: title.trim() || selectedFile.name.replace(/\.[^.]+$/, ''),
      artist: artist.trim(),
      durationSec: audioDurationSec ?? playback.duration,
      words: baseWords.filter((w) => w.endTime > w.startTime),
      timingMethod: 'manual-timing',
      alignmentStatus: 'manual-ready',
    })
    const res = await attachAudioWithSong({
      file: selectedFile,
      song: draftSong,
      timingMethod: 'manual-timing',
      alignmentStatus: 'manual-ready',
      autoPlay,
      closeSheet: false,
    })
    if (res.error) {
      setError(res.error)
      return false
    }
    return true
  }

  async function handleManualWordsEdited(next: WordTimingEntry[]) {
    setManualWords(next)
    if (selectedFile && playback.kind === 'audio') {
      const timed = next.filter((w) => w.endTime > w.startTime)
      if (timed.length > 0) {
        const song = buildSongFromTimedWords({
          id: `manual-${selectedFile.name}-${selectedFile.size}`,
          title: title.trim() || selectedFile.name.replace(/\.[^.]+$/, ''),
          artist: artist.trim(),
          durationSec: audioDurationSec ?? playback.duration,
          words: timed,
          timingMethod: 'manual-timing',
          alignmentStatus: 'manual-ready',
        })
        await updateActiveSongTimings(song, {
          timingMethod: 'manual-timing',
          alignmentStatus: 'manual-ready',
          alignmentMessage: `Manual Timing · ${timed.length} timed words active.`,
        })
      }
    }
  }

  async function handlePreviewManualSync() {
    if (!selectedFile) {
      setError('Upload an audio file first.')
      return
    }
    const timed = manualWords.filter((w) => w.endTime > w.startTime)
    if (timed.length === 0) {
      setError('Assign at least one word timestamp before previewing.')
      return
    }
    const song = buildSongFromTimedWords({
      id: `manual-${selectedFile.name}-${selectedFile.size}`,
      title: title.trim() || selectedFile.name.replace(/\.[^.]+$/, ''),
      artist: artist.trim(),
      durationSec: audioDurationSec ?? playback.duration,
      words: timed,
      timingMethod: 'manual-timing',
      alignmentStatus: 'manual-ready',
    })
    const attached = await attachAudioWithSong({
      file: selectedFile,
      song,
      timingMethod: 'manual-timing',
      alignmentStatus: 'manual-ready',
      alignmentMessage: `Manual Timing · ${timed.length} timed words synchronized.`,
      autoPlay: true,
      closeSheet: true,
    })
    if (attached.error) setError(attached.error)
  }

  async function handleLoadSaved(item: LocalSavedConstellation) {
    setTitle(item.title)
    setArtist(item.artist)
    setLrcText(item.lrcText)
    setError(null)

    if (!item.lrcText?.trim() && item.words?.length) {
      setManualWords(item.words)
      setShowManualFallback(true)
      setStatusNote(`Loaded manual timings for "${item.title}". Select the matching audio file to play.`)
      return
    }

    if (selectedFile || playback.kind === 'youtube') {
      try {
        const parsedSong = parseLrc(item.lrcText, {
          id: item.id,
          title: item.title,
          artist: item.artist,
          durationSec: audioDurationSec ?? playback.duration,
          origin: selectedFile ? 'audio' : 'youtube',
        })
        if (selectedFile) {
          await attachAudioWithSong({
            file: selectedFile,
            song: parsedSong,
            timingMethod: item.timingMethod,
            alignmentStatus: 'aligned',
            autoPlay: true,
            closeSheet: true,
          })
        } else {
          await applyLrcToActiveSource(parsedSong, { closeSheet: true })
        }
        return
      } catch {
        // Fall through to status note
      }
    }

    setStatusNote(`Loaded LRC for "${item.title}". Upload the audio file or load a YouTube video to play.`)
  }

  function handleDeleteSaved(id: string) {
    const next = savedTracks.filter((t) => t.id !== id)
    writeLocalTracks(next)
    setSavedTracks(next)
  }

  return (
    <SheetFrame title="Music Sources & LRC Sync" onClose={close}>
      <div className="flex flex-col gap-8">
        {playback.kind && (
          <div className="flex flex-col gap-2 rounded-xl border border-star-glow/15 bg-void-black/40 p-4 text-sm text-stellar-white/80">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="truncate font-medium text-stellar-white">{`Now playing: ${playback.title}`}</p>
              <div className="flex items-center gap-1.5 font-mono text-[11px] tabular-nums">
                <button
                  type="button"
                  onClick={() => setSyncOffsetMs(snap.syncOffsetMs - 100)}
                  className="rounded border border-white/15 px-2 py-0.5 text-stellar-white/80 hover:border-star-glow"
                >
                  -100ms
                </button>
                <button
                  type="button"
                  onClick={() => setSyncOffsetMs(0)}
                  title="Reset sync offset"
                  className="rounded border border-white/10 px-2 py-0.5 text-star-glow hover:border-star-glow"
                >
                  {snap.syncOffsetMs > 0 ? `+${snap.syncOffsetMs}ms` : `${snap.syncOffsetMs}ms`}
                </button>
                <button
                  type="button"
                  onClick={() => setSyncOffsetMs(snap.syncOffsetMs + 100)}
                  className="rounded border border-white/15 px-2 py-0.5 text-stellar-white/80 hover:border-star-glow"
                >
                  +100ms
                </button>
              </div>
            </div>
            <p className="text-xs text-star-glow/90">{snap.alignmentMessage}</p>
          </div>
        )}

        {/* 1. AUDIO FILE + .LRC SYNC */}
        <section ref={lrcSectionRef} aria-labelledby="lrc-sync-heading" className="flex flex-col gap-4">
          <h3 id="lrc-sync-heading" className="flex items-center gap-2 font-heading text-xl font-normal tracking-tight">
            <FileText className="size-5 text-star-glow" aria-hidden="true" />
            <span>Audio &amp; Synced LRC Lyrics</span>
          </h3>
          <p className="text-sm leading-relaxed text-stellar-white/70">
            Upload your audio file and load an <code className="text-star-glow">.lrc</code> file, paste LRC lyrics, or auto-find timed LRC lyrics by song title.
          </p>

          <div className="flex flex-col gap-1.5">
            <label htmlFor={audioFileId} className="text-sm text-stellar-white/80">
              1. Audio file (MP3, WAV, OGG, M4A, FLAC)
            </label>
            <label
              htmlFor={audioFileId}
              className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-dashed border-star-glow/30 bg-void-black/50 px-3.5 py-3 text-sm text-stellar-white/80 transition hover:border-star-glow"
            >
              <span className="truncate">
                {selectedFile
                  ? `${selectedFile.name}${audioDurationSec ? ` (${formatDuration(audioDurationSec)})` : ''}`
                  : 'Choose an audio file...'}
              </span>
              <Upload className="size-4 shrink-0 text-star-glow" aria-hidden="true" />
              <input
                id={audioFileId}
                type="file"
                accept="audio/*"
                className="sr-only"
                onChange={(event) => {
                  const file = event.target.files?.[0] ?? null
                  setSelectedFile(file)
                  setError(null)
                  if (file) {
                    const baseName = file.name.replace(/\.[^.]+$/, '')
                    const dashIdx = baseName.indexOf(' - ')
                    if (dashIdx > 0 && !artist.trim() && !title.trim()) {
                      setArtist(baseName.slice(0, dashIdx).trim())
                      setTitle(baseName.slice(dashIdx + 3).trim())
                    } else if (!title.trim()) {
                      setTitle(baseName)
                    }
                  }
                }}
              />
            </label>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <label htmlFor={titleId} className="text-sm text-stellar-white/80">
                Track title
              </label>
              <input
                id={titleId}
                type="text"
                maxLength={180}
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="e.g. Blinding Lights"
                className={FIELD}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor={artistId} className="text-sm text-stellar-white/80">
                Artist
              </label>
              <input
                id={artistId}
                type="text"
                maxLength={180}
                value={artist}
                onChange={(event) => setArtist(event.target.value)}
                placeholder="e.g. The Weeknd"
                className={FIELD}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor={lrcFileId} className={`${SECONDARY_BUTTON} cursor-pointer`}>
              <Upload className="size-3.5" aria-hidden="true" />
              <span>{lrcFileName ? `LRC: ${lrcFileName}` : 'Upload .lrc file'}</span>
              <input
                id={lrcFileId}
                type="file"
                accept=".lrc,.txt,text/plain"
                className="sr-only"
                onChange={(event) => void handleLrcFileUpload(event.target.files?.[0] ?? null)}
              />
            </label>

            <button
              type="button"
              disabled={lrcSearching || !title.trim()}
              onClick={() => void handleSearchLrc()}
              className={SECONDARY_BUTTON}
            >
              <Search className="size-3.5" aria-hidden="true" />
              <span>{lrcSearching ? 'Searching LRC...' : 'Find Timed LRC'}</span>
            </button>
          </div>

          {lrcCandidates.length > 0 && (
            <div className="flex max-h-44 flex-col gap-1.5 overflow-y-auto rounded-xl border border-star-glow/20 bg-void-black/50 p-2.5">
              {lrcCandidates.map((cand) => (
                <div
                  key={cand.candidateId}
                  className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-deep-navy/40 px-3 py-2 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-stellar-white">
                      {cand.title} {cand.artist ? `· ${cand.artist}` : ''}
                    </p>
                    <p className="truncate text-[11px] text-stellar-white/60 tabular-nums">
                      {`${cand.timestampType === 'word' ? 'Enhanced (Word-timed)' : 'Line-timed LRC'} · ${formatDuration(cand.duration)} · Match ${Math.round(cand.matchScore * 100)}%`}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => applyCandidateLrc(cand)}
                    className={SECONDARY_BUTTON}
                  >
                    Use LRC
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor={lrcTextId} className="text-sm text-stellar-white/80">
                2. Paste or review .lrc lyrics
              </label>
              <span className="text-xs text-star-glow/85 tabular-nums">
                {lrcPreview.song
                  ? `${lrcPreview.song.timestampType === 'word' ? 'Enhanced LRC' : 'Timed LRC'} · ${lrcPreview.song.words.length} words · ${lrcPreview.song.lines.length} lines`
                  : lrcText.trim()
                    ? 'Awaiting [mm:ss.xx] LRC tags'
                    : 'Supports [mm:ss.xx] & <mm:ss.xx>'}
              </span>
            </div>
            <textarea
              id={lrcTextId}
              rows={6}
              value={lrcText}
              onChange={(event) => {
                setLrcText(event.target.value)
                setError(null)
              }}
              placeholder={
                '[00:12.40] Somewhere over the rainbow\n[00:16.80] Way up high\n[00:21.15] There is a land that I heard of'
              }
              className={`${FIELD} font-mono text-xs leading-relaxed`}
            />
            {lrcPreview.error && lrcText.trim() && (
              <p className="text-xs text-amber-200/85">{lrcPreview.error}</p>
            )}
          </div>

          <button
            type="button"
            disabled={!lrcPreview.song || (!selectedFile && !playback.kind)}
            onClick={() => void handleLaunchLrc()}
            className={PRIMARY_BUTTON}
          >
            <Sparkles className="size-4" aria-hidden="true" />
            <span>
              {selectedFile
                ? 'Play Audio & LRC Constellation'
                : playback.kind === 'youtube'
                  ? 'Sync LRC to Active YouTube Video'
                  : 'Play LRC Constellation'}
            </span>
          </button>

          {statusNote && <p className="text-xs text-star-glow">{statusNote}</p>}
          {error && (
            <p role="alert" className="text-sm text-red-300">
              {error}
            </p>
          )}

          {/* Optional collapsible manual timing fallback */}
          <div className="pt-1">
            <button
              type="button"
              onClick={() => setShowManualFallback((prev) => !prev)}
              className="text-xs text-stellar-white/55 underline underline-offset-4 transition hover:text-stellar-white"
            >
              {showManualFallback ? 'Hide manual word-timing studio' : 'No LRC available? Open manual word-timing studio'}
            </button>
            {showManualFallback && (
              <div className="mt-3">
                <ManualTimingEditor
                  audioFile={selectedFile}
                  lyricsText={lrcText}
                  words={manualWords}
                  onChangeWords={(next) => void handleManualWordsEdited(next)}
                  onEnsureAudioAttached={ensureAudioAttached}
                  onPreviewSync={handlePreviewManualSync}
                />
              </div>
            )}
          </div>
        </section>

        {/* 2. YOUTUBE LINK INTEGRATION */}
        <section aria-labelledby="youtube-heading" className="flex flex-col gap-3.5 border-t border-white/10 pt-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 id="youtube-heading" className="flex items-center gap-2 font-heading text-xl font-normal tracking-tight">
              <PlaySquare className="size-5 text-star-glow" aria-hidden="true" />
              <span>YouTube Music Video Link</span>
            </h3>

            {youtubeAccessToken ? (
              <button
                type="button"
                onClick={clearYouTubeAccess}
                className={SECONDARY_BUTTON}
              >
                <span>YouTube Connected</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={youtubeAuthBusy}
                onClick={async () => {
                  const token = await connectYouTubeCaptions()
                  if (token && youtubeUrl.trim()) {
                    await handleYouTubeSubmit(token)
                  }
                }}
                className={SECONDARY_BUTTON}
              >
                <span>{youtubeAuthBusy ? 'Connecting...' : 'Connect Owned Captions'}</span>
              </button>
            )}
          </div>

          <p className="text-sm leading-relaxed text-stellar-white/70">
            Paste a YouTube music video URL to play through the official embedded player. If captions are unavailable, click Find Timed LRC to sync lyrics onto the video.
          </p>

          <form
            onSubmit={(event) => {
              event.preventDefault()
              void handleYouTubeSubmit()
            }}
            className="flex flex-col gap-2.5 sm:flex-row"
          >
            <label htmlFor={ytInputId} className="sr-only">
              YouTube video URL
            </label>
            <input
              id={ytInputId}
              type="url"
              value={youtubeUrl}
              onChange={(event) => {
                setYoutubeUrl(event.target.value)
                setYtError(null)
              }}
              placeholder="https://www.youtube.com/watch?v=... or https://youtu.be/..."
              className={`${FIELD} flex-1`}
            />
            <button type="submit" disabled={ytPending} className={PRIMARY_BUTTON}>
              <Link2 className="size-4" aria-hidden="true" />
              <span>{ytPending ? 'Detecting...' : 'Load YouTube'}</span>
            </button>
          </form>

          {ytError && (
            <p role="alert" className="text-sm text-red-300">
              {ytError}
            </p>
          )}

          {ytDiscovery?.video && (
            <div className="flex flex-col gap-3 rounded-xl border border-star-glow/20 bg-void-black/50 p-3.5">
              <div className="flex items-center gap-3">
                <img
                  src={ytDiscovery.video.thumbnailUrl}
                  alt={ytDiscovery.video.title}
                  className="h-14 w-24 shrink-0 rounded-lg object-cover ring-1 ring-white/15"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-stellar-white">{ytDiscovery.video.title}</p>
                  <p className="truncate text-xs text-stellar-white/60">
                    {ytDiscovery.video.channelTitle || ytDiscovery.video.artist}
                    {ytDiscovery.video.durationSec ? ` · ${formatDuration(ytDiscovery.video.durationSec)}` : ''}
                  </p>
                </div>
              </div>

              {ytDiscovery.discoveryState !== 'WORD_TIMING' && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      void handleSearchLrc(
                        ytDiscovery.video!.title,
                        ytDiscovery.video!.artist || ytDiscovery.video!.channelTitle,
                        ytDiscovery.video!.durationSec,
                      )
                      lrcSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                    }}
                    className={SECONDARY_BUTTON}
                  >
                    <Search className="size-3.5" aria-hidden="true" />
                    <span>Auto-Find LRC for this Video</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </section>

        {/* 3. BUILT-IN DEMO TIMING */}
        <section aria-labelledby="demo-heading" className="flex flex-col gap-3 border-t border-white/10 pt-6">
          <h3 id="demo-heading" className="font-heading text-xl font-normal tracking-tight">
            Built-in Demo Timing
          </h3>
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
                    <p className="text-xs text-stellar-white/60 tabular-nums">
                      {`${demo.artist} · ${demo.words.length} words · ${formatDuration(demo.durationSec)}`}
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

        {/* 4. SAVED CONSTELLATIONS */}
        {savedTracks.length > 0 && (
          <section aria-labelledby="saved-heading" className="flex flex-col gap-3 border-t border-white/10 pt-6">
            <h3 id="saved-heading" className="font-heading text-xl font-normal tracking-tight">
              Saved LRC Constellations
            </h3>
            <ul className="flex flex-col gap-2">
              {savedTracks.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-void-black/50 px-3 py-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-stellar-white">{item.title}</p>
                    <p className="truncate text-xs text-stellar-white/55">
                      {item.artist || 'Synced LRC'}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleLoadSaved(item)}
                      className={SECONDARY_BUTTON}
                    >
                      <Sparkles className="size-3.5" aria-hidden="true" />
                      <span>Load</span>
                    </button>
                    <button
                      type="button"
                      aria-label={`Remove ${item.title}`}
                      onClick={() => handleDeleteSaved(item.id)}
                      className="grid size-8 place-items-center rounded-full text-stellar-white/60 transition hover:bg-white/10 hover:text-red-300"
                    >
                      <Trash2 className="size-4" aria-hidden="true" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </SheetFrame>
  )
}

function readLocalTracks(): LocalSavedConstellation[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = window.localStorage.getItem(LOCAL_SAVED_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function writeLocalTracks(tracks: LocalSavedConstellation[]) {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(LOCAL_SAVED_KEY, JSON.stringify(tracks.slice(0, 20)))
  } catch {
    // Ignore storage quota errors
  }
}

function saveTrackLocally(entry: LocalSavedConstellation) {
  const existing = readLocalTracks().filter((item) => item.id !== entry.id)
  writeLocalTracks([entry, ...existing])
}

function formatDuration(seconds: number | null) {
  if (!seconds) return '--:--'
  const whole = Math.round(seconds)
  const mins = Math.floor(whole / 60)
  const secs = String(whole % 60).padStart(2, '0')
  return `${mins}:${secs}`
}
