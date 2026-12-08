import { NextResponse } from 'next/server'

/**
 * Optional local self-hosted forced-alignment bridge (e.g. a local Whisper/Vosk server
 * configured via LOCAL_ALIGNER_URL). Requires zero paid APIs or secret API keys.
 * When unconfigured, responds cleanly so the client runs browser-local Whisper or Manual Timing.
 */
export async function POST(request: Request) {
  const localAlignerUrl = process.env.LOCAL_ALIGNER_URL?.trim()
  if (!localAlignerUrl) {
    return NextResponse.json({
      available: false,
      provider: 'none',
      reason: 'No local self-hosted alignment server configured; falling back to browser alignment or manual timing.',
    })
  }

  try {
    const formData = await request.formData()
    const upstream = await fetch(localAlignerUrl, {
      method: 'POST',
      body: formData,
    })

    if (!upstream.ok) {
      return NextResponse.json({
        available: false,
        provider: 'local-aligner',
        reason: `Local alignment server responded with HTTP ${upstream.status}.`,
      })
    }

    const payload = (await upstream.json()) as { words?: unknown[]; provider?: string }
    return NextResponse.json({
      available: Array.isArray(payload.words) && payload.words.length > 0,
      provider: payload.provider || 'local-aligner',
      words: payload.words ?? [],
    })
  } catch (error) {
    return NextResponse.json({
      available: false,
      provider: 'local-aligner',
      reason: error instanceof Error ? error.message : 'Unable to reach local alignment server.',
    })
  }
}
