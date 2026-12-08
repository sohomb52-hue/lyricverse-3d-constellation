'use client'

import { useEffect, useId, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'

export function SheetFrame({
  title,
  onClose,
  children,
}: {
  title: string
  onClose: () => void
  children: ReactNode
}) {
  const titleId = useId()
  const panelRef = useRef<HTMLElement>(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => {
    const panel = panelRef.current
    if (panel && !panel.contains(document.activeElement)) {
      panel.focus({ preventScroll: true })
    }
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCloseRef.current()
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [])

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center md:justify-end">
      <div aria-hidden="true" className="absolute inset-0 bg-void-black/45" onClick={onClose} />
      <section
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative flex max-h-[88dvh] w-full flex-col overflow-y-auto overscroll-contain rounded-t-3xl border-t border-star-glow/15 bg-[#060c1f]/98 p-6 text-stellar-white shadow-2xl outline-none backdrop-blur-xl md:h-full md:max-h-none md:w-[440px] md:rounded-none md:border-t-0 md:border-l"
      >
        <header className="mb-6 flex items-center justify-between gap-4">
          <h2 id={titleId} className="font-heading text-3xl font-normal tracking-tight">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="grid size-10 place-items-center rounded-full text-stellar-white/80 transition hover:bg-white/10 hover:text-stellar-white focus-visible:outline-2 focus-visible:outline-star-glow"
          >
            <X className="size-5" aria-hidden="true" />
          </button>
        </header>
        {children}
      </section>
    </div>
  )
}
