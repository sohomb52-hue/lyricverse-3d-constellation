'use client'

import { useEffect, useState } from 'react'
import { Bug, ChevronDown, ChevronUp } from 'lucide-react'
import { useSynchronizerSnapshot } from '@/lib/lyricverse/state'

/**
 * Development-only synchronization telemetry overlay.
 * Completely omitted in production builds (`process.env.NODE_ENV !== 'development'`).
 * Toggle with Ctrl+Shift+D or Shift+D.
 */
export function SyncDebugPanel() {
  if (process.env.NODE_ENV !== 'development') return null
  return <DevSyncDebugPanelInner />
}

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
      className="fixed top-4 left-4 z-40 max-w-xs rounded-2xl border border-star-glow/25 bg-void-black/85 text-xs text-stellar-white shadow-xl"
    >
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="flex w-full items-center justify-between gap-3 px-3.5 py-2 text-left font-mono text-[11px] text-star-glow hover:text-stellar-white"
      >
        <span className="flex items-center gap-1.5">
          <Bug className="size-3.5" aria-hidden="true" />
          <span>Sync Debug (Shift+D)</span>
        </span>
        {open ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
      </button>

      {open && (
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 border-t border-white/10 px-3.5 py-3 font-mono text-[11px] tabular-nums">
          <dt className="text-stellar-white/55">Playback time</dt>
          <dd className="text-right text-stellar-white">
            {snap.currentTime.toFixed(2)}s / {snap.duration !== null ? `${snap.duration.toFixed(2)}s` : '--'}
          </dd>

          <dt className="text-stellar-white/55">Playback state</dt>
          <dd className="text-right text-star-glow">{snap.status}</dd>

          <dt className="text-stellar-white/55">Current word</dt>
          <dd className="truncate text-right text-stellar-white">{snap.currentWord?.text ?? '—'}</dd>

          <dt className="text-stellar-white/55">Next word</dt>
          <dd className="truncate text-right text-stellar-white">{snap.nextWord?.text ?? '—'}</dd>

          <dt className="text-stellar-white/55">Next timestamp</dt>
          <dd className="text-right text-stellar-white">
            {snap.nextWord ? `${snap.nextWord.startTime.toFixed(2)}s` : '—'}
          </dd>

          <dt className="text-stellar-white/55">Word index</dt>
          <dd className="text-right text-stellar-white">{snap.currentWordIndex}</dd>

          <dt className="text-stellar-white/55">Rendered stars</dt>
          <dd className="text-right text-stellar-white">{snap.renderedStarCount}</dd>

          <dt className="text-stellar-white/55">Connections</dt>
          <dd className="text-right text-stellar-white">{snap.connectionCount}</dd>
        </dl>
      )}
    </aside>
  )
}
