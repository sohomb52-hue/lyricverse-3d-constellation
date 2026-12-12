'use client'

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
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
import { parseYouTubeUrl } from '@/lib/lyricverse/youtube-url'
import { automaticLyricAlignmentEngine } from '@/src/engines/lyrics/AutomaticLyricAlignmentEngine'
import { buildSongFromTimedWords, parsePlainLyrics } from '@/src/engines/lyrics/InternalLyricAlignmentEngine'
import {
  LANGUAGE_DISPLAY_NAMES,
  LANGUAGE_SELECTOR_OPTIONS,
  type LanguageSelection,
} from '@/src/engines/lyrics/LyricsLanguageDetector'
import { LrcParseError, parseLrc } from '@/src/engines/lyrics/LyricParser'
import {
  youtubeLyricDiscoveryEngine,
  type YouTubeDiscoveryResult,
} from '@/src/engines/lyrics/YouTubeLyricDiscoveryEngine'
import type { TimingMethod, WordTimingEntry } from '@/src/engines/lyrics/types'
import {
  searchTimedLyrics,
  selectMatchedCandidate,
  toEngineSong,
  type LyricMatchCandidate,
} from '@/src/services/lyrics/lyricProvider'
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

interface SheetDraftState {
  youtubeUrl: string
  title: string
  artist: string
  lrcText: string
  lrcLanguage: LanguageSelection
  lrcFileName: string | null
  lrcSource: 'user' | 'auto' | null
  ytDiscovery: YouTubeDiscoveryResult | null
  lrcCandidates: LyricMatchCandidate[]
}

const LOCAL_SAVED_KEY = 'vespera:saved-constellations-v2'
const LEGACY_SAVED_KEY = 'lyricverse:saved-constellations-v2'

/** Preserves user-entered URL and LRC lyrics across sheet close/reopen or playback actions. */
const sessionDraft: SheetDraftState = {
  youtubeUrl: '',
  title: '',
  artist: '',
  lrcText: '',
  lrcLanguage: 'auto',
  lrcFileName: null,
  lrcSource: null,
  ytDiscovery: null,
  lrcCandidates: [],
}

const PRIMARY_BUTTON =
  'inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 rounded-full bg-stellar-white px-5 py-2.5 text-sm font-medium text-void-black transition hover:bg-star-glow focus-visible:outline-2 focus-visible:outline-star-glow disabled:cursor-not-allowed disabled:opacity-45'
const SECONDARY_BUTTON =
  'inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 rounded-full border border-star-glow/30 px-4 py-2 text-xs font-medium text-stellar-white transition hover:border-star-glow hover:bg-star-glow/10 focus-visible:outline-2 focus-visible:outline-star-glow disabled:cursor-not-allowed disabled:opacity-45'
const FIELD_BASE =
  'box-border w-full rounded-xl border bg-void-black/75 px-3.5 py-2.5 text-sm text-stellar-white caret-star-glow placeholder:text-stellar-white/35 transition-[border-color,box-shadow] focus-visible:outline-none focus-visible:ring-2 disabled:cursor-not-allowed disabled:opacity-50'
const FIELD_VALID =
  `${FIELD_BASE} border-star-glow/25 hover:border-star-glow/50 focus-visible:border-star-glow focus-visible:ring-star-glow/40`
const FIELD_ERROR =
  `${FIELD_BASE} border-red-400/70 hover:border-red-400 focus-visible:border-red-400 focus-visible:ring-red-400/40`

export function MediaSheet() {
  const ui = useUiState()
  if (!ui.sheetOpen) return null
  return <MediaSheetPanel />
}

function MediaSheetPanel() {
  const playback = usePlaybackState()
  const snap = useSynchronizerSnapshot()
  const { youtubeAccessToken, youtubeAuthBusy, connectYouTubeCaptions, clearYouTubeAccess } = useAuth()

  // YouTube + LRC state hydrated from sessionDraft so closing/reopening never wipes typed text
  const [youtubeUrl, setYoutubeUrl] = useState(() => sessionDraft.youtubeUrl)
  const [ytPending, setYtPending] = useState(false)
  const [ytError, setYtError] = useState<string | null>(null)
  const [ytDiscovery, setYtDiscovery] = useState<YouTubeDiscoveryResult | null>(() => sessionDraft.ytDiscovery)

  const [selectedFile, setSelectedFile] = useState<File | null>(() => getLastLocalAudioFile())
  const [audioDurationSec, setAudioDurationSec] = useState<number | null>(null)
  const [title, setTitle] = useState(() => sessionDraft.title)
  const [artist, setArtist] = useState(() => sessionDraft.artist)
  const [lrcText, setLrcText] = useState(() => sessionDraft.lrcText)
  const [lrcLanguage, setLrcLanguage] = useState<LanguageSelection>(() => sessionDraft.lrcLanguage)
  const [lrcFileName, setLrcFileName] = useState<string | null>(() => sessionDraft.lrcFileName)
  const [lrcSource, setLrcSource] = useState<'user' | 'auto' | null>(() => sessionDraft.lrcSource)
  const [lrcSearching, setLrcSearching] = useState(false)
  const [lrcCandidates, setLrcCandidates] = useState<LyricMatchCandidate[]>(() => sessionDraft.lrcCandidates)
  const [statusNote, setStatusNote] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const [showManualFallback, setShowManualFallback] = useState(false)
  const [manualWords, setManualWords] = useState<WordTimingEntry[]>([])
  const [savedTracks, setSavedTracks] = useState<LocalSavedConstellation[]>(() => readLocalTracks())

  const lrcSectionRef = useRef<HTMLElement>(null)
  const ytRequestEpochRef = useRef(0)
  const lrcSearchEpochRef = useRef(0)

  const ytInputId = useId()
  const audioFileId = useId()
  const lrcFileId = useId()
  const titleId = useId()
  const artistId = useId()
  const lrcTextId = useId()
  const lrcLangId = useId()

  const close = useCallback(() => {
    void updateUi({ sheetOpen: false })
  }, [])

  // Sync draft ref quietly without affecting inputs
  useEffect(() => {
    sessionDraft.youtubeUrl = youtubeUrl
    sessionDraft.title = title
    sessionDraft.artist = artist
    sessionDraft.lrcText = lrcText
    sessionDraft.lrcLanguage = lrcLanguage
    sessionDraft.lrcFileName = lrcFileName
    sessionDraft.lrcSource = lrcSource
    sessionDraft.ytDiscovery = ytDiscovery
    sessionDraft.lrcCandidates = lrcCandidates
  }, [youtubeUrl, title, artist, lrcText, lrcLanguage, lrcFileName, lrcSource, ytDiscovery, lrcCandidates])

  // Probe audio duration automatically when a local audio file is chosen
  useEffect(() => {
    if (!selectedFile) {
      setAudioDurationSec(null)
      return
    }
    let cancelled = false
    let revoked = false
    const url = URL.createObjectURL(selectedFile)
    const probe = new Audio()
    probe.preload = 'metadata'

    const revokeUrl = () => {
      if (!revoked) {
        revoked = true
        URL.revokeObjectURL(url)
      }
      probe.onloadedmetadata = null
      probe.onerror = null
    }

    probe.onloadedmetadata = () => {
      if (!cancelled && Number.isFinite(probe.duration) && probe.duration > 0) {
        setAudioDurationSec(probe.duration)
      }
      revokeUrl()
    }
    probe.onerror = () => {
      revokeUrl()
    }
    probe.src = url

    return () => {
      cancelled = true
      probe.removeAttribute('src')
      revokeUrl()
    }
  }, [selectedFile])

  // Live non-destructive YouTube URL validation
  const urlValidation = useMemo(() => {
    if (!youtubeUrl.trim()) return null
    return parseYouTubeUrl(youtubeUrl)
  }, [youtubeUrl])

  // Live LRC preview & validation (never alters user text)
  const lrcPreview = useMemo(() => {
    const trimmed = lrcText.trim()
    if (!trimmed) return { song: null, error: null as string | null }
    try {
      const parsed = parseLrc(trimmed, {
        id: 'preview',
        title: title.trim() || 'Untitled track',
        artist: artist.trim(),
        durationSec: audioDurationSec ?? playback.duration,
        languageOverride: lrcLanguage,
      })
      return { song: parsed, error: null as string | null }
    } catch (err) {
      return {
        song: null,
        error: err instanceof LrcParseError ? err.message : 'Could not parse LRC timestamps.',
      }
    }
  }, [lrcText, lrcLanguage, title, artist, audioDurationSec, playback.duration])

  // Sync manual fallback words only when user explicitly expands it
  useEffect(() => {
    if (!showManualFallback) return
    const stripped = lrcText.replace(/\[\d{1,3}:\d{2}(?:[.,:]\d{1,3})?\]|<\d{1,3}:\d{2}(?:[.,:]\d{1,3})?>/g, '')
    const parsed = parsePlainLyrics(stripped, lrcLanguage)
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
  }, [lrcText, lrcLanguage, showManualFallback])

  async function handleYouTubeSubmit(tokenOverride?: string | null) {
    setYtError(null)
    setError(null)
    setStatusNote(null)

    const validation = youtubeLyricDiscoveryEngine.validateUrl(youtubeUrl)
    if (!validation.valid) {
      setYtError(validation.error ?? 'Enter a supported YouTube URL.')
      return
    }

    const reqEpoch = ++ytRequestEpochRef.current
    setYtPending(true)
    try {
      const discovery = await youtubeLyricDiscoveryEngine.discover(youtubeUrl, {
        oauthAccessToken: tokenOverride ?? youtubeAccessToken,
      })

      if (reqEpoch !== ytRequestEpochRef.current) return

      if (!discovery.ok || !discovery.video) {
        setYtDiscovery(null)
        setYtError(discovery.error ?? discovery.message)
        return
      }

      const isSwitchingVideos = Boolean(
        ytDiscovery?.video?.videoId && ytDiscovery.video.videoId !== discovery.video.videoId,
      )
      if (isSwitchingVideos && lrcSource === 'auto') {
        setLrcText('')
        setLrcFileName(null)
        setLrcSource(null)
        setLrcCandidates([])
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

      const userHasLrcText = lrcText.trim().length > 0 && !(isSwitchingVideos && lrcSource === 'auto')
      let customLrcSong = null
      if (userHasLrcText) {
        try {
          customLrcSong = parseLrc(lrcText, {
            id: `yt-${discovery.video.videoId}`,
            title:
              (lrcPreview.song?.title && lrcPreview.song.title !== 'Untitled track'
                ? lrcPreview.song.title
                : '') ||
              title.trim() ||
              discovery.video.title,
            artist:
              lrcPreview.song?.artist ||
              artist.trim() ||
              discovery.video.artist ||
              discovery.video.channelTitle,
            durationSec: discovery.video.durationSec,
            origin: 'youtube',
            languageOverride: lrcLanguage,
          })
        } catch (err) {
          setError(err instanceof LrcParseError ? err.message : 'Invalid LRC lyrics.')
        }
      }

      // Priority:
      // 1. User's pasted/uploaded valid LRC (preserved intact and attached directly to the YouTube video)
      // 2. Otherwise clean fresh discovery for this video (never carrying over lyrics from a previous video)
      if (customLrcSong) {
        const timingMethod: TimingMethod = customLrcSong.timestampType === 'word' ? 'lrc-word' : 'lrc-line'
        const discoveryState = customLrcSong.timestampType === 'word' ? 'WORD_TIMING' : 'LINE_TIMING'
        const res = await attachYouTubeVideo({
          video: discovery.video,
          song: customLrcSong,
          timingMethod,
          alignmentStatus: 'aligned',
          discoveryState,
          alignmentMessage:
            timingMethod === 'lrc-word'
              ? `YouTube + Enhanced LRC (${customLrcSong.words.length} timed words)`
              : `YouTube + Synced LRC (${customLrcSong.lines.length} lines · approximate word cadence)`,
          autoPlay: true,
          closeSheet: true,
        })
        if (reqEpoch !== ytRequestEpochRef.current || res.cancelled) return
        if (res.error) {
          setYtError(res.error)
        }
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
        closeSheet: aligned.discoveryState !== 'NO_TRANSCRIPT' && !userHasLrcText,
      })

      if (reqEpoch !== ytRequestEpochRef.current || res.cancelled) return
      if (res.error) {
        setYtError(res.error)
        return
      }

      // Only auto-search external timed LRC if the user left the LRC box completely empty
      if (!userHasLrcText && aligned.discoveryState === 'NO_TRANSCRIPT' && discovery.video.title) {
        try {
          const searchRes = await searchTimedLyrics({
            title: discovery.video.title,
            artist: discovery.video.artist || discovery.video.channelTitle || '',
            duration: discovery.video.durationSec,
          })
          if (reqEpoch !== ytRequestEpochRef.current) return
          if (searchRes.candidates.length > 0) {
            setLrcCandidates(searchRes.candidates)
            const best = searchRes.candidates[0]
            if (best && best.matchScore >= 0.72) {
              setLrcText(best.rawSyncedLyrics)
              setLrcFileName(null)
              setLrcSource('auto')
              const acquired = selectMatchedCandidate(best)
              if (acquired.track) {
                const engineSong = toEngineSong(acquired.track, { origin: 'youtube', languageOverride: lrcLanguage })
                const timingMethod: TimingMethod = acquired.track.timestampType === 'word' ? 'lrc-word' : 'lrc-line'
                await applyLrcToActiveSource(engineSong, {
                  closeSheet: true,
                  alignmentMessage:
                    timingMethod === 'lrc-word'
                      ? `YouTube + Enhanced LRC (${engineSong.words.length} timed words)`
                      : `YouTube + Synced LRC (${engineSong.lines.length} lines · approximate word cadence)`,
                })
              }
            } else {
              setStatusNote('YouTube video loaded. Paste LRC lyrics above or choose an LRC match below.')
            }
          }
        } catch {
          // Ignore background search errors
        }
      }
    } catch (err) {
      if (reqEpoch === ytRequestEpochRef.current) {
        setYtError(err instanceof Error ? err.message : 'Unable to load this YouTube video.')
      }
    } finally {
      if (reqEpoch === ytRequestEpochRef.current) {
        setYtPending(false)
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
      setError('Enter a track title (or load a YouTube video / audio file) before searching for LRC.')
      return
    }

    const searchEpoch = ++lrcSearchEpochRef.current
    setLrcSearching(true)
    try {
      const res = await searchTimedLyrics({
        title: qTitle,
        artist: qArtist || undefined,
        duration: qDuration,
      })
      if (searchEpoch !== lrcSearchEpochRef.current) return

      if (res.candidates.length === 0) {
        setLrcCandidates([])
        setError(res.error || 'No synced LRC found for that title. Upload or paste an .lrc file below.')
        return
      }

      setLrcCandidates(res.candidates)
      if (res.track && res.candidates[0]) {
        applyCandidateLrc(res.candidates[0])
      } else {
        setStatusNote(`Found ${res.candidates.length} LRC matches. Select the best match below.`)
      }
    } catch (err) {
      if (searchEpoch === lrcSearchEpochRef.current) {
        setError(err instanceof Error ? err.message : 'Timed lyrics search failed.')
      }
    } finally {
      if (searchEpoch === lrcSearchEpochRef.current) {
        setLrcSearching(false)
      }
    }
  }

  function applyCandidateLrc(candidate: LyricMatchCandidate) {
    setError(null)
    setLrcText(candidate.rawSyncedLyrics)
    setLrcFileName(null)
    setLrcSource('user')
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
      setLrcSource('user')
      const parsed = parseLrc(content, {
        id: `lrc-${file.name}`,
        title: title.trim() || file.name.replace(/\.[^.]+$/, ''),
        artist: artist.trim(),
        durationSec: audioDurationSec ?? playback.duration,
        languageOverride: lrcLanguage,
      })
      if (!title.trim() && parsed.title && parsed.title !== 'Untitled track') {
        setTitle(parsed.title)
      }
      if (!artist.trim() && parsed.artist) {
        setArtist(parsed.artist)
      }
      setStatusNote(
        `Loaded "${file.name}" · ${parsed.timestampType === 'word' ? 'Enhanced LRC (exact word timing)' : 'Synced LRC (approximate word cadence)'} · ${parsed.words.length} word stars across ${parsed.lines.length} lines.`,
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read that LRC file.')
    }
  }

  async function handleLaunchYouTubeAndLrc() {
    setError(null)
    setYtError(null)
    setStatusNote(null)

    if (!lrcText.trim()) {
      setError('Paste or upload LRC lyrics with [mm:ss.xx] timestamps first.')
      return
    }

    let parsedSong
    try {
      parsedSong = parseLrc(lrcText, {
        id: selectedFile ? `lrc-${selectedFile.name}-${selectedFile.size}` : `lrc-${Date.now()}`,
        title: title.trim() || selectedFile?.name.replace(/\.[^.]+$/, '') || playback.title || 'Untitled track',
        artist: artist.trim(),
        durationSec: audioDurationSec ?? playback.duration,
        origin: selectedFile ? 'audio' : youtubeUrl.trim() || playback.kind === 'youtube' ? 'youtube' : 'lrc',
        languageOverride: lrcLanguage,
      })
    } catch (err) {
      setError(err instanceof LrcParseError ? err.message : 'Invalid LRC format.')
      return
    }

    const timingMethod: TimingMethod = parsedSong.timestampType === 'word' ? 'lrc-word' : 'lrc-line'
    const alignmentMessage =
      timingMethod === 'lrc-word'
        ? `Enhanced LRC · ${parsedSong.words.length} exact word timestamps.`
        : `Synced LRC · ${parsedSong.lines.length} timed lines · ${parsedSong.words.length} words (approximate line pacing).`

    // If a YouTube URL is entered and not yet loaded (or changed), load YouTube + attach LRC in one flow
    const trimmedYt = youtubeUrl.trim()
    const parsedYt = trimmedYt ? parseYouTubeUrl(trimmedYt) : null
    if (trimmedYt && (!parsedYt || !parsedYt.valid)) {
      setYtError(parsedYt?.error ?? 'Enter a valid YouTube URL.')
      return
    }

    const activeYtId = snap.youtubeVideo?.videoId
    if (parsedYt?.valid && parsedYt.videoId && (playback.kind !== 'youtube' || activeYtId !== parsedYt.videoId)) {
      await handleYouTubeSubmit()
      return
    }

    if (playback.kind === 'youtube' || playback.kind === 'audio' || playback.kind === 'demo') {
      const applied = await applyLrcToActiveSource(parsedSong, {
        closeSheet: true,
        alignmentMessage,
      })
      if (!applied) {
        setError('Load a YouTube video or choose an audio file first.')
        return
      }
    } else if (selectedFile) {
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
    } else {
      setError('Paste a YouTube video URL or choose an audio file to play your LRC constellation.')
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

  async function handleLaunchLocalAudio() {
    setError(null)
    setStatusNote(null)
    if (!selectedFile) {
      setError('Choose an audio file first.')
      return
    }
    if (!lrcText.trim()) {
      setError('Paste or upload LRC lyrics above first.')
      return
    }
    let parsedSong
    try {
      parsedSong = parseLrc(lrcText, {
        id: `lrc-${selectedFile.name}-${selectedFile.size}`,
        title: title.trim() || selectedFile.name.replace(/\.[^.]+$/, ''),
        artist: artist.trim(),
        durationSec: audioDurationSec,
        origin: 'audio',
        languageOverride: lrcLanguage,
      })
    } catch (err) {
      setError(err instanceof LrcParseError ? err.message : 'Invalid LRC format.')
      return
    }

    const timingMethod: TimingMethod = parsedSong.timestampType === 'word' ? 'lrc-word' : 'lrc-line'
    const alignmentMessage =
      timingMethod === 'lrc-word'
        ? `Enhanced LRC · ${parsedSong.words.length} exact word timestamps.`
        : `Synced LRC · ${parsedSong.lines.length} timed lines · ${parsedSong.words.length} words (approximate line pacing).`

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
            lrcLanguage,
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
          languageOverride: lrcLanguage,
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

    setStatusNote(`Loaded LRC for "${item.title}". Load a YouTube video or audio file to play.`)
  }

  function handleDeleteSaved(id: string) {
    const next = savedTracks.filter((t) => t.id !== id)
    writeLocalTracks(next)
    setSavedTracks(next)
  }

  const ytFieldInvalid = Boolean(ytError || (urlValidation && !urlValidation.valid))
  const lrcFieldInvalid = Boolean(error || (lrcText.trim() && lrcPreview.error))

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

        {/* 1. PRIMARY YOUTUBE + LRC WORKFLOW */}
        <section ref={lrcSectionRef} aria-labelledby="youtube-lrc-heading" className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 id="youtube-lrc-heading" className="flex items-center gap-2 font-heading text-xl font-normal tracking-tight">
              <PlaySquare className="size-5 text-star-glow" aria-hidden="true" />
              <span>YouTube + LRC Lyrics</span>
            </h3>

            {youtubeAccessToken ? (
              <button type="button" onClick={clearYouTubeAccess} className={SECONDARY_BUTTON}>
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
                <span>{youtubeAuthBusy ? 'Connecting...' : 'Connect Captions'}</span>
              </button>
            )}
          </div>

          <p className="text-sm leading-relaxed text-stellar-white/70">
            Paste a YouTube music video URL and provide <code className="text-star-glow">.lrc</code> lyrics below. Each word becomes a star synced to the YouTube player.
          </p>

          {/* YouTube URL Input */}
          <form
            data-tutorial-target="youtube-input"
            onSubmit={(event) => {
              event.preventDefault()
              void handleYouTubeSubmit()
            }}
            className="flex flex-col gap-1.5"
          >
            <label htmlFor={ytInputId} className="text-sm font-medium text-stellar-white/85">
              1. YouTube Video URL
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                id={ytInputId}
                type="text"
                inputMode="url"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={youtubeUrl}
                aria-invalid={ytFieldInvalid}
                onChange={(event) => {
                  ytRequestEpochRef.current += 1
                  setYtPending(false)
                  setYoutubeUrl(event.target.value)
                  setYtError(null)
                }}
                placeholder="https://www.youtube.com/watch?v=... or https://youtu.be/..."
                className={`${ytFieldInvalid ? FIELD_ERROR : FIELD_VALID} flex-1`}
              />
              <button type="submit" disabled={ytPending} className={PRIMARY_BUTTON}>
                <Link2 className="size-4" aria-hidden="true" />
                <span>{ytPending ? 'Loading...' : lrcPreview.song ? 'Play YouTube + LRC' : 'Load Video'}</span>
              </button>
            </div>
            <div className="min-h-5">
              {ytError ? (
                <div role="alert" className="flex flex-wrap items-center justify-between gap-2 text-xs text-red-300">
                  <span>{ytError}</span>
                  <button
                    type="button"
                    disabled={ytPending}
                    onClick={() => void handleYouTubeSubmit()}
                    className="shrink-0 rounded-full border border-red-300/40 px-2.5 py-0.5 text-[11px] text-red-200 transition hover:border-red-200 hover:bg-red-400/15"
                  >
                    Retry
                  </button>
                </div>
              ) : urlValidation && !urlValidation.valid ? (
                <p className="text-xs text-amber-200/90">{urlValidation.error}</p>
              ) : (
                <p className="text-xs text-stellar-white/45">Supports youtube.com/watch?v=, youtu.be/, shorts/, and embed/</p>
              )}
            </div>
          </form>

          {ytDiscovery?.video && (
            <div className="flex flex-col gap-2.5 rounded-xl border border-star-glow/20 bg-void-black/50 p-3.5">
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
            </div>
          )}

          {/* Track Metadata */}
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
                className={FIELD_VALID}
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
                className={FIELD_VALID}
              />
            </div>
          </div>

          {/* LRC Upload + Auto-Search Actions */}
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
            <div className="flex max-h-40 flex-col gap-1.5 overflow-y-auto rounded-xl border border-star-glow/20 bg-void-black/50 p-2.5">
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
                      {`${cand.timestampType === 'word' ? 'Enhanced (Word-timed)' : 'Line-timed LRC (Approx cadence)'} · ${formatDuration(cand.duration)} · Match ${Math.round(cand.matchScore * 100)}%`}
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

          {/* LRC Multiline Textarea */}
          <div data-tutorial-target="lrc-input" className="flex flex-col gap-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor={lrcTextId} className="text-sm font-medium text-stellar-white/85">
                2. Paste or edit .lrc lyrics
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-star-glow/90 tabular-nums">
                  {lrcPreview.song
                    ? (() => {
                        const det = lrcPreview.song.languageDetection
                        const langTag = det
                          ? det.uncertain
                            ? 'Uncertain language (fallback active)'
                            : det.isMultilingual
                              ? `${det.detectedLanguages.slice(0, 2).map((l) => LANGUAGE_DISPLAY_NAMES[l]).join(' + ')}`
                              : LANGUAGE_DISPLAY_NAMES[det.language]
                          : null
                        const timingLabel =
                          lrcPreview.song.timestampType === 'word'
                            ? 'Exact Word LRC'
                            : 'Line LRC (Approx)'
                        return `${langTag ? `${langTag} · ` : ''}${timingLabel} · ${lrcPreview.song.words.length} words`
                      })()
                    : lrcText.trim()
                      ? 'Invalid or missing LRC timestamps'
                      : 'Supports [mm:ss.xx], Hindi, বাংলা, Español, 日本語, English'}
                </span>
                <label htmlFor={lrcLangId} className="sr-only">
                  Lyrics language
                </label>
                <select
                  id={lrcLangId}
                  value={lrcLanguage}
                  aria-label="Lyrics language"
                  onChange={(event) => {
                    setLrcLanguage(event.target.value as LanguageSelection)
                  }}
                  className="rounded-lg border border-star-glow/25 bg-void-black/85 px-2.5 py-1 text-xs text-stellar-white transition hover:border-star-glow/55 focus-visible:border-star-glow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-star-glow/40"
                >
                  {LANGUAGE_SELECTOR_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value} className="bg-void-black text-stellar-white">
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <textarea
              id={lrcTextId}
              rows={6}
              spellCheck={false}
              value={lrcText}
              aria-invalid={lrcFieldInvalid}
              onChange={(event) => {
                setLrcText(event.target.value)
                setLrcSource('user')
                setError(null)
              }}
              placeholder={
                '[ti:VESPERA TEST]\n[ar:Demo Artist]\n[00:00.00]Across the silent universe\n[00:04.00]we find our way home\n[00:08.00]tonight'
              }
              className={`${lrcFieldInvalid ? FIELD_ERROR : FIELD_VALID} min-h-[164px] max-h-[340px] resize-y overflow-y-auto font-mono text-xs leading-relaxed`}
            />
            <div className="min-h-5">
              {error ? (
                <p role="alert" className="text-xs text-red-300">
                  {error}
                </p>
              ) : lrcPreview.error && lrcText.trim() ? (
                <p role="status" className="text-xs text-amber-200/90">
                  {lrcPreview.error}
                </p>
              ) : statusNote ? (
                <p className="text-xs text-star-glow">{statusNote}</p>
              ) : null}
            </div>
          </div>

          <button
            type="button"
            disabled={!lrcPreview.song || (!youtubeUrl.trim() && !selectedFile && !playback.kind)}
            onClick={() => void handleLaunchYouTubeAndLrc()}
            className={PRIMARY_BUTTON}
          >
            <Sparkles className="size-4" aria-hidden="true" />
            <span>
              {youtubeUrl.trim() || playback.kind === 'youtube'
                ? 'Sync LRC to YouTube Video'
                : selectedFile
                  ? 'Play Audio & LRC Constellation'
                  : 'Apply LRC Constellation'}
            </span>
          </button>
        </section>

        {/* 2. LOCAL AUDIO FILE OPTION */}
        <section aria-labelledby="audio-file-heading" className="flex flex-col gap-3.5 border-t border-white/10 pt-6">
          <h3 id="audio-file-heading" className="flex items-center gap-2 font-heading text-xl font-normal tracking-tight">
            <FileText className="size-5 text-star-glow" aria-hidden="true" />
            <span>Or Use Local Audio File</span>
          </h3>
          <label
            htmlFor={audioFileId}
            className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-dashed border-star-glow/30 bg-void-black/50 px-3.5 py-3 text-sm text-stellar-white/80 transition hover:border-star-glow"
          >
            <span className="truncate">
              {selectedFile
                ? `${selectedFile.name}${audioDurationSec ? ` (${formatDuration(audioDurationSec)})` : ''}`
                : 'Choose MP3, WAV, OGG, M4A, or FLAC...'}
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

          {selectedFile && (
            <button
              type="button"
              disabled={!lrcPreview.song}
              onClick={() => void handleLaunchLocalAudio()}
              className={SECONDARY_BUTTON}
            >
              <Sparkles className="size-3.5" aria-hidden="true" />
              <span>Play Selected Audio + LRC</span>
            </button>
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
                    <p className="truncate text-xs text-stellar-white/55">{item.artist || 'Synced LRC'}</p>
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
    const raw =
      window.localStorage.getItem(LOCAL_SAVED_KEY) ??
      window.localStorage.getItem(LEGACY_SAVED_KEY)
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
