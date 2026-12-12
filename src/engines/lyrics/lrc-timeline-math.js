/**
 * Pure ES6+ timeline lookup and binary-search math for lyric cues.
 * Preserves exact [start, end) containment semantics while avoiding repeated linear scans.
 */

/**
 * Finds the first index whose [start, end) window contains `time`.
 * Falls back cleanly to a forward check if cues overlap out of order.
 *
 * @param {readonly { start: number, end: number }[]} cues
 * @param {number} time
 * @returns {number}
 */
export function findActiveCueIndex(cues, time) {
  if (!Array.isArray(cues) || cues.length === 0 || !Number.isFinite(time)) {
    return -1
  }

  let lo = 0
  let hi = cues.length - 1
  let candidate = -1

  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    const cue = cues[mid]
    if (cue.start <= time) {
      candidate = mid
      lo = mid + 1
    } else {
      hi = mid - 1
    }
  }

  if (candidate >= 0) {
    // Walk back while adjacent cues share/overlap at time so the earliest active cue matches
    let earliest = candidate
    while (earliest > 0 && cues[earliest - 1].start <= time && cues[earliest - 1].end > time) {
      earliest -= 1
    }
    if (time >= cues[earliest].start && time < cues[earliest].end) {
      return earliest
    }
    if (time >= cues[candidate].start && time < cues[candidate].end) {
      return candidate
    }
  }

  // Fallback linear scan in case external cues are slightly unsorted
  for (let i = 0; i < cues.length; i += 1) {
    const cue = cues[i]
    if (time >= cue.start && time < cue.end) return i
  }
  return -1
}

/**
 * Finds the first cue index starting strictly after `afterTime`.
 *
 * @param {readonly { start: number }[]} cues
 * @param {number} afterTime
 * @returns {number}
 */
export function findNextCueIndex(cues, afterTime) {
  if (!Array.isArray(cues) || cues.length === 0 || !Number.isFinite(afterTime)) {
    return -1
  }

  let lo = 0
  let hi = cues.length - 1
  let result = -1

  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    if (cues[mid].start > afterTime) {
      result = mid
      hi = mid - 1
    } else {
      lo = mid + 1
    }
  }

  if (result >= 0) {
    // Verify monotonic invariant against any earlier unsorted entry
    for (let i = 0; i < result; i += 1) {
      if (cues[i].start > afterTime) return i
    }
    return result
  }

  for (let i = 0; i < cues.length; i += 1) {
    if (cues[i].start > afterTime) return i
  }
  return -1
}
