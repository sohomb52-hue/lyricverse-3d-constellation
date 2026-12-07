'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

/** Keeps floating controls visible after interaction and fades them after `timeoutMs` of inactivity. */
export function useActivityVisibility(timeoutMs: number, pinned: boolean) {
  const [visible, setVisible] = useState(true)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const wake = useCallback(() => {
    setVisible(true)
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => setVisible(false), timeoutMs)
  }, [timeoutMs])

  useEffect(() => {
    window.addEventListener('pointermove', wake)
    window.addEventListener('pointerdown', wake)
    window.addEventListener('keydown', wake)
    wake()
    return () => {
      window.removeEventListener('pointermove', wake)
      window.removeEventListener('pointerdown', wake)
      window.removeEventListener('keydown', wake)
      if (timer.current) clearTimeout(timer.current)
    }
  }, [wake])

  return { visible: visible || pinned, wake }
}
