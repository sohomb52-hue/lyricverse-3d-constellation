'use client'

/**
 * @param {{
 *   isLineTiming: boolean
 *   timingMethod: string
 *   focusedText: string | null
 *   containerClassName?: string
 *   lineNoticeClassName?: string
 *   selectedClassName?: string
 * }} props
 */
export function LyricStatusBanner({
  isLineTiming,
  timingMethod,
  focusedText,
  containerClassName = '',
  lineNoticeClassName = '',
  selectedClassName = '',
}) {
  return (
    <div
      className={`pointer-events-none absolute inset-x-0 bottom-36 z-10 flex flex-col items-center gap-2 px-6 text-center md:bottom-40 ${containerClassName}`.trim()}
    >
      {isLineTiming && (
        <p
          className={`rounded-lg border border-amber-300/25 bg-void-black/75 px-3 py-1 text-xs tracking-wide text-amber-200/90 ${lineNoticeClassName}`.trim()}
        >
          {timingMethod === 'lrc-line'
            ? 'Synced LRC · Approximate word cadence (line-timed fallback)'
            : 'Line Timing Only · Lower-precision phrase constellation'}
        </p>
      )}
      {focusedText && (
        <p
          className={`rounded-lg border border-white/10 bg-void-black/70 px-3 py-1 text-xs tracking-wide text-star-glow/90 ${selectedClassName}`.trim()}
        >
          {`Selected · ${focusedText}`}
        </p>
      )}
    </div>
  )
}
