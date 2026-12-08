'use client'

import { useEffect, useState } from 'react'
import { Bug, ChevronDown, ChevronUp } from 'lucide-react'
import { MODE_LABELS } from '@/lib/lyricverse/constellation/palettes'
import { setSyncOffsetMs } from '@/lib/lyricverse/session'
import { useSynchronizerSnapshot } from '@/lib/lyricverse/state'

/**
 * Development-only synchronization telemetry overlay.
 * Completely omitted in production builds (`process.env.NODE_ENV !== 'development'`).
 * Toggle with Shift+D.
 */
export function SyncDebugPanel() {
  if (process.env.NODE_ENV !== 'development') return null
  return <DevSyncDebugPanelInner />
}

const METHOD_LABEL = {
  'accurate-alignment': 'Accurate Alignment',
  'manual-timing': 'Manual Timing',
  'line-fallback': 'Line Fallback (Lower Precision)',
  'demo-timing': 'Demo Timing',
  'lrc-word': 'Enhanced LRC (Word-Timed)',
  'lrc-line': 'Synced LRC (Line-Timed)',
} as const

function DevSyncDebugPanelInner() {
  const [open, setOpen] = useState(false)
  const snap = useSynchronizerSnapshot()

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      const typing =
        target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA' || target?.isContentEditable
      if (typing) return
      if (event.shiftKey && (event.key === 'D' || event.key === 'd')) {
        event.preventDefault()
        setOpen((prev) => !prev)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  return (
    <aside
      aria-label="Synchronization debug panel"
      className="fixed top-4 left-4 z-40 w-84 max-w-[calc(100vw-2rem)] rounded-2xl border border-star-glow/25 bg-void-black/90 text-xs text-stellar-white shadow-xl backdrop-blur-md"
    >
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="flex w-full items-center justify-between gap-3 px-3.5 py-2 text-left font-mono text-[11px] text-star-glow hover:text-stellar-white focus-visible:outline-2 focus-visible:outline-star-glow"
      >
        <span className="flex items-center gap-1.5">
          <Bug className="size-3.5" aria-hidden="true" />
          <span>Sync Debug (Shift+D)</span>
        </span>
        {open ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
      </button>

      {open && (
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 border-t border-white/10 px-3.5 py-3 font-mono text-[11px] tabular-nums">
          <dt className="text-stellar-white/55">Playback clock</dt>
          <dd className="text-right text-stellar-white">
            {snap.currentTime.toFixed(2)}s / {snap.duration !== null ? `${snap.duration.toFixed(2)}s` : '--'}
          </dd>

          <dt className="text-stellar-white/55">Timing method</dt>
          <dd className="truncate text-right text-star-glow">{METHOD_LABEL[snap.timingMethod]}</dd>

          <dt className="text-stellar-white/55">Timestamp type</dt>
          <dd className="truncate text-right text-stellar-white">
            {`${snap.timestampType} (${snap.discoveryState})`}
          </dd>

          <dt className="text-stellar-white/55">Alignment status</dt>
          <dd className="truncate text-right text-stellar-white">{snap.alignmentStatus}</dd>

          <dt className="text-stellar-white/55">Playback / mode</dt>
          <dd className="text-right text-stellar-white">{`${snap.status} (${snap.playbackRate}×) · ${MODE_LABELS[snap.mode]}`}</dd>

          <dt className="text-stellar-white/55">Number of nodes</dt>
          <dd className="text-right text-stellar-white">{snap.totalWordCount}</dd>

          <dt className="text-stellar-white/55">Aligned nodes</dt>
          <dd className="text-right text-stellar-white">{snap.alignedWordCount}</dd>

          <dt className="text-stellar-white/55">Current active word</dt>
          <dd className="truncate text-right text-stellar-white">{snap.currentWord?.text ?? '—'}</dd>

          <dt className="text-stellar-white/55">Next word</dt>
          <dd className="truncate text-right text-stellar-white">
            {snap.nextWord ? `${snap.nextWord.text} (${snap.nextWord.startTime.toFixed(2)}s)` : '—'}
          </dd>

          <dt className="text-stellar-white/55">Visible stars</dt>
          <dd className="text-right text-stellar-white">{snap.renderedStarCount}</dd>

          <dt className="text-stellar-white/55">Completed connections</dt>
          <dd className="text-right text-stellar-white">{snap.connectionCount}</dd>

          <dt className="text-stellar-white/55">Sync offset</dt>
          <dd className="flex items-center justify-end gap-1.5 text-right text-stellar-white">
            <button
              type="button"
              onClick={() => setSyncOffsetMs(snap.syncOffsetMs - 100)}
              className="rounded border border-white/15 px-1.5 py-0.5 text-[10px] hover:border-star-glow"
            >
              -100
            </button>
            <span>{snap.syncOffsetMs}ms</span>
            <button
              type="button"
              onClick={() => setSyncOffsetMs(snap.syncOffsetMs + 100)}
              className="rounded border border-white/15 px-1.5 py-0.5 text-[10px] hover:border-star-glow"
            >
              +100
            </button>
          </dd>

          <dt className="text-stellar-white/55">Errors</dt>
          <dd className={snap.error ? 'truncate text-right text-red-300' : 'text-right text-stellar-white/60'}>
            {snap.error ?? (snap.failedWordCount > 0 ? `${snap.failedWordCount} failed words` : 'None')}
          </dd>
        </dl>
      )}
    </aside>
  )
}
