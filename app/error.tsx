'use client'

import { useEffect } from 'react'

export default function RouteError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    if (process.env.NODE_ENV === 'development') {
      console.error('[VESPERA] Route error boundary caught:', error)
    }
  }, [error])

  return (
    <main className="flex min-h-dvh items-center justify-center bg-[#030611] px-6 text-[#eaf4ff]">
      <div className="flex max-w-md flex-col items-center gap-4 rounded-2xl border border-white/15 bg-[#080f25]/90 p-7 text-center shadow-2xl">
        <h2 className="font-heading text-3xl font-normal tracking-tight">Something drifted off course</h2>
        <p className="text-sm leading-relaxed text-[#9fb4d6]">
          VESPERA hit an unexpected issue while loading the stage. Your saved lyrics and settings remain safe.
        </p>
        <button
          type="button"
          onClick={() => reset()}
          className="rounded-full bg-[#eaf4ff] px-5 py-2.5 text-sm font-medium text-[#030611] transition hover:bg-[#8fc8ff]"
        >
          Reload stage
        </button>
      </div>
    </main>
  )
}
