/**
 * Pure ES6+ Web Audio and media playback parameter safety utilities.
 * Keeps rate, volume, seek, and clock bounds safe across browser AudioContext and HTML5 audio.
 */

/**
 * @param {number} value
 * @returns {number}
 */
export function clampVolume(value) {
  if (!Number.isFinite(value)) return 0.9
  return Math.min(Math.max(value, 0), 1)
}

/**
 * @param {number} value
 * @returns {number}
 */
export function clampPlaybackRate(value) {
  if (!Number.isFinite(value)) return 1
  return Math.min(Math.max(value, 0.5), 2)
}

/**
 * @param {number} seconds
 * @param {number | null | undefined} durationSec
 * @returns {number}
 */
export function clampSeekSeconds(seconds, durationSec) {
  if (!Number.isFinite(seconds)) return 0
  const max =
    typeof durationSec === 'number' && Number.isFinite(durationSec) && durationSec > 0
      ? durationSec
      : seconds
  return Math.min(Math.max(seconds, 0), Math.max(max, 0))
}

/**
 * @param {number} seconds
 * @returns {number}
 */
export function sanitizePlaybackTime(seconds) {
  return typeof seconds === 'number' && Number.isFinite(seconds) && seconds >= 0 ? seconds : 0
}
