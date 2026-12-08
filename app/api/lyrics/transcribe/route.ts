import { GoogleGenAI, Type } from '@google/genai'
import { NextResponse } from 'next/server'
import { alignRecognizedWords } from '@/src/services/lyrics/lyricProvider'

const MAX_BYTES = 20 * 1024 * 1024
const ALLOWED_MIME = new Set([
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/ogg',
  'audio/mp4',
  'audio/m4a',
  'audio/x-m4a',
  'audio/webm',
  'audio/flac',
])

const transcribeRateLimit = new Map<string, { count: number; resetAt: number }>()
const RATE_WINDOW_MS = 60_000
const MAX_TRANSCRIBE_PER_WINDOW = 10

function checkTranscribeRateLimit(clientKey: string): boolean {
  const now = Date.now()
  const entry = transcribeRateLimit.get(clientKey)
  if (!entry || now > entry.resetAt) {
    transcribeRateLimit.set(clientKey, { count: 1, resetAt: now + RATE_WINDOW_MS })
    return true
  }
  if (entry.count >= MAX_TRANSCRIBE_PER_WINDOW) return false
  entry.count++
  return true
}

export async function POST(request: Request) {
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'anonymous'
  if (!checkTranscribeRateLimit(ip)) {
    return NextResponse.json(
      { error: 'Rate limit exceeded. Please wait before transcribing another file.' },
      { status: 429 },
    )
  }

  const apiKey = process.env.GEMINI_API_KEY
  if (!apiKey) {
    return NextResponse.json(
      {
        provider: 'gemini-3.5-transcribe',
        error: 'Server audio transcription is unavailable because GEMINI_API_KEY is not configured.',
      },
      { status: 503 },
    )
  }

  const aiClient = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  })

  let formData: FormData
  try {
    formData = await request.formData()
  } catch {
    return NextResponse.json({ error: 'Invalid multipart form payload.' }, { status: 400 })
  }

  const authorized = formData.get('authorized') === 'true'
  if (!authorized) {
    return NextResponse.json(
      { error: 'Explicit authorization is required before transcribing audio.' },
      { status: 403 },
    )
  }

  const file = formData.get('audio')
  if (!(file instanceof File)) {
    return NextResponse.json({ error: 'An audio file is required.' }, { status: 400 })
  }

  if (file.size === 0 || file.size > MAX_BYTES) {
    return NextResponse.json({ error: 'Audio file must be between 1 byte and 20 MB.' }, { status: 400 })
  }

  const normalizedType = file.type.toLowerCase().trim()
  if (normalizedType && !ALLOWED_MIME.has(normalizedType)) {
    return NextResponse.json({ error: `Unsupported audio file type: ${normalizedType}` }, { status: 400 })
  }
  const mimeType = normalizedType || 'audio/mpeg'

  const title = String(formData.get('title') ?? file.name.replace(/\.[^.]+$/, '')).slice(0, 180)
  const artist = String(formData.get('artist') ?? '').slice(0, 180)
  const rawDuration = Number(formData.get('duration') ?? 0)
  const duration = Number.isFinite(rawDuration) && rawDuration > 0 ? rawDuration : null

  try {
    const arrayBuffer = await file.arrayBuffer()
    const base64Audio = Buffer.from(arrayBuffer).toString('base64')

    const response = await aiClient.models.generateContent({
      model: 'gemini-3.5-transcribe',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType,
              data: base64Audio,
            },
          },
          {
            text:
              'Transcribe only audible lyrics/vocals in this audio with accurate word-level startTime and endTime in seconds. ' +
              'Preserve repeated choruses and word order. Do NOT invent words during instrumental sections or silence; omit unintelligible audio.',
          },
        ],
      },
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            words: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  text: { type: Type.STRING },
                  startTime: { type: Type.NUMBER },
                  endTime: { type: Type.NUMBER },
                  lineId: { type: Type.INTEGER },
                  confidence: { type: Type.NUMBER },
                },
                required: ['text', 'startTime', 'endTime', 'lineId'],
              },
            },
          },
          required: ['words'],
        },
      },
    })

    const rawJson = (response.text ?? '{}').trim()
    const parsed = JSON.parse(rawJson) as {
      words?: { text?: string; startTime?: number; endTime?: number; lineId?: number; confidence?: number }[]
    }

    const aligned = alignRecognizedWords({
      trackId: `transcribed-${Date.now()}`,
      title,
      artist,
      duration,
      words: parsed.words ?? [],
    })

    return NextResponse.json({
      provider: 'gemini-3.5-transcribe',
      words: aligned.track?.words ?? [],
      duration: aligned.track?.duration ?? duration ?? 0,
      failedWordCount: aligned.failedWordCount,
      instrumentalGapCount: aligned.instrumentalGapCount,
    })
  } catch (error) {
    console.error('Transcription error:', error)
    return NextResponse.json(
      {
        provider: 'gemini-3.5-transcribe',
        error: 'Audio transcription failed. Check file format or try again later.',
      },
      { status: 502 },
    )
  }
}
