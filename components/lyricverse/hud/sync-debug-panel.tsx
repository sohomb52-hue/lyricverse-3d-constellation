'use client'

import { usePlaybackState, useSong } from '@/lib/lyricverse/state'

export function SyncDebugPanel() {
  const song = useSong()
  const playback = usePlaybackState()
  const lines = song.lines
  const currentIndex = lines.findIndex((line) => playback.time >= line.start && playback.time < line.end)
  const current = currentIndex >= 0 ? lines[currentIndex] : null
  const next = lines.find((line) => line.start > playback.time) ?? null

  return (
    <aside
      aria-label="Synchronisation debug"
      className="pointer-events-none fixed top-3 left-3 z-40 w-72 rounded-xl border border-white/10 bg-void-black/80 p-3 font-mono text-[11px] leading-5 text-stellar-white/80 backdrop-blur"
    >
      <p>state: {playback.status}</p>
      <p>
        time: {playback.time.toFixed(2)} / {playback.duration?.toFixed(2) ?? '--'}
      </p>
      <p>line index: {currentIndex}</p>
      <p>current: {current?.text ?? '-'}</p>
      <p>next: {next?.text ?? '-'}</p>
      <p>next start: {next ? next.start.toFixed(2) : '-'}</p>
    </aside>
  )
}
