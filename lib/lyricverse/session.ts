import { LrcParseError, createEmptySong, parseLrc } from '@/src/engines/lyrics/LyricParser'
import { lyricSynchronizer } from '@/src/engines/lyrics/LyricSynchronizer'
import {
  statusMessageFor,
  toEngineSong,
  type LyricAcquisitionResult,
  type LyricMatchCandidate,
} from '@/src/services/lyrics/lyricProvider'
import { transcribeAuthorizedAudio } from '@/src/services/lyrics/lyricTranscription'
import { searchTimedLyrics, selectMatchedCandidate } from '@/src/services/lyrics/timedLyricsProvider'
import { DEMO_SONGS } from './demo-song'
import { createAudioFileSource } from './playback/audio-file-source'
import { createDemoSource } from './playback/demo-source'
import {
  createYouTubeSource,
  extractYouTubeVideoId,
  fetchYouTubeMetadata,
} from './playback/youtube-source'
import type { PlaybackSource } from './playback/types'
import { setFocusedWord, setSong, updateUi } from './state'
import type { Song } from './types'

let source: PlaybackSource | null = null
let activeDemoIndex = 0
let volumeLevel = 0.9
let lastAudioFile: File | null = null

function messageOf(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback
}

async function attach(
  next: PlaybackSource,
  song: Song,
  meta?: Parameters<typeof lyricSynchronizer.attach>[2],
) {
  source?.destroy()
  source = next
  next.setVolume?.(volumeLevel)
  next.setPlaybackRate?.(lyricSynchronizer.getPlaybackRate())
  next.onEnded?.(() => {
    lyricSynchronizer.setEnded(true)
  })
  await setFocusedWord(null)
  await setSong(song)
  lyricSynchronizer.attach(next, song, meta)
}

async function runPlayback(action: () => Promise<void>) {
  lyricSynchronizer.setPending(true)
  lyricSynchronizer.setError(null)
  lyricSynchronizer.setEnded(false)
  try {
    await action()
  } catch (error) {
    lyricSynchronizer.setError(messageOf(error, 'Playback could not start.'))
  } finally {
    lyricSynchronizer.setPending(false)
    lyricSynchronizer.syncNow(true)
  }
}

export function getLastLocalAudioFile(): File | null {
  return lastAudioFile
}

export async function enterDemo(trackIndex = 0) {
  const clampedIndex = ((trackIndex % DEMO_SONGS.length) + DEMO_SONGS.length) % DEMO_SONGS.length
  activeDemoIndex = clampedIndex
  lastAudioFile = null
  const song = DEMO_SONGS[clampedIndex]
  const duration = song.durationSec ?? 98
  await attach(createDemoSource(song, duration), song, {
    acquisitionStatus: 'WORD_TIMING_AVAILABLE',
    acquisitionMessage: statusMessageFor('WORD_TIMING_AVAILABLE'),
    providerName: 'lyricverse-demo',
    failedWordCount: 0,
    candidates: [],
  })
  await updateUi({ phase: 'experience', sheetOpen: false })
  await runPlayback(() => source!.play())
}

export async function selectTrack(trackId: string) {
  const index = DEMO_SONGS.findIndex((song) => song.id === trackId)
  if (index >= 0) {
    await enterDemo(index)
  }
}

export async function nextTrack() {
  await enterDemo(activeDemoIndex + 1)
}

export async function previousTrack() {
  await enterDemo(activeDemoIndex - 1)
}

export async function restartPlayback() {
  if (!source) {
    await enterDemo(activeDemoIndex)
    return
  }
  const wasPlaying = source.isPlaying()
  source.seek(0)
  lyricSynchronizer.setEnded(false)
  lyricSynchronizer.syncNow(true)
  if (!wasPlaying) {
    await runPlayback(() => source!.play())
  }
}

export async function connectLocalAudio(
  file: File,
  lrc: string,
  titleOverride?: string,
  artistOverride?: string,
): Promise<{ error: string | null; acquisition?: LyricAcquisitionResult }> {
  const cleanedTitle = titleOverride?.trim() || file.name.replace(/\.[^.]+$/, '')
  const cleanedArtist = artistOverride?.trim() || ''

  let song: Song = createEmptySong()
  if (lrc.trim()) {
    try {
      song = parseLrc(lrc, { title: cleanedTitle, artist: cleanedArtist })
    } catch (error) {
      return { error: error instanceof LrcParseError ? error.message : 'These lyrics could not be read.' }
    }
  }

  lyricSynchronizer.setPending(true)
  lyricSynchronizer.setError(null)
  try {
    const next = await createAudioFileSource(file, cleanedTitle)
    lastAudioFile = file
    const duration = next.duration()

    if (lrc.trim()) {
      const finalSong: Song = {
        ...song,
        title: next.title,
        artist: cleanedArtist || song.artist,
        durationSec: duration ?? song.durationSec,
      }
      const status = finalSong.timestampType === 'line' ? 'LINE_TIMING_ONLY' : 'WORD_TIMING_AVAILABLE'
      await attach(next, finalSong, {
        acquisitionStatus: status,
        acquisitionMessage: statusMessageFor(status),
        providerName: finalSong.timestampType === 'word' ? 'enhanced-lrc' : 'lrc',
        failedWordCount: finalSong.failedWordCount ?? 0,
      })
      await updateUi({ phase: 'experience', sheetOpen: false })
      await runPlayback(() => next.play())
      return { error: null }
    }

    // No LRC pasted: attach audio first, search Method A timed lyrics honestly.
    const emptyForTrack: Song = {
      ...createEmptySong(),
      id: `audio-${file.name}-${file.size}`,
      title: next.title,
      artist: cleanedArtist,
      durationSec: duration,
    }
    await attach(next, emptyForTrack, {
      acquisitionStatus: 'LOADING',
      acquisitionMessage: statusMessageFor('LOADING'),
      providerName: 'lrclib',
    })
    await runPlayback(() => next.play())

    const acquisition = await searchTimedLyrics({
      title: cleanedTitle,
      artist: cleanedArtist || undefined,
      duration,
    })

    if (acquisition.track) {
      const acquiredSong = toEngineSong(acquisition.track, { origin: 'lrc' })
      const finalSong: Song = {
        ...acquiredSong,
        title: next.title,
        durationSec: duration ?? acquiredSong.durationSec,
        failedWordCount: acquisition.failedWordCount,
      }
      await setSong(finalSong)
      lyricSynchronizer.attach(next, finalSong, {
        acquisitionStatus: acquisition.status,
        acquisitionMessage: acquisition.message,
        providerName: acquisition.provider,
        failedWordCount: acquisition.failedWordCount,
        candidates: acquisition.candidates,
      })
      await updateUi({ phase: 'experience', sheetOpen: false })
    } else {
      const finalStatus =
        acquisition.candidates.length > 1
          ? acquisition.status
          : acquisition.status === 'NO_LYRICS'
            ? 'TRANSCRIPTION_REQUIRED'
            : acquisition.status
      lyricSynchronizer.setAcquisitionState({
        status: finalStatus,
        message:
          acquisition.candidates.length > 1
            ? acquisition.message
            : statusMessageFor(finalStatus),
        providerName: acquisition.provider,
        failedWordCount: acquisition.failedWordCount,
        candidates: acquisition.candidates,
      })
    }

    return { error: null, acquisition }
  } catch (error) {
    const message = messageOf(error, 'This audio file could not be loaded.')
    lyricSynchronizer.setError(message)
    return { error: message }
  } finally {
    lyricSynchronizer.setPending(false)
    lyricSynchronizer.syncNow(true)
  }
}

function cleanYouTubeSearchTitle(raw: string): { title: string; inferredArtist?: string } {
  const stripped = raw
    .replace(/\((?:official\s*(?:music\s*)?video|official\s*audio|lyric\s*video|lyrics|audio|hd|4k|hq)\)/gi, '')
    .replace(/\[(?:official\s*(?:music\s*)?video|official\s*audio|lyric\s*video|lyrics|audio|hd|4k|hq)\]/gi, '')
    .replace(/\s+/g, ' ')
    .trim()

  const dashParts = stripped.split(/\s+-\s+/)
  if (dashParts.length >= 2 && dashParts[0].trim() && dashParts[1].trim()) {
    return {
      inferredArtist: dashParts[0].trim(),
      title: dashParts.slice(1).join(' - ').trim(),
    }
  }

  return { title: stripped || raw.trim() }
}

export async function connectYoutube(
  youtubeUrl: string,
  lrc: string,
  titleOverride?: string,
  artistOverride?: string,
): Promise<{
  error: string | null
  acquisition?: LyricAcquisitionResult
  videoId?: string
  resolvedTitle?: string
  resolvedArtist?: string
}> {
  const videoId = extractYouTubeVideoId(youtubeUrl)
  if (!videoId) {
    return { error: 'Enter a valid YouTube URL (youtube.com/watch?v=... or youtu.be/...) or 11-character video ID.' }
  }

  let parsedLrcSong: Song = createEmptySong()
  if (lrc.trim()) {
    try {
      parsedLrcSong = parseLrc(lrc, {
        title: titleOverride?.trim() || undefined,
        artist: artistOverride?.trim() || undefined,
      })
    } catch (error) {
      return { error: error instanceof LrcParseError ? error.message : 'These lyrics could not be read.' }
    }
  }

  lyricSynchronizer.setPending(true)
  lyricSynchronizer.setError(null)

  try {
    const meta = !titleOverride?.trim() || !artistOverride?.trim() ? await fetchYouTubeMetadata(videoId) : {}
    const displayTitle = titleOverride?.trim() || meta.title || `YouTube (${videoId})`
    const rawArtist = artistOverride?.trim() || meta.author?.replace(/\s*-\s*Topic$/i, '').trim() || ''

    const next = await createYouTubeSource(videoId, displayTitle)
    lastAudioFile = null
    const duration = next.duration()

    if (lrc.trim()) {
      const finalSong: Song = {
        ...parsedLrcSong,
        origin: 'youtube',
        title: next.title,
        artist: rawArtist || parsedLrcSong.artist,
        durationSec: duration ?? parsedLrcSong.durationSec,
      }
      const status = finalSong.timestampType === 'line' ? 'LINE_TIMING_ONLY' : 'WORD_TIMING_AVAILABLE'
      await attach(next, finalSong, {
        acquisitionStatus: status,
        acquisitionMessage: statusMessageFor(status),
        providerName: finalSong.timestampType === 'word' ? 'enhanced-lrc' : 'lrc',
        failedWordCount: finalSong.failedWordCount ?? 0,
      })
      await updateUi({ phase: 'experience', sheetOpen: false })
      await runPlayback(() => next.play())
      return {
        error: null,
        videoId,
        resolvedTitle: next.title,
        resolvedArtist: rawArtist,
      }
    }

    const emptyForTrack: Song = {
      ...createEmptySong(),
      id: `youtube-${videoId}`,
      origin: 'youtube',
      title: next.title,
      artist: rawArtist,
      durationSec: duration,
    }
    await attach(next, emptyForTrack, {
      acquisitionStatus: 'LOADING',
      acquisitionMessage: statusMessageFor('LOADING'),
      providerName: 'lrclib',
    })
    await runPlayback(() => next.play())

    const parsedQuery = cleanYouTubeSearchTitle(titleOverride?.trim() || meta.title || next.title)
    const searchArtist = artistOverride?.trim() || parsedQuery.inferredArtist || rawArtist || undefined

    const acquisition = await searchTimedLyrics({
      title: parsedQuery.title,
      artist: searchArtist,
      duration,
    })

    if (acquisition.track) {
      const acquiredSong = toEngineSong(acquisition.track, { origin: 'youtube' })
      const finalSong: Song = {
        ...acquiredSong,
        title: next.title,
        durationSec: duration ?? acquiredSong.durationSec,
        failedWordCount: acquisition.failedWordCount,
      }
      await setSong(finalSong)
      lyricSynchronizer.attach(next, finalSong, {
        acquisitionStatus: acquisition.status,
        acquisitionMessage: acquisition.message,
        providerName: acquisition.provider,
        failedWordCount: acquisition.failedWordCount,
        candidates: acquisition.candidates,
      })
      await updateUi({ phase: 'experience', sheetOpen: false })
    } else {
      const status = acquisition.candidates.length > 1 ? acquisition.status : 'NO_LYRICS'
      lyricSynchronizer.setAcquisitionState({
        status,
        message: acquisition.candidates.length > 1 ? acquisition.message : statusMessageFor('NO_LYRICS'),
        providerName: acquisition.provider,
        failedWordCount: acquisition.failedWordCount,
        candidates: acquisition.candidates,
      })
    }

    return {
      error: null,
      acquisition,
      videoId,
      resolvedTitle: next.title,
      resolvedArtist: searchArtist,
    }
  } catch (error) {
    const message = messageOf(error, 'Could not load audio from this YouTube link.')
    lyricSynchronizer.setError(message)
    return { error: message }
  } finally {
    lyricSynchronizer.setPending(false)
    lyricSynchronizer.syncNow(true)
  }
}

export async function searchAndApplyTimedLyrics(input: {
  title: string
  artist?: string
  duration?: number | null
}): Promise<LyricAcquisitionResult> {
  lyricSynchronizer.setAcquisitionState({
    status: 'LOADING',
    message: statusMessageFor('LOADING'),
    providerName: 'lrclib',
  })

  const result = await searchTimedLyrics(input)
  if (result.track) {
    const song = toEngineSong(result.track, { origin: 'lrc' })
    const finalSong: Song = {
      ...song,
      failedWordCount: result.failedWordCount,
      durationSec: source?.duration() ?? song.durationSec,
    }
    await applyAcquiredSong(finalSong, result)
  } else {
    lyricSynchronizer.setAcquisitionState({
      status: result.status,
      message: result.message,
      providerName: result.provider,
      failedWordCount: result.failedWordCount,
      candidates: result.candidates,
    })
  }
  return result
}

export async function applyMatchedCandidate(candidate: LyricMatchCandidate): Promise<LyricAcquisitionResult> {
  const result = selectMatchedCandidate(candidate)
  if (result.track) {
    const song = toEngineSong(result.track, { origin: 'lrc' })
    const finalSong: Song = {
      ...song,
      failedWordCount: result.failedWordCount,
      durationSec: source?.duration() ?? song.durationSec,
    }
    await applyAcquiredSong(finalSong, result)
  } else {
    lyricSynchronizer.setAcquisitionState({
      status: result.status,
      message: result.message,
      providerName: result.provider,
      failedWordCount: result.failedWordCount,
      candidates: [],
    })
  }
  return result
}

export async function transcribeAndApplyAudio(input: {
  file: File
  title?: string
  artist?: string
  authorized: boolean
}): Promise<LyricAcquisitionResult> {
  lyricSynchronizer.setAcquisitionState({
    status: 'LOADING',
    message: statusMessageFor('LOADING'),
    providerName: 'gemini-3.5-transcribe',
  })

  if (!source || lastAudioFile !== input.file) {
    try {
      const next = await createAudioFileSource(input.file, input.title)
      lastAudioFile = input.file
      await attach(
        next,
        {
          ...createEmptySong(),
          title: next.title,
          artist: input.artist?.trim() || '',
          durationSec: next.duration(),
        },
        {
          acquisitionStatus: 'LOADING',
          acquisitionMessage: statusMessageFor('LOADING'),
          providerName: 'gemini-3.5-transcribe',
        },
      )
      await runPlayback(() => next.play())
    } catch {
      // Keep error reporting clean from transcription result below
    }
  }

  const result = await transcribeAuthorizedAudio({
    file: input.file,
    title: input.title,
    artist: input.artist,
    duration: source?.duration() ?? null,
    authorized: input.authorized,
  })

  if (result.track) {
    const song = toEngineSong(result.track, { origin: 'lrc' })
    const finalSong: Song = {
      ...song,
      failedWordCount: result.failedWordCount,
      durationSec: source?.duration() ?? song.durationSec,
    }
    await applyAcquiredSong(finalSong, result)
  } else {
    lyricSynchronizer.setAcquisitionState({
      status: result.status,
      message: result.message,
      providerName: result.provider,
      failedWordCount: result.failedWordCount,
    })
  }
  return result
}

async function applyAcquiredSong(song: Song, result: LyricAcquisitionResult) {
  const baseDemo = DEMO_SONGS[activeDemoIndex]
  const targetDuration = Math.max(song.durationSec ?? 0, baseDemo.durationSec ?? 98)

  if (!source || source.kind === 'demo') {
    const nextSource = createDemoSource(
      { ...baseDemo, title: song.title || baseDemo.title },
      targetDuration,
    )
    await attach(nextSource, { ...song, durationSec: targetDuration }, {
      acquisitionStatus: result.status,
      acquisitionMessage: result.message,
      providerName: result.provider,
      failedWordCount: result.failedWordCount,
      candidates: result.candidates,
    })
    await updateUi({ phase: 'experience', sheetOpen: false })
    await runPlayback(() => nextSource.play())
    return
  }

  await setSong(song)
  lyricSynchronizer.attach(source, song, {
    acquisitionStatus: result.status,
    acquisitionMessage: result.message,
    providerName: result.provider,
    failedWordCount: result.failedWordCount,
    candidates: result.candidates,
  })
  await updateUi({ phase: 'experience', sheetOpen: false })
  if (!source.isPlaying()) {
    await runPlayback(() => source!.play())
  }
}

export async function applyTimedLyricsOnly(lrc: string, title?: string, artist?: string): Promise<string | null> {
  let song: Song
  try {
    song = parseLrc(lrc, { title, artist })
  } catch (error) {
    return error instanceof LrcParseError ? error.message : 'These lyrics could not be read.'
  }

  const status = song.timestampType === 'line' ? 'LINE_TIMING_ONLY' : 'WORD_TIMING_AVAILABLE'
  const meta = {
    acquisitionStatus: status,
    acquisitionMessage: statusMessageFor(status),
    providerName: song.timestampType === 'word' ? 'enhanced-lrc' : 'lrc-paced',
    failedWordCount: song.failedWordCount ?? 0,
  } as const

  const baseDemo = DEMO_SONGS[activeDemoIndex]
  const targetDuration = Math.max(song.durationSec ?? 0, baseDemo.durationSec ?? 98)

  if (!source || source.kind === 'demo') {
    const nextSource = createDemoSource(
      { ...baseDemo, title: song.title || baseDemo.title },
      targetDuration,
    )
    await attach(nextSource, { ...song, durationSec: targetDuration }, meta)
    await updateUi({ phase: 'experience', sheetOpen: false })
    await runPlayback(() => nextSource.play())
    return null
  }

  const syncedSong: Song = {
    ...song,
    title: source.title || song.title,
    durationSec: source.duration() ?? song.durationSec,
  }
  await setSong(syncedSong)
  lyricSynchronizer.attach(source, syncedSong, meta)
  await updateUi({ phase: 'experience', sheetOpen: false })
  if (!source.isPlaying()) {
    await runPlayback(() => source!.play())
  }
  return null
}

export function togglePlayback() {
  if (!source) return Promise.resolve()
  if (source.isPlaying()) {
    source.pause()
    lyricSynchronizer.syncNow(true)
    return Promise.resolve()
  }
  return runPlayback(() => source!.play())
}

export function seekTo(seconds: number) {
  if (!source) return
  source.seek(seconds)
  lyricSynchronizer.setEnded(false)
  lyricSynchronizer.syncNow(true)
}

export function setVolume(level: number) {
  volumeLevel = Math.min(Math.max(level, 0), 1)
  source?.setVolume?.(volumeLevel)
  return updateUi({ volume: volumeLevel })
}

export function setPlaybackRate(rate: number) {
  lyricSynchronizer.setPlaybackRate(rate)
}

export function setSyncOffsetMs(offsetMs: number) {
  lyricSynchronizer.setSyncOffsetMs(offsetMs)
}

export function skipBy(seconds: number) {
  if (!source) return
  seekTo(Math.max(0, source.getTime() + seconds))
}

export async function exitExperience() {
  source?.destroy()
  source = null
  lastAudioFile = null
  const empty = createEmptySong()
  lyricSynchronizer.attach(null, empty)
  await Promise.all([
    setFocusedWord(null),
    setSong(empty),
    updateUi({ phase: 'intro', sheetOpen: false, settingsOpen: false }),
  ])
}
