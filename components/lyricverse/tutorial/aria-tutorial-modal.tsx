'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Mic,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import ariaIntroImg from '@/src/assets/images/aria_step_intro_1797101955976.jpg'
import ariaLrcImg from '@/src/assets/images/aria_step_lrc_1797101955821.jpg'
import ariaUniverseImg from '@/src/assets/images/aria_step_universe_1797101957577.jpg'
import ariaYouTubeImg from '@/src/assets/images/aria_step_youtube_1797101956212.jpg'
import { initializeCosmosScene } from '@/lib/lyricverse/cosmos-init'
import { enterDemo } from '@/lib/lyricverse/session'
import { updateUi, usePlaybackState, useUiState } from '@/lib/lyricverse/state'
import { saveTutorialCompletion } from '@/lib/lyricverse/tutorial-storage'
import { cn } from '@/lib/utils'
import { useReducedMotion } from '../hooks/use-reduced-motion'
import styles from './aria-tutorial.module.css'

interface TutorialStepSpec {
  id: 'intro' | 'youtube' | 'lrc' | 'universe'
  title: string
  dialogue: string
  supportingText?: string
  instructions?: readonly string[]
  exampleLrc?: string
  note?: string
  closingLine?: string
  targetSelector?: string
  targetTag?: string
  poseHint: string
  imageSrc: string
  imageAlt: string
}

interface TargetRect {
  top: number
  left: number
  width: number
  height: number
}

const SAMPLE_LRC_SNIPPET = `[00:00.00] Across the silent universe\n[00:04.00] We find our way home`

const STEPS: readonly TutorialStepSpec[] = [
  {
    id: 'intro',
    title: 'Meet ARIA',
    dialogue:
      "Hey, music explorer! I'm ARIA. Let's turn your favourite songs into constellations.",
    supportingText: 'All you need is a YouTube link and synchronized LRC lyrics.',
    poseHint: 'On stage · Mic ready',
    imageSrc: ariaIntroImg.src,
    imageAlt:
      'ARIA, comic-book singer with dark blue and cyan bob hair, studio headphones around her neck, dark futuristic concert jacket, and vocal microphone.',
  },
  {
    id: 'youtube',
    title: 'Add your YouTube link',
    dialogue: "First, grab your song's YouTube link and paste it here.",
    instructions: [
      'Open your chosen YouTube video.',
      'Copy its URL.',
      'Paste it into the YouTube link field.',
      'Make sure the video supports embedding.',
    ],
    targetSelector: '[data-tutorial-target="youtube-input"]',
    targetTag: 'Paste YouTube URL here',
    poseHint: 'Pointing to YouTube input',
    imageSrc: ariaYouTubeImg.src,
    imageAlt:
      'ARIA holding her microphone and pointing toward the live YouTube video URL field.',
  },
  {
    id: 'lrc',
    title: 'Add your LRC lyrics',
    dialogue:
      'Now add the LRC lyrics. Those timestamps tell LYRICVERSE when each lyric line should appear.',
    instructions: [
      'Obtain an LRC file or LRC-formatted lyrics.',
      'Open the lyrics input.',
      'Paste the LRC content or upload the supported file.',
      'Check that the timestamps are present.',
    ],
    exampleLrc: SAMPLE_LRC_SNIPPET,
    note: 'LRC timestamps usually identify lyric lines. Individual word timing may be estimated.',
    targetSelector: '[data-tutorial-target="lrc-input"]',
    targetTag: 'Paste or upload .lrc lyrics here',
    poseHint: 'Showing LRC timing guide',
    imageSrc: ariaLrcImg.src,
    imageAlt:
      'ARIA holding a glowing cyan holographic lyric slate while explaining LRC timestamps.',
  },
  {
    id: 'universe',
    title: 'Enter the universe',
    dialogue: "That's it! Hit play and watch every lyric become a star.",
    instructions: [
      'Confirm that the video and lyrics are loaded.',
      'Press play.',
      'Watch the constellation grow as the song progresses.',
    ],
    closingLine: 'Your song. Your stars. Your universe.',
    targetSelector: '[data-tutorial-target="play-button"]',
    targetTag: 'Press Play to launch',
    poseHint: 'Beside the constellation',
    imageSrc: ariaUniverseImg.src,
    imageAlt:
      'ARIA standing beside a luminous constellation of lyric stars holding her vocal microphone.',
  },
] as const

export function AriaTutorialModal() {
  const ui = useUiState()
  if (!ui.tutorialOpen) return null
  return <AriaDialogueGuide />
}

function AriaDialogueGuide() {
  const ui = useUiState()
  const playback = usePlaybackState()
  const reduceMotion = useReducedMotion(ui.reduceMotion)

  const [stepIndex, setStepIndex] = useState(0)
  const [typedCount, setTypedCount] = useState(0)
  const [voiceEnabled, setVoiceEnabled] = useState(false)
  const [isSpeaking, setIsSpeaking] = useState(false)
  const [blinkActive, setBlinkActive] = useState(false)
  const [imageBroken, setImageBroken] = useState<Record<string, boolean>>({})
  const [targetRect, setTargetRect] = useState<TargetRect | null>(null)
  const [detailsExpanded, setDetailsExpanded] = useState(true)

  const step = STEPS[stepIndex]
  const isFirst = stepIndex === 0
  const isLast = stepIndex === STEPS.length - 1
  const playbackKindRef = useRef(playback.kind)
  playbackKindRef.current = playback.kind
  const uiPhaseRef = useRef(ui.phase)
  uiPhaseRef.current = ui.phase

  const stopSpeech = useCallback(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return
    try {
      window.speechSynthesis.cancel()
    } catch {
      // Ignore speech synthesis errors on restricted browsers.
    }
    setIsSpeaking(false)
  }, [])

  const speakDialogue = useCallback(
    (text: string) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) return
      try {
        window.speechSynthesis.cancel()
        const utterance = new SpeechSynthesisUtterance(text)
        utterance.rate = 1.02
        utterance.pitch = 1.06
        const voices = window.speechSynthesis.getVoices()
        const preferred = voices.find(
          (v) => v.lang.startsWith('en') && /aria|samantha|victoria|female|natural/i.test(v.name),
        )
        if (preferred) utterance.voice = preferred
        utterance.onstart = () => setIsSpeaking(true)
        utterance.onend = () => setIsSpeaking(false)
        utterance.onerror = () => setIsSpeaking(false)
        window.speechSynthesis.speak(utterance)
      } catch {
        setIsSpeaking(false)
      }
    },
    [],
  )

  useEffect(() => {
    return () => stopSpeech()
  }, [stopSpeech])

  // Coordinate real VESPERA views for each guided step without fake UI clones
  useEffect(() => {
    if (step.id === 'intro') {
      if (uiPhaseRef.current === 'experience') {
        void updateUi({ sheetOpen: false, settingsOpen: false })
      }
      return
    }

    if (step.id === 'youtube' || step.id === 'lrc') {
      initializeCosmosScene(`tutorial-${step.id}`)
      void updateUi({ phase: 'experience', sheetOpen: true, settingsOpen: false })
      return
    }

    if (step.id === 'universe') {
      initializeCosmosScene('tutorial-universe')
      void updateUi({ phase: 'experience', sheetOpen: false, settingsOpen: false })
      if (!playbackKindRef.current) {
        void enterDemo(0)
      }
    }
  }, [step.id])

  // Typewriter text-box reveal + speaking pulse
  useEffect(() => {
    if (reduceMotion) {
      setTypedCount(step.dialogue.length)
      setIsSpeaking(false)
      return
    }

    setTypedCount(0)
    setIsSpeaking(true)
    const timer = window.setInterval(() => {
      setTypedCount((prev) => {
        if (prev >= step.dialogue.length) {
          window.clearInterval(timer)
          if (!voiceEnabled) setIsSpeaking(false)
          return prev
        }
        return prev + 2
      })
    }, 24)

    return () => window.clearInterval(timer)
  }, [step.id, step.dialogue, reduceMotion, voiceEnabled])

  // Optional spoken narration whenever voiceEnabled is active
  useEffect(() => {
    if (!voiceEnabled) {
      stopSpeech()
      return
    }
    const speechText = [step.dialogue, step.supportingText, step.closingLine].filter(Boolean).join(' ')
    speakDialogue(speechText)
  }, [voiceEnabled, step.dialogue, step.supportingText, step.closingLine, speakDialogue, stopSpeech])

  // Natural subtle blinking effect on ARIA's portrait frame
  useEffect(() => {
    if (reduceMotion) return
    const interval = window.setInterval(() => {
      setBlinkActive(true)
      window.setTimeout(() => setBlinkActive(false), 140)
    }, 4100)
    return () => window.clearInterval(interval)
  }, [reduceMotion])

  // Track real DOM target bounding box for the live spotlight ring
  useEffect(() => {
    if (!step.targetSelector) {
      setTargetRect(null)
      return
    }

    let rafId = 0
    let scrolledOnce = false

    const measure = () => {
      const el = document.querySelector(step.targetSelector!) as HTMLElement | null
      if (!el) {
        setTargetRect(null)
        return
      }
      if (!scrolledOnce) {
        scrolledOnce = true
        el.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' })
      }
      const rect = el.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0) {
        setTargetRect(null)
        return
      }
      setTargetRect({
        top: rect.top,
        left: rect.left,
        width: rect.width,
        height: rect.height,
      })
    }

    measure()
    const poll = window.setInterval(measure, 180)
    const onViewportChange = () => {
      cancelAnimationFrame(rafId)
      rafId = requestAnimationFrame(measure)
    }

    window.addEventListener('resize', onViewportChange)
    window.addEventListener('scroll', onViewportChange, true)

    return () => {
      window.clearInterval(poll)
      cancelAnimationFrame(rafId)
      window.removeEventListener('resize', onViewportChange)
      window.removeEventListener('scroll', onViewportChange, true)
    }
  }, [step.targetSelector, reduceMotion])

  const handleSkip = useCallback(() => {
    stopSpeech()
    saveTutorialCompletion({ skipped: true })
    void updateUi({ tutorialOpen: false })
  }, [stopSpeech])

  const handleCompleteAndExplore = useCallback(() => {
    stopSpeech()
    saveTutorialCompletion({ skipped: false })
    void updateUi({ tutorialOpen: false, sheetOpen: false })
    if (uiPhaseRef.current === 'intro') {
      initializeCosmosScene('tutorial-explore')
      void enterDemo(0)
    }
  }, [stopSpeech])

  // Capture Escape so tutorial closes cleanly without closing underlying sheet unexpectedly
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      const inInput = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        handleSkip()
        return
      }
      if (inInput) return
      if (event.key === 'ArrowRight' && stepIndex < STEPS.length - 1) {
        event.preventDefault()
        setStepIndex((i) => Math.min(STEPS.length - 1, i + 1))
      } else if (event.key === 'ArrowLeft' && stepIndex > 0) {
        event.preventDefault()
        setStepIndex((i) => Math.max(0, i - 1))
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [stepIndex, handleSkip])

  const visibleDialogue = step.dialogue.slice(0, typedCount)
  const dockAtTopOnMobile = step.id === 'youtube' || step.id === 'lrc'
  const dockAbovePlayer = step.id === 'universe'

  return (
    <div
      role="region"
      aria-label="ARIA interactive guide"
      className="pointer-events-none fixed inset-0 z-50"
    >
      {/* Non-blocking glowing spotlight around the REAL YouTube, LRC, or Play element */}
      {targetRect && (
        <div
          aria-hidden="true"
          className={cn(
            'pointer-events-none fixed z-50 rounded-xl transition-[top,left,width,height] duration-200',
            styles.spotlightRing,
          )}
          style={{
            top: Math.max(4, targetRect.top - 6),
            left: Math.max(4, targetRect.left - 6),
            width: targetRect.width + 12,
            height: targetRect.height + 12,
          }}
        >
          {step.targetTag && (
            <div className="absolute -top-7 left-2 flex items-center gap-1.5 rounded-full border border-star-glow/75 bg-void-black/95 px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap text-star-glow shadow-lg">
              <span>{step.targetTag}</span>
            </div>
          )}
        </div>
      )}

      {/* Compact Character + Dialogue Text Box Dock */}
      <div
        className={cn(
          'pointer-events-none fixed inset-x-3 z-50 flex md:inset-x-auto md:left-6 md:max-w-[590px]',
          dockAtTopOnMobile
            ? 'top-3 md:top-auto md:bottom-6'
            : dockAbovePlayer
              ? 'bottom-36 md:bottom-36'
              : 'bottom-4 md:bottom-6',
        )}
      >
        <div
          key={step.id}
          onClick={() => {
            if (typedCount < step.dialogue.length) setTypedCount(step.dialogue.length)
          }}
          className={cn(
            'pointer-events-auto relative flex w-full items-stretch gap-3 rounded-2xl p-3 sm:gap-4 sm:p-4',
            styles.dialogueBox,
            styles.dialogueEnter,
          )}
        >
          <div aria-hidden="true" className={cn('pointer-events-none absolute inset-0 rounded-2xl', styles.halftoneCorner)} />

          {/* Grounded Comic-Book Character Portrait (ARIA) */}
          <div className="relative flex w-24 shrink-0 flex-col justify-end sm:w-32 md:w-36">
            <div
              className={cn(
                'relative aspect-[3/4] w-full overflow-hidden rounded-xl bg-deep-navy',
                styles.portraitFrame,
              )}
            >
              {!imageBroken[step.id] ? (
                <div className={cn('relative size-full', isSpeaking ? styles.ariaTalking : styles.ariaIdle)}>
                  <img
                    src={step.imageSrc}
                    alt={step.imageAlt}
                    referrerPolicy="no-referrer"
                    onError={() => setImageBroken((prev) => ({ ...prev, [step.id]: true }))}
                    className="size-full object-cover object-top select-none"
                  />
                  <div
                    aria-hidden="true"
                    className={cn(
                      'pointer-events-none absolute inset-0 bg-gradient-to-t from-void-black/75 via-transparent to-transparent transition-opacity duration-150',
                      blinkActive ? 'opacity-95' : 'opacity-70',
                    )}
                  />
                </div>
              ) : (
                <div className="flex size-full flex-col items-center justify-center gap-1.5 bg-deep-navy p-2 text-center">
                  <Mic className="size-6 text-star-glow" aria-hidden="true" />
                  <span className="text-[11px] font-semibold text-stellar-white">ARIA</span>
                </div>
              )}

              {/* Animated voice wave badge when ARIA is speaking */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute right-1.5 bottom-1.5 flex items-end gap-0.5 rounded-md border border-star-glow/35 bg-void-black/85 px-1.5 py-1"
              >
                {[0, 0.14, 0.28, 0.1].map((delay, idx) => (
                  <span
                    key={idx}
                    className={cn(
                      'w-0.5 rounded-full bg-star-glow',
                      isSpeaking ? styles.waveBar : 'h-1.5 opacity-45',
                    )}
                    style={{ height: isSpeaking ? 10 : 5, animationDelay: `${delay}s` }}
                  />
                ))}
              </div>
            </div>
            <p className="mt-1.5 truncate text-center text-[10px] tracking-wide text-star-glow/85">
              {step.poseHint}
            </p>
          </div>

          {/* Dialogue Text Box + Feature Explanation + Controls */}
          <div className="relative z-10 flex min-w-0 flex-1 flex-col justify-between gap-2.5">
            {/* Speaker Header Bar */}
            <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-1.5">
              <div className="flex min-w-0 items-center gap-2">
                <span className="rounded-md bg-star-glow/20 px-2 py-0.5 font-sans text-[11px] font-bold tracking-[0.14em] uppercase text-star-glow">
                  ARIA
                </span>
                <span className="truncate text-xs font-medium text-stellar-white/90">
                  {step.title}
                </span>
                <span className="hidden text-[11px] text-stellar-white/45 tabular-nums sm:inline">
                  {`(${stepIndex + 1}/${STEPS.length})`}
                </span>
              </div>

              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => setVoiceEnabled((v) => !v)}
                  aria-label={voiceEnabled ? 'Mute ARIA voice' : 'Let ARIA speak aloud'}
                  title={voiceEnabled ? 'Mute voice' : 'Speak dialogue aloud'}
                  className={cn(
                    'inline-flex h-8 items-center gap-1 rounded-full border px-2.5 text-[11px] transition focus-visible:outline-2 focus-visible:outline-star-glow',
                    voiceEnabled
                      ? 'border-star-glow/60 bg-star-glow/15 text-star-glow'
                      : 'border-white/15 text-stellar-white/70 hover:border-star-glow/40 hover:text-stellar-white',
                  )}
                >
                  {voiceEnabled ? (
                    <Volume2 className="size-3.5" aria-hidden="true" />
                  ) : (
                    <VolumeX className="size-3.5" aria-hidden="true" />
                  )}
                  <span className="hidden sm:inline">{voiceEnabled ? 'Voice On' : 'Speak'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleSkip}
                  aria-label="Skip tutorial"
                  className="inline-flex h-8 items-center gap-1 rounded-full border border-white/15 px-2.5 text-[11px] text-stellar-white/75 transition hover:border-white/40 hover:text-stellar-white focus-visible:outline-2 focus-visible:outline-star-glow"
                >
                  <span>Skip</span>
                  <X className="size-3" aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Spoken Comic Dialogue Text Box */}
            <div className="relative rounded-xl border border-star-glow/30 bg-void-black/80 px-3.5 py-2.5">
              {/* Speech pointer arrow toward ARIA portrait */}
              <span
                aria-hidden="true"
                className="absolute top-4 -left-1.5 size-2.5 rotate-45 border-b border-l border-star-glow/30 bg-void-black"
              />
              <p className="text-sm leading-snug font-medium text-stellar-white">
                {`“${visibleDialogue}`}
                {typedCount < step.dialogue.length && (
                  <span aria-hidden="true" className="ml-0.5 inline-block h-3.5 w-0.5 animate-pulse bg-star-glow align-middle" />
                )}
                {typedCount >= step.dialogue.length ? '”' : ''}
              </p>

              {step.supportingText && (
                <p className="mt-1.5 text-xs leading-relaxed text-stellar-white/75">
                  {step.supportingText}
                </p>
              )}
            </div>

            {/* Collapsible concise instructions / LRC snippet inside the text box */}
            {(step.instructions || step.exampleLrc || step.note || step.closingLine) && (
              <div className="flex flex-col gap-1.5">
                {step.instructions && (
                  <div className="flex items-center justify-between md:hidden">
                    <button
                      type="button"
                      onClick={() => setDetailsExpanded((v) => !v)}
                      className="text-[11px] font-medium text-star-glow underline-offset-2 hover:underline"
                    >
                      {detailsExpanded ? 'Hide steps' : 'Show steps'}
                    </button>
                  </div>
                )}

                <div className={cn('flex flex-col gap-1.5', !detailsExpanded && 'hidden md:flex')}>
                  {step.instructions && (
                    <ol className="grid grid-cols-1 gap-x-3 gap-y-1 text-[11px] leading-snug text-stellar-white/80 sm:grid-cols-2">
                      {step.instructions.map((line, idx) => (
                        <li key={idx} className="flex items-start gap-1.5">
                          <span className="font-mono font-semibold text-star-glow tabular-nums">
                            {`${idx + 1}.`}
                          </span>
                          <span>{line}</span>
                        </li>
                      ))}
                    </ol>
                  )}

                  {step.exampleLrc && (
                    <pre className="overflow-x-auto rounded-lg border border-star-glow/25 bg-void-black/90 px-2.5 py-1.5 font-mono text-[11px] leading-snug text-star-glow">
                      <code>{step.exampleLrc}</code>
                    </pre>
                  )}

                  {step.note && (
                    <p className="text-[11px] leading-snug text-amber-200/90">{step.note}</p>
                  )}

                  {step.closingLine && (
                    <p className="font-serif text-sm italic text-stellar-white/95">
                      {step.closingLine}
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* Navigation Footer */}
            <div className="flex items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-1.5" role="tablist" aria-label="Tutorial steps">
                {STEPS.map((item, idx) => (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={idx === stepIndex}
                    aria-label={`Step ${idx + 1}: ${item.title}`}
                    onClick={() => setStepIndex(idx)}
                    className={cn(
                      'h-2 rounded-full transition-all focus-visible:outline-2 focus-visible:outline-star-glow',
                      idx === stepIndex ? 'w-6 bg-star-glow' : 'w-2 bg-white/25 hover:bg-white/50',
                    )}
                  />
                ))}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isFirst}
                  onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
                  className="inline-flex min-h-9 items-center gap-1 rounded-full border border-white/20 px-3 py-1.5 text-xs font-medium whitespace-nowrap text-stellar-white transition hover:border-star-glow/55 hover:bg-white/5 focus-visible:outline-2 focus-visible:outline-star-glow disabled:cursor-not-allowed disabled:opacity-35"
                >
                  <ArrowLeft className="size-3.5" aria-hidden="true" />
                  <span>Previous</span>
                </button>

                {!isLast ? (
                  <button
                    type="button"
                    onClick={() => setStepIndex((i) => Math.min(STEPS.length - 1, i + 1))}
                    className="inline-flex min-h-9 items-center gap-1 rounded-full bg-stellar-white px-4 py-1.5 text-xs font-semibold whitespace-nowrap text-void-black transition hover:bg-star-glow focus-visible:outline-2 focus-visible:outline-star-glow"
                  >
                    <span>Next</span>
                    <ArrowRight className="size-3.5" aria-hidden="true" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleCompleteAndExplore}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-stellar-white px-4 py-1.5 text-xs font-semibold whitespace-nowrap text-void-black shadow-[0_0_20px_rgba(143,200,255,0.35)] transition hover:bg-star-glow focus-visible:outline-2 focus-visible:outline-star-glow"
                  >
                    <span>Let&apos;s Explore</span>
                    <ArrowRight className="size-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
