import { statusMessageFor, type LyricAcquisitionResult } from './lyricProvider'
import { alignRecognizedWords, type RawAlignedWord } from './wordAligner'

const MAX_AUDIO_BYTES = 20 * 1024 * 1024

export async function transcribeAuthorizedAudio(input: {
  file: File
  title?: string
  artist?: string
  duration?: number | null
  authorized: boolean
}): Promise<LyricAcquisitionResult> {
  if (!input.authorized) {
    return {
      status: 'UNSUPPORTED_SOURCE',
      message: statusMessageFor('UNSUPPORTED_SOURCE'),
      provider: 'gemini-3.5-transcribe',
      track: null,
      candidates: [],
      failedWordCount: 0,
      cacheHit: false,
      error: 'Explicit authorization is required before transcribing audio.',
    }
  }

  if (input.file.size > MAX_AUDIO_BYTES) {
    return {
      status: 'TRANSCRIPTION_REQUIRED',
      message: statusMessageFor('TRANSCRIPTION_REQUIRED'),
      provider: 'gemini-3.5-transcribe',
      track: null,
      candidates: [],
      failedWordCount: 0,
      cacheHit: false,
      error: 'Audio file exceeds the 20 MB server transcription limit.',
    }
  }

  try {
    const formData = new FormData()
    formData.append('audio', input.file)
    formData.append('authorized', 'true')
    if (input.title?.trim()) formData.append('title', input.title.trim())
    if (input.artist?.trim()) formData.append('artist', input.artist.trim())
    if (input.duration && Number.isFinite(input.duration)) {
      formData.append('duration', String(input.duration))
    }

    const res = await fetch('/api/lyrics/transcribe', {
      method: 'POST',
      body: formData,
    })

    const body = (await res.json().catch(() => ({}))) as {
      provider?: string
      words?: RawAlignedWord[]
      duration?: number
      error?: string
    }

    if (!res.ok) {
      return {
        status: 'TRANSCRIPTION_REQUIRED',
        message: statusMessageFor('TRANSCRIPTION_REQUIRED'),
        provider: body.provider || 'gemini-3.5-transcribe',
        track: null,
        candidates: [],
        failedWordCount: 0,
        cacheHit: false,
        error: body.error || `Audio transcription failed (${res.status}).`,
      }
    }

    const aligned = alignRecognizedWords({
      trackId: `transcribed-${input.file.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}-${input.file.size}`,
      title: input.title?.trim() || input.file.name.replace(/\.[^.]+$/, ''),
      artist: input.artist?.trim() || '',
      duration: body.duration ?? input.duration ?? 0,
      words: body.words ?? [],
    })

    if (!aligned.track) {
      return {
        status: 'NO_LYRICS',
        message: statusMessageFor('NO_LYRICS'),
        provider: body.provider || 'gemini-3.5-transcribe',
        track: null,
        candidates: [],
        failedWordCount: aligned.failedWordCount,
        cacheHit: false,
        error: 'No intelligible singing or spoken words were detected in the audio.',
      }
    }

    return {
      status: 'WORD_TIMING_AVAILABLE',
      message: statusMessageFor('WORD_TIMING_AVAILABLE'),
      provider: body.provider || 'gemini-3.5-transcribe',
      track: aligned.track,
      candidates: [],
      failedWordCount: aligned.failedWordCount,
      cacheHit: false,
    }
  } catch (error) {
    return {
      status: 'TRANSCRIPTION_REQUIRED',
      message: statusMessageFor('TRANSCRIPTION_REQUIRED'),
      provider: 'gemini-3.5-transcribe',
      track: null,
      candidates: [],
      failedWordCount: 0,
      cacheHit: false,
      error: error instanceof Error ? error.message : 'Unable to reach audio transcription endpoint.',
    }
  }
}
