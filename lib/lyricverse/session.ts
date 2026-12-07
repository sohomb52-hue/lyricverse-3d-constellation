import { LrcParseError, createEmptySong, parseLrc } from '@/src/engines/lyrics/LyricParser'
import { lyricSynchronizer } from '@/src/engines/lyrics/LyricSynchronizer'
import { DEMO_SONGS } from './demo-song'
import { createAudioFileSource } from './playback/audio-file-source'
import { createDemoSource } from './playback/demo-source'
import type { PlaybackSource } from './playback/types'
import { setFocusedWord, setSong, updateUi } from './state'
import type { Song } from './types'

let source: PlaybackSource | null = null
let activeDemoIndex = 0
let volumeLevel = 0.9

function messageOf(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback
}

async function attach(next: PlaybackSource, song: Song) {
  source?.destroy()
  source = next
  next.setVolume?.(volumeLevel)
  next.setPlaybackRate?.(lyricSynchronizer.getPlaybackRate())
  next.onEnded?.(() => {
    lyricSynchronizer.setEnded(true)
  })
  await setFocusedWord(null)
  await setSong(song)
  lyricSynchronizer.attach(next, song)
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

export async function enterDemo(trackIndex = 0) {
  const clampedIndex = ((trackIndex % DEMO_SONGS.length) + DEMO_SONGS.length) % DEMO_SONGS.length
  activeDemoIndex = clampedIndex
  const song = DEMO_SONGS[clampedIndex]
  const duration = song.durationSec ?? 98
  await attach(createDemoSource(song, duration), song)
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

export async function connectLocalAudio(file: File, lrc: string, titleOverride?: string): Promise<string | null> {
  let song: Song
  try {
    song = lrc.trim()
      ? parseLrc(lrc, { title: titleOverride?.trim() || file.name.replace(/\.[^.]+$/, '') })
      : createEmptySong()
  } catch (error) {
    return error instanceof LrcParseError ? error.message : 'These lyrics could not be read.'
  }

  lyricSynchronizer.setPending(true)
  lyricSynchronizer.setError(null)
  try {
    const next = await createAudioFileSource(file, titleOverride)
    const duration = next.duration()
    const finalSong: Song = {
      ...song,
      title: next.title,
      durationSec: duration ?? song.durationSec,
    }
    await attach(next, finalSong)
    await updateUi({ phase: 'experience', sheetOpen: false })
    await runPlayback(() => next.play())
    return null
  } catch (error) {
    const message = messageOf(error, 'This audio file could not be loaded.')
    lyricSynchronizer.setError(message)
    return message
  } finally {
    lyricSynchronizer.setPending(false)
    lyricSynchronizer.syncNow(true)
  }
}

export async function applyTimedLyricsOnly(lrc: string, title?: string): Promise<string | null> {
  let song: Song
  try {
    song = parseLrc(lrc, { title })
  } catch (error) {
    return error instanceof LrcParseError ? error.message : 'These lyrics could not be read.'
  }

  if (!source) {
    const baseDemo = DEMO_SONGS[activeDemoIndex]
    const nextSource = createDemoSource(
      { ...baseDemo, title: song.title || baseDemo.title },
      baseDemo.durationSec ?? 98,
    )
    await attach(nextSource, { ...song, durationSec: baseDemo.durationSec ?? 98 })
    await updateUi({ phase: 'experience', sheetOpen: false })
    await runPlayback(() => nextSource.play())
    return null
  }

  await setSong(song)
  lyricSynchronizer.attach(source, song)
  await updateUi({ phase: 'experience', sheetOpen: false })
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

export function skipBy(seconds: number) {
  if (!source) return
  seekTo(Math.max(0, source.getTime() + seconds))
}

export async function exitExperience() {
  source?.destroy()
  source = null
  const empty = createEmptySong()
  lyricSynchronizer.attach(null, empty)
  await Promise.all([
    setFocusedWord(null),
    setSong(empty),
    updateUi({ phase: 'intro', sheetOpen: false, settingsOpen: false }),
  ])
}
