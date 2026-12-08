'use client'

import { useEffect, useId, useState } from 'react'
import { Cpu, Sparkles, Trash2, Upload } from 'lucide-react'
import { DEMO_SONGS } from '@/lib/lyricverse/demo-song'
import {
  attachAudioWithSong,
  enterDemo,
  getLastLocalAudioFile,
  updateActiveSongTimings,
} from '@/lib/lyricverse/session'
import { updateUi, usePlaybackState, useSynchronizerSnapshot, useUiState } from '@/lib/lyricverse/state'
import {
  buildSongFromTimedWords,
  parsePlainLyrics,
  runInternalAlignment,
} from '@/src/engines/lyrics/InternalLyricAlignmentEngine'
import type { TimingMethod, WordTimingEntry } from '@/src/engines/lyrics/types'
import { ManualTimingEditor } from './manual-timing-editor'
import { SheetFrame } from './sheet-frame'

interface LocalSavedConstellation {
  id: string
  title: string
  artist: string
  lyricsText: string
  timingMethod: TimingMethod
  words: WordTimingEntry[]
  savedAt: string
}

const LOCAL_SAVED_KEY = 'lyricverse:saved-constellations-v1'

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

  const [selectedFile, setSelectedFile] = useState<File | null>(() => getLastLocalAudioFile())
  const [title, setTitle] = useState('')
  const [artist, setArtist] = useState('')
  const [lyricsText, setLyricsText] = useState('')
  const [words, setWords] = useState<WordTimingEntry[]>([])
  const [timingTab, setTimingTab] = useState<'accurate' | 'manual'>('accurate')
  const [aligning, setAligning] = useState(false)
  const [alignmentProgress, setAlignmentProgress] = useState<string | null>(null)
  const [statusNote, setStatusNote] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [savedTracks, setSavedTracks] = useState<LocalSavedConstellation[]>(() => readLocalTracks())

  const fileId = useId()
  const titleId = useId()
  const artistId = useId()
  const lyricsId = useId()

  const close = () => void updateUi({ sheetOpen: false })

  // Keep parsed word list synced cleanly when user pastes or edits plain lyrics
  useEffect(() => {
    const parsed = parsePlainLyrics(lyricsText)
    setWords((prev) => {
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
  }, [lyricsText])

  async function ensureAudioAttached(autoPlay = false): Promise<boolean> {
    if (!selectedFile) {
      setError('Upload an MP3, WAV, OGG, or M4A audio file first.')
      return false
    }
    const baseWords = words.length > 0 ? words : parsePlainLyrics(lyricsText)
    const draftSong = buildSongFromTimedWords({
      id: `audio-${selectedFile.name}-${selectedFile.size}`,
      title: title.trim() || selectedFile.name.replace(/\.[^.]+$/, ''),
      artist: artist.trim(),
      durationSec: playback.duration,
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

  async function handleRunAccurateAlignment() {
    setError(null)
    setStatusNote(null)

    if (!selectedFile) {
      setError('Upload an audio file first.')
      return
    }
    const parsed = parsePlainLyrics(lyricsText)
    if (parsed.length === 0) {
      setError('Paste complete lyrics before running alignment.')
      return
    }

    setAligning(true)
    setAlignmentProgress('Preparing audio...')

    const result = await runInternalAlignment({
      file: selectedFile,
      lyricsText,
      onProgress: (progress) => setAlignmentProgress(progress.message),
    })

    setAligning(false)
    setAlignmentProgress(null)
    setWords(result.words)

    if (result.status !== 'aligned') {
      setError(
        result.error ||
          'Automatic speech alignment could not run here. Switch to Manual Timing Studio to assign exact word timestamps.',
      )
      setTimingTab('manual')
      return
    }

    const song = buildSongFromTimedWords({
      id: `aligned-${selectedFile.name}-${selectedFile.size}`,
      title: title.trim() || selectedFile.name.replace(/\.[^.]+$/, ''),
      artist: artist.trim(),
      durationSec: result.durationSec,
      words: result.words,
      timingMethod: 'accurate-alignment',
      alignmentStatus: 'aligned',
    })

    const attached = await attachAudioWithSong({
      file: selectedFile,
      song,
      timingMethod: 'accurate-alignment',
      alignmentStatus: 'aligned',
      alignmentMessage: `Accurate Alignment (${result.provider}) · ${result.alignedCount}/${result.words.length} words matched.`,
      autoPlay: true,
      closeSheet: true,
    })

    if (attached.error) {
      setError(attached.error)
      return
    }

    saveTrackLocally({
      id: song.id,
      title: song.title,
      artist: song.artist,
      lyricsText,
      timingMethod: 'accurate-alignment',
      words: result.words,
      savedAt: new Date().toISOString(),
    })
    setSavedTracks(readLocalTracks())
  }

  async function handlePreviewManualSync() {
    setError(null)
    setStatusNote(null)

    if (!selectedFile) {
      setError('Upload an audio file first.')
      return
    }
    const timed = words.filter((w) => w.endTime > w.startTime)
    if (timed.length === 0) {
      setError('Assign at least one word timestamp (or fill a vocal-onset draft) before previewing.')
      return
    }

    const song = buildSongFromTimedWords({
      id: `manual-${selectedFile.name}-${selectedFile.size}`,
      title: title.trim() || selectedFile.name.replace(/\.[^.]+$/, ''),
      artist: artist.trim(),
      durationSec: playback.duration,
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

    if (attached.error) {
      setError(attached.error)
      return
    }

    saveTrackLocally({
      id: song.id,
      title: song.title,
      artist: song.artist,
      lyricsText,
      timingMethod: 'manual-timing',
      words,
      savedAt: new Date().toISOString(),
    })
    setSavedTracks(readLocalTracks())
  }

  async function handleWordsEdited(next: WordTimingEntry[]) {
    setWords(next)
    if (selectedFile && playback.kind === 'audio') {
      const timed = next.filter((w) => w.endTime > w.startTime)
      if (timed.length > 0) {
        const song = buildSongFromTimedWords({
          id: `manual-${selectedFile.name}-${selectedFile.size}`,
          title: title.trim() || selectedFile.name.replace(/\.[^.]+$/, ''),
          artist: artist.trim(),
          durationSec: playback.duration,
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

  async function handleLoadSaved(item: LocalSavedConstellation) {
    setTitle(item.title)
    setArtist(item.artist)
    setLyricsText(item.lyricsText)
    setWords(item.words)
    setTimingTab(item.timingMethod === 'accurate-alignment' ? 'accurate' : 'manual')
    setError(null)

    if (selectedFile) {
      const song = buildSongFromTimedWords({
        id: item.id,
        title: item.title,
        artist: item.artist,
        durationSec: playback.duration,
        words: item.words,
        timingMethod: item.timingMethod,
        alignmentStatus: item.timingMethod === 'accurate-alignment' ? 'aligned' : 'manual-ready',
      })
      await attachAudioWithSong({
        file: selectedFile,
        song,
        timingMethod: item.timingMethod,
        alignmentStatus: item.timingMethod === 'accurate-alignment' ? 'aligned' : 'manual-ready',
        autoPlay: true,
        closeSheet: true,
      })
    } else {
      setStatusNote(
        `Loaded lyrics and ${item.words.length} timestamps for "${item.title}". Select the matching audio file above to play.`,
      )
    }
  }

  function handleDeleteSaved(id: string) {
    const next = savedTracks.filter((t) => t.id !== id)
    writeLocalTracks(next)
    setSavedTracks(next)
  }

  const parsedWordCount = words.length
  const parsedLineCount = words.length > 0 ? words[words.length - 1].lineId : 0

  return (
    <SheetFrame title="Audio & Lyric Sync" onClose={close}>
      <div className="flex flex-col gap-8">
        {playback.kind && (
          <div className="flex flex-col gap-1 rounded-xl border border-star-glow/15 bg-void-black/40 p-4 text-sm text-stellar-white/80">
            <p className="truncate font-medium text-stellar-white">{`Now playing: ${playback.title}`}</p>
            <p className="text-xs text-star-glow/90">{snap.alignmentMessage}</p>
          </div>
        )}

        {/* METHOD C — DEMO TIMING */}
        <section aria-labelledby="demo-heading" className="flex flex-col gap-3">
          <h3 id="demo-heading" className="font-heading text-xl font-normal tracking-tight">
            Method C · Built-in Demo Timing
          </h3>
          <p className="text-sm leading-relaxed text-stellar-white/70">
            Original Web Audio arrangements with beat-locked melodic voices and pre-authored word timestamps. Zero external APIs or keys required.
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
                    <p className="text-xs text-stellar-white/60 tabular-nums">
                      {`${demo.artist} · Demo Timing · ${demo.words.length} words · ${formatDuration(demo.durationSec)}`}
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

        {/* STEP 1 & 2 — UPLOAD AUDIO + PASTE PLAIN LYRICS */}
        <section aria-labelledby="custom-sync-heading" className="flex flex-col gap-4">
          <h3 id="custom-sync-heading" className="font-heading text-xl font-normal tracking-tight">
            Upload Audio & Plain Lyrics
          </h3>
          <p className="text-sm leading-relaxed text-stellar-white/70">
            Upload an MP3, WAV, or supported audio file and paste complete plain lyrics—no LRC or SRT files needed.
          </p>

          <div className="flex flex-col gap-1.5">
            <label htmlFor={fileId} className="text-sm text-stellar-white/80">
              1. Audio file (MP3, WAV, OGG, M4A, FLAC)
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
                  setError(null)
                  if (file && !title.trim()) {
                    setTitle(file.name.replace(/\.[^.]+$/, ''))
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
                placeholder="Song title"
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
                placeholder="Artist name (optional)"
                className={FIELD}
              />
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor={lyricsId} className="text-sm text-stellar-white/80">
                2. Paste complete lyrics
              </label>
              <span className="text-xs text-stellar-white/55 tabular-nums">
                {`${parsedWordCount} words · ${parsedLineCount} lines`}
              </span>
            </div>
            <textarea
              id={lyricsId}
              rows={5}
              value={lyricsText}
              onChange={(event) => setLyricsText(event.target.value)}
              placeholder={'Somewhere over the rainbow\nWay up high\nThere is a land that I heard of\nOnce in a lullaby'}
              className={`${FIELD} leading-relaxed`}
            />
          </div>

          {/* TIMING METHOD TABS */}
          <div
            role="tablist"
            aria-label="Synchronization method"
            className="grid grid-cols-2 gap-2 rounded-xl border border-star-glow/20 bg-void-black/50 p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={timingTab === 'accurate'}
              onClick={() => setTimingTab('accurate')}
              className={`rounded-lg px-3 py-2 text-xs font-medium whitespace-nowrap transition ${
                timingTab === 'accurate'
                  ? 'bg-star-glow/20 text-stellar-white ring-1 ring-star-glow/50'
                  : 'text-stellar-white/65 hover:text-stellar-white'
              }`}
            >
              Method A · Accurate Alignment
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={timingTab === 'manual'}
              onClick={() => setTimingTab('manual')}
              className={`rounded-lg px-3 py-2 text-xs font-medium whitespace-nowrap transition ${
                timingTab === 'manual'
                  ? 'bg-star-glow/20 text-stellar-white ring-1 ring-star-glow/50'
                  : 'text-stellar-white/65 hover:text-stellar-white'
              }`}
            >
              Method B · Manual Timing
            </button>
          </div>

          {timingTab === 'accurate' ? (
            <div className="flex flex-col gap-3 rounded-xl border border-star-glow/20 bg-void-black/45 p-4">
              <p className="text-sm font-medium text-stellar-white">
                Local Speech Recognition & Forced Alignment
              </p>
              <p className="text-xs leading-relaxed text-stellar-white/65">
                Decodes your uploaded audio into 16 kHz mono PCM and aligns your pasted lyrics using local browser speech recognition (zero paid APIs or keys). If speech recognition cannot isolate sung words, switch to Method B (Manual Timing).
              </p>
              {alignmentProgress && <p className="text-xs text-star-glow">{alignmentProgress}</p>}
              <button
                type="button"
                disabled={aligning || !selectedFile || parsedWordCount === 0}
                onClick={() => void handleRunAccurateAlignment()}
                className={PRIMARY_BUTTON}
              >
                <Cpu className="size-4" aria-hidden="true" />
                <span>{aligning ? 'Aligning words...' : 'Align Lyrics & Launch Constellation'}</span>
              </button>
            </div>
          ) : (
            <ManualTimingEditor
              audioFile={selectedFile}
              lyricsText={lyricsText}
              words={words}
              onChangeWords={(next) => void handleWordsEdited(next)}
              onEnsureAudioAttached={ensureAudioAttached}
              onPreviewSync={handlePreviewManualSync}
            />
          )}

          {statusNote && <p className="text-xs text-star-glow">{statusNote}</p>}
          {error && (
            <p role="alert" className="text-sm text-red-300">
              {error}
            </p>
          )}
        </section>

        {/* LOCAL SAVED CONSTELLATIONS */}
        <section aria-labelledby="saved-heading" className="flex flex-col gap-3">
          <h3 id="saved-heading" className="font-heading text-xl font-normal tracking-tight">
            Saved Constellations
          </h3>
          {savedTracks.length === 0 ? (
            <p className="text-sm text-stellar-white/60">
              Aligned or manually timed tracks you launch are saved here automatically in your browser.
            </p>
          ) : (
            <ul className="flex flex-col gap-2">
              {savedTracks.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-void-black/50 px-3 py-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-stellar-white">{item.title}</p>
                    <p className="truncate text-xs text-stellar-white/55 tabular-nums">
                      {`${item.timingMethod === 'accurate-alignment' ? 'Accurate Alignment' : 'Manual Timing'} · ${item.words.length} words`}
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
          )}
        </section>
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
