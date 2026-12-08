'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

/** Keeps floating controls visible after interaction and fades them after `timeoutMs` of inactivity. */
export function useActivityVisibility(timeoutMs: number, pinned: boolean) {
  const [visible, setVisible] = useState(true)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pinnedRef = useRef(pinned)
  pinnedRef.current = pinned

  const wake = useCallback(() => {
    setVisible((prev) => (prev ? prev : true))
    if (timer.current) clearTimeout(timer.current)
    if (!pinnedRef.current) {
      timer.current = setTimeout(() => setVisible(false), timeoutMs)
    }
  }, [timeoutMs])

  useEffect(() => {
    const onPointerMove = () => {
      if (pinnedRef.current) return
      wake()
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (pinnedRef.current) return
      const target = event.target as HTMLElement | null
      if (
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT' ||
        target?.isContentEditable
      ) {
        return
      }
      wake()
    }
    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('keydown', onKeyDown)
    wake()
    return () => {
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('keydown', onKeyDown)
      if (timer.current) clearTimeout(timer.current)
    }
  }, [wake])

  return { visible: visible || pinned, wake }
}
