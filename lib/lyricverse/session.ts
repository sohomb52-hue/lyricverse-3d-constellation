import { DEMO_DURATION, DEMO_SONG } from './demo-song'
import { LrcParseError, parseLrc } from './lrc'
import { emptySong } from './song'
import { createDemoSource } from './playback/demo-source'
import { playbackClock } from './playback/clock'
import type { PlaybackSource } from './playback/types'
import { createYouTubeSource, parseYouTubeVideoId } from './playback/youtube-source'
import {
  DEFAULT_PLAYBACK,
  setSong,
  updatePlayback,
  updateUi,
  type PlaybackState,
} from './state'
import type { Song } from './types'

const SNAPSHOT_INTERVAL_MS = 250
const MEDIA_HOST_ID = 'lyricverse-media-host'

let source: PlaybackSource | null = null
let ticker: ReturnType<typeof setInterval> | null = null
let pending = false
let lastSnapshot = ''
let lastError: string | null = null

let volumeLevel = 0.9

function currentStatus(): PlaybackState['status'] {
  if (!source) return 'idle'
  if (pending) return 'loading'
  if (lastError) return 'error'
  return source.isPlaying() ? 'playing' : 'paused'
}

function snapshot(): PlaybackState {
  const duration = source?.duration() ?? null
  const time = source ? Math.min(source.getTime(), duration ?? Infinity) : 0
  return {
    status: currentStatus(),
    time: Math.round(time * 100) / 100,
    duration,
    title: source?.title ?? '',
    kind: source?.kind ?? null,
    error: lastError,
  }
}

function publish() {
  const next = snapshot()
  const serialised = JSON.stringify(next)
  if (serialised === lastSnapshot) return
  lastSnapshot = serialised
  void updatePlayback(next)
}

function startTicker() {
  if (ticker) return
  ticker = setInterval(publish, SNAPSHOT_INTERVAL_MS)
}

function stopTicker() {
  if (!ticker) return
  clearInterval(ticker)
  ticker = null
}

function messageOf(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback
}

async function attach(next: PlaybackSource, song: Song) {
  source?.destroy()
  source = next
  next.setVolume?.(volumeLevel)
  playbackClock.setSource(next)
  lastError = null
  await setSong(song)
  startTicker()
  publish()
}

async function runPlayback(action: () => Promise<void>) {
  pending = true
  publish()
  try {
    await action()
    lastError = null
  } catch (error) {
    lastError = messageOf(error, 'Playback could not start.')
  } finally {
    pending = false
    publish()
  }
}

export async function enterDemo() {
  await attach(createDemoSource(DEMO_SONG, DEMO_DURATION), DEMO_SONG)
  await updateUi({ phase: 'experience', sheetOpen: false })
  await togglePlayback()
}

/**
 * Loads a YouTube video with optional timed lyrics. Returns an error message for
 * the form to show, or null on success. The lyrics are validated before any
 * player is created, so a bad LRC file never leaves a half-loaded video.
 */
export async function connectYouTube(url: string, lrc: string): Promise<string | null> {
  const videoId = parseYouTubeVideoId(url)
  if (!videoId) return 'Paste a valid YouTube link, such as https://youtu.be/VIDEO_ID.'

  let song: Song
  try {
    song = lrc.trim() ? parseLrc(lrc) : emptySong()
  } catch (error) {
    return error instanceof LrcParseError ? error.message : 'These lyrics could not be read.'
  }

  const host = document.getElementById(MEDIA_HOST_ID)
  if (!host) return 'The player container is not ready. Try again.'

  pending = true
  publish()
  try {
    const next = await createYouTubeSource(videoId, host)
    await attach(next, song)
    await updateUi({ phase: 'experience', sheetOpen: false })
    return null
  } catch (error) {
    return messageOf(error, 'The video could not be loaded.')
  } finally {
    pending = false
    publish()
  }
}

export function togglePlayback() {
  if (!source) return Promise.resolve()
  if (source.isPlaying()) {
    source.pause()
    publish()
    return Promise.resolve()
  }
  return runPlayback(() => source!.play())
}

export function seekTo(seconds: number) {
  if (!source) return
  source.seek(seconds)
  publish()
}

export function setVolume(level: number) {
  volumeLevel = Math.min(Math.max(level, 0), 1)
  source?.setVolume?.(volumeLevel)
  return updateUi({ volume: volumeLevel })
}

export function skipBy(seconds: number) {
  if (!source) return
  seekTo(Math.max(0, source.getTime() + seconds))
}

export async function exitExperience() {
  stopTicker()
  source?.destroy()
  source = null
  pending = false
  lastError = null
  playbackClock.setSource(null)
  lastSnapshot = ''
  await Promise.all([
    setSong(emptySong()),
    updatePlayback(DEFAULT_PLAYBACK),
    updateUi({ phase: 'intro', sheetOpen: false, settingsOpen: false }),
  ])
}
