import { createEmptySong } from '@/src/engines/lyrics/LyricParser'
import { lyricSynchronizer } from '@/src/engines/lyrics/LyricSynchronizer'
import { DEMO_SONGS } from './demo-song'
import { errorRecoveryManager } from './error-recovery'
import { createAudioFileSource } from './playback/audio-file-source'
import { createDemoSource } from './playback/demo-source'
import { createYouTubeSource } from './playback/youtube-source'
import { YouTubeLoadCancelledError, youtubePlayerManager } from './playback/youtube-player-manager'
import type { PlaybackSource } from './playback/types'
import { setFocusedWord, setSong, updateUi } from './state'
import type { AlignmentStatus, DiscoveryState, Song, TimingMethod, YouTubeVideoMetadata } from './types'

let source: PlaybackSource | null = null
let activeDemoIndex = 0
let volumeLevel = 0.9
let lastAudioFile: File | null = null
let sessionEpoch = 0
let lastYouTubeInput: {
  video: YouTubeVideoMetadata
  song: Song
  timingMethod: TimingMethod
  alignmentStatus: AlignmentStatus
  discoveryState: DiscoveryState
  alignmentMessage: string
  autoPlay?: boolean
  closeSheet?: boolean
} | null = null

function messageOf(error: unknown, fallback: string) {
  const normalized = errorRecoveryManager.report(error, { source: 'playback', fallback })
  if (normalized?.userMessage) return normalized.userMessage
  return error instanceof Error && error.message ? error.message : fallback
}

async function attach(
  next: PlaybackSource,
  song: Song,
  epoch: number,
  meta?: {
    timingMethod?: TimingMethod
    alignmentStatus?: AlignmentStatus
    discoveryState?: DiscoveryState
    alignmentMessage?: string
    failedWordCount?: number
  },
): Promise<boolean> {
  if (epoch !== sessionEpoch) {
    next.destroy()
    return false
  }
  source?.destroy()
  source = next
  next.setVolume?.(volumeLevel)
  next.setPlaybackRate?.(lyricSynchronizer.getPlaybackRate())
  next.onEnded?.(() => {
    if (epoch !== sessionEpoch || source !== next) return
    lyricSynchronizer.setEnded(true)
  })
  await setFocusedWord(null)
  await setSong(song)
  if (epoch !== sessionEpoch || source !== next) {
    return false
  }
  lyricSynchronizer.attach(next, song, meta)
  return true
}

async function runPlayback(action: () => Promise<void>, epoch = sessionEpoch) {
  if (epoch !== sessionEpoch) return
  lyricSynchronizer.setPending(true)
  lyricSynchronizer.setError(null)
  lyricSynchronizer.setEnded(false)
  try {
    await action()
  } catch (error) {
    if (epoch !== sessionEpoch) return
    lyricSynchronizer.setError(messageOf(error, 'Playback could not start.'))
  } finally {
    if (epoch === sessionEpoch) {
      lyricSynchronizer.setPending(false)
      lyricSynchronizer.syncNow(true)
    }
  }
}

export function getLastLocalAudioFile(): File | null {
  return lastAudioFile
}

export async function enterDemo(trackIndex = 0) {
  const epoch = ++sessionEpoch
  youtubePlayerManager.destroyActivePlayer()
  lastYouTubeInput = null
  const clampedIndex = ((trackIndex % DEMO_SONGS.length) + DEMO_SONGS.length) % DEMO_SONGS.length
  activeDemoIndex = clampedIndex
  lastAudioFile = null
  const song = DEMO_SONGS[clampedIndex]
  const duration = song.durationSec ?? 78
  const demoSrc = createDemoSource(song, duration)
  const attached = await attach(demoSrc, song, epoch, {
    timingMethod: 'demo-timing',
    alignmentStatus: 'aligned',
    discoveryState: 'WORD_TIMING',
    alignmentMessage: 'Demo Timing · Beat-locked synthesized vocals & pre-authored word timestamps.',
    failedWordCount: 0,
  })
  if (!attached || epoch !== sessionEpoch) return
  await updateUi({ phase: 'experience', sheetOpen: false })
  await runPlayback(() => demoSrc.play(), epoch)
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
  const epoch = sessionEpoch
  const wasPlaying = source.isPlaying()
  source.seek(0)
  lyricSynchronizer.setEnded(false)
  lyricSynchronizer.syncNow(true)
  if (!wasPlaying) {
    await runPlayback(() => source!.play(), epoch)
  }
}

/**
 * Attaches an official YouTube IFrame player source alongside automatic lyric discovery state
 * (State A word timing, State B lower-precision line fallback, or State C no transcript).
 */
export async function attachYouTubeVideo(input: {
  video: YouTubeVideoMetadata
  song: Song
  timingMethod: TimingMethod
  alignmentStatus: AlignmentStatus
  discoveryState: DiscoveryState
  alignmentMessage: string
  autoPlay?: boolean
  closeSheet?: boolean
}): Promise<{ error: string | null; cancelled?: boolean }> {
  const epoch = ++sessionEpoch
  lastAudioFile = null
  lastYouTubeInput = input

  // Destroy any non-YouTube active source immediately so old audio stops playing while YouTube initializes
  if (source && source.kind !== 'youtube') {
    source.destroy()
    source = null
  }
  youtubePlayerManager.destroyActivePlayer()

  lyricSynchronizer.setPending(true)
  lyricSynchronizer.setError(null)
  lyricSynchronizer.setEnded(false)

  try {
    const preSong: Song = {
      ...input.song,
      origin: 'youtube',
      thumbnailUrl: input.song.thumbnailUrl || input.video.thumbnailUrl,
      youtubeVideo: input.video,
      timingMethod: input.timingMethod,
      alignmentStatus: input.alignmentStatus,
      discoveryState: input.discoveryState,
    }

    // Ensure Experience + YouTubePlayerHost DOM container is mounted before instantiating YT.Player
    await setFocusedWord(null)
    await setSong(preSong)
    if (epoch !== sessionEpoch) return { error: null, cancelled: true }

    await updateUi({ phase: 'experience', sheetOpen: !(input.closeSheet ?? true) })
    if (epoch !== sessionEpoch) return { error: null, cancelled: true }

    const next = await createYouTubeSource(
      input.video.videoId,
      preSong.title,
      input.video.durationSec,
      {
        onStatusChange: (st) => {
          if (epoch !== sessionEpoch) return
          if (st.error) {
            lyricSynchronizer.setError(st.error)
          } else {
            lyricSynchronizer.setError(null)
          }
          lyricSynchronizer.setPending(st.buffering)
          lyricSynchronizer.setEnded(st.ended)
          if (st.autoplayBlocked) {
            lyricSynchronizer.setAlignmentState({
              alignmentStatus: input.alignmentStatus,
              timingMethod: input.timingMethod,
              discoveryState: input.discoveryState,
              alignmentMessage: 'Click Play on the YouTube player or press Play below to start playback.',
            })
          }
          lyricSynchronizer.syncNow(true)
        },
        onTimeSync: () => {
          if (epoch !== sessionEpoch) return
          lyricSynchronizer.syncNow(true)
        },
      },
    )

    if (epoch !== sessionEpoch) {
      next.destroy()
      return { error: null, cancelled: true }
    }

    const resolvedSong: Song = {
      ...preSong,
      durationSec: next.duration() ?? preSong.durationSec,
    }
    const attached = await attach(next, resolvedSong, epoch, {
      timingMethod: input.timingMethod,
      alignmentStatus: input.alignmentStatus,
      discoveryState: input.discoveryState,
      alignmentMessage: input.alignmentMessage,
      failedWordCount: resolvedSong.failedWordCount ?? 0,
    })

    if (!attached || epoch !== sessionEpoch) return { error: null, cancelled: true }

    if (input.autoPlay) {
      await runPlayback(() => next.play(), epoch)
    }
    return { error: null }
  } catch (error) {
    if (error instanceof YouTubeLoadCancelledError || epoch !== sessionEpoch) {
      return { error: null, cancelled: true }
    }
    const message = messageOf(error, 'Could not initialize the official YouTube player.')
    lyricSynchronizer.setError(message)
    return { error: message }
  } finally {
    if (epoch === sessionEpoch) {
      lyricSynchronizer.setPending(false)
      lyricSynchronizer.syncNow(true)
    }
  }
}

export async function retryActiveYouTubeVideo(): Promise<{ error: string | null }> {
  if (!lastYouTubeInput) {
    return { error: 'No YouTube video selected to retry.' }
  }
  const res = await attachYouTubeVideo({
    ...lastYouTubeInput,
    autoPlay: true,
  })
  return { error: res.error }
}

/**
 * Attaches a user-uploaded audio file (MP3, WAV, OGG, M4A, etc.) via HTMLAudioElement
 * and synchronizes it with word timestamps generated by Method A or Method B.
 */
export async function attachAudioWithSong(input: {
  file: File
  song: Song
  timingMethod: TimingMethod
  alignmentStatus: AlignmentStatus
  alignmentMessage?: string
  autoPlay?: boolean
  closeSheet?: boolean
}): Promise<{ error: string | null; durationSec: number | null }> {
  const epoch = ++sessionEpoch
  youtubePlayerManager.destroyActivePlayer()
  lastYouTubeInput = null
  lyricSynchronizer.setPending(true)
  lyricSynchronizer.setError(null)
  try {
    const reuseExisting = source && source.kind === 'audio' && lastAudioFile === input.file
    const next = reuseExisting ? source! : await createAudioFileSource(input.file, input.song.title)
    if (epoch !== sessionEpoch) {
      if (!reuseExisting) next.destroy()
      return { error: null, durationSec: null }
    }

    lastAudioFile = input.file
    const audioDuration = next.duration()
    const lastWordEnd =
      input.song.words.length > 0 ? input.song.words[input.song.words.length - 1].end : 0
    const durationSec =
      audioDuration && audioDuration > 0
        ? Math.max(audioDuration, lastWordEnd)
        : input.song.durationSec ?? (lastWordEnd > 0 ? lastWordEnd : null)

    const finalSong: Song = {
      ...input.song,
      origin: 'audio',
      thumbnailUrl: input.song.thumbnailUrl || '/assets/covers/cosmos-prism.jpg',
      timingMethod: input.timingMethod,
      alignmentStatus: input.alignmentStatus,
      discoveryState: input.song.discoveryState ?? 'WORD_TIMING',
      durationSec,
    }

    if (reuseExisting) {
      await setFocusedWord(null)
      await setSong(finalSong)
      lyricSynchronizer.attach(next, finalSong, {
        timingMethod: input.timingMethod,
        alignmentStatus: input.alignmentStatus,
        discoveryState: finalSong.discoveryState,
        alignmentMessage: input.alignmentMessage,
        failedWordCount: finalSong.failedWordCount ?? 0,
      })
    } else {
      const attached = await attach(next, finalSong, epoch, {
        timingMethod: input.timingMethod,
        alignmentStatus: input.alignmentStatus,
        discoveryState: finalSong.discoveryState,
        alignmentMessage: input.alignmentMessage,
        failedWordCount: finalSong.failedWordCount ?? 0,
      })
      if (!attached || epoch !== sessionEpoch) {
        return { error: null, durationSec: null }
      }
    }

    if (input.closeSheet) {
      await updateUi({ phase: 'experience', sheetOpen: false })
    }
    if (input.autoPlay && epoch === sessionEpoch) {
      next.seek(0)
      await runPlayback(() => next.play(), epoch)
    }
    return { error: null, durationSec }
  } catch (error) {
    if (epoch !== sessionEpoch) return { error: null, durationSec: null }
    const message = messageOf(error, 'This audio file could not be loaded.')
    lyricSynchronizer.setError(message)
    return { error: message, durationSec: null }
  } finally {
    if (epoch === sessionEpoch) {
      lyricSynchronizer.setPending(false)
      lyricSynchronizer.syncNow(true)
    }
  }
}

/**
 * Applies a parsed LRC / Enhanced LRC song onto whichever source is currently active
 * (e.g. an already-playing YouTube embed or uploaded audio track) without restarting it.
 */
export async function applyLrcToActiveSource(
  lrcSong: Song,
  options?: { closeSheet?: boolean; alignmentMessage?: string },
): Promise<boolean> {
  if (!source) return false
  const epoch = sessionEpoch
  const sourceDuration = source.duration()
  const durationSec =
    sourceDuration && sourceDuration > 0
      ? Math.max(sourceDuration, lrcSong.durationSec ?? 0)
      : lrcSong.durationSec

  const currentSong = lyricSynchronizer.getSnapshot()
  const fallbackCover = source.kind === 'audio' ? '/assets/covers/cosmos-prism.jpg' : undefined
  const finalSong: Song = {
    ...lrcSong,
    origin: source.kind === 'youtube' ? 'youtube' : source.kind === 'audio' ? 'audio' : 'lrc',
    thumbnailUrl:
      lrcSong.thumbnailUrl ||
      currentSong.youtubeVideo?.thumbnailUrl ||
      fallbackCover,
    youtubeVideo: currentSong.youtubeVideo ?? lrcSong.youtubeVideo,
    timingMethod: lrcSong.timingMethod ?? (lrcSong.timestampType === 'word' ? 'lrc-word' : 'lrc-line'),
    alignmentStatus: 'aligned',
    discoveryState: lrcSong.timestampType === 'word' ? 'WORD_TIMING' : 'LINE_TIMING',
    durationSec,
  }

  if (lastYouTubeInput && source.kind === 'youtube') {
    lastYouTubeInput = {
      ...lastYouTubeInput,
      song: finalSong,
      timingMethod: finalSong.timingMethod ?? 'lrc-line',
      alignmentStatus: 'aligned',
      discoveryState: finalSong.discoveryState ?? 'LINE_TIMING',
      alignmentMessage: options?.alignmentMessage ?? lastYouTubeInput.alignmentMessage,
    }
  }

  await setFocusedWord(null)
  await setSong(finalSong)
  if (epoch !== sessionEpoch || !source) return false
  lyricSynchronizer.attach(source, finalSong, {
    timingMethod: finalSong.timingMethod,
    alignmentStatus: 'aligned',
    discoveryState: finalSong.discoveryState,
    alignmentMessage: options?.alignmentMessage,
    failedWordCount: finalSong.failedWordCount ?? 0,
  })
  if (options?.closeSheet) {
    await updateUi({ phase: 'experience', sheetOpen: false })
  }
  return true
}

/**
 * Updates the active song's word timings in real time without tearing down audio playback.
 */
export async function updateActiveSongTimings(
  song: Song,
  meta: {
    timingMethod: TimingMethod
    alignmentStatus: AlignmentStatus
    alignmentMessage?: string
  },
) {
  const durationSec = source?.duration() ?? song.durationSec
  const finalSong: Song = {
    ...song,
    thumbnailUrl: song.thumbnailUrl || (source?.kind === 'audio' ? '/assets/covers/cosmos-prism.jpg' : undefined),
    timingMethod: meta.timingMethod,
    alignmentStatus: meta.alignmentStatus,
    durationSec,
  }
  await setSong(finalSong)
  lyricSynchronizer.attach(source, finalSong, meta)
}

export function pausePlayback() {
  if (!source) return
  if (source.isPlaying()) {
    source.pause()
    lyricSynchronizer.syncNow(true)
  }
}

export function togglePlayback() {
  if (!source) return Promise.resolve()
  const epoch = sessionEpoch
  if (source.isPlaying()) {
    source.pause()
    lyricSynchronizer.syncNow(true)
    return Promise.resolve()
  }
  return runPlayback(() => source!.play(), epoch)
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
  sessionEpoch += 1
  youtubePlayerManager.destroyActivePlayer()
  lastYouTubeInput = null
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
