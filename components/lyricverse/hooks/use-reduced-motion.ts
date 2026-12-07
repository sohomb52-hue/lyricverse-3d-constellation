'use client'

import { useSyncExternalStore } from 'react'

const QUERY = '(prefers-reduced-motion: reduce)'

function subscribe(onChange: () => void) {
  const query = window.matchMedia(QUERY)
  query.addEventListener('change', onChange)
  return () => query.removeEventListener('change', onChange)
}

function getSnapshot() {
  return window.matchMedia(QUERY).matches
}

/** An explicit in-app setting wins; `null` follows the operating system preference. */
export function useReducedMotion(preference: boolean | null) {
  const systemPrefers = useSyncExternalStore(subscribe, getSnapshot, () => false)
  return preference ?? systemPrefers
}
