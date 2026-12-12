export type SupportedLanguage = 'en' | 'hi' | 'bn' | 'es' | 'ja' | 'unknown'

export type LanguageSelection = 'auto' | 'en' | 'hi' | 'bn' | 'es' | 'ja'

export type DetectedScript =
  | 'latin'
  | 'devanagari'
  | 'bengali'
  | 'japanese'
  | 'mixed'
  | 'unknown'

export interface LanguageDetectionResult {
  language: SupportedLanguage
  confidence: number
  script: DetectedScript
  isMultilingual: boolean
  manualSelectionRecommended: boolean
  uncertain: boolean
  detectedLanguages: SupportedLanguage[]
  lineLanguages: SupportedLanguage[]
  overrideApplied: boolean
}

export const LANGUAGE_SELECTOR_OPTIONS: readonly { value: LanguageSelection; label: string }[] = [
  { value: 'auto', label: 'Auto Detect' },
  { value: 'en', label: 'English' },
  { value: 'hi', label: 'Hindi (हिन्दी)' },
  { value: 'bn', label: 'Bengali (বাংলা)' },
  { value: 'es', label: 'Spanish (Español)' },
  { value: 'ja', label: 'Japanese (日本語)' },
] as const

export const LANGUAGE_DISPLAY_NAMES: Record<SupportedLanguage, string> = {
  en: 'English',
  hi: 'Hindi',
  bn: 'Bengali',
  es: 'Spanish',
  ja: 'Japanese',
  unknown: 'Unknown',
}

const LRC_TIMESTAMP_TAG = /\[(?:\d{1,3}:\d{1,2}(?:[.,:]\d{1,3})?)\]|<(?:\d{1,3}:\d{1,2}(?:[.,:]\d{1,3})?)>/g
const LRC_METADATA_LINE = /^\[(ti|ar|al|by|length|offset|re|ve):[^\]]*\]$/i
const SECTION_HEADER_LINE = /^\[(?:verse|chorus|bridge|intro|outro|pre-chorus|hook|instrumental).*\]$/i

// Strong Spanish-only indicators (never match English words)
const SPANISH_UNIQUE_CHARS = /[áéíóúüñ¿¡ÁÉÍÓÚÜÑ]/g
const SPANISH_STRONG_WORDS = new Set([
  'que', 'qué', 'cuando', 'cuándo', 'donde', 'dónde', 'como', 'cómo', 'porque', 'porqué',
  'pero', 'para', 'por', 'con', 'hacia', 'desde', 'hasta', 'entre', 'sobre', 'sin',
  'el', 'la', 'los', 'las', 'una', 'unos', 'unas', 'del', 'al',
  'yo', 'tu', 'tú', 'él', 'ella', 'nosotros', 'vosotros', 'ellos', 'ellas',
  'mis', 'tus', 'sus', 'nuestro', 'nuestra', 'nuestros', 'nuestras',
  'te', 'se', 'nos', 'lo', 'le', 'les', 'contigo', 'conmigo',
  'miro', 'mirar', 'encuentro', 'encontrar', 'quiero', 'querer', 'puedo', 'tengo',
  'estoy', 'estas', 'estás', 'está', 'están', 'eres', 'somos', 'siento', 'sientes',
  'cielo', 'corazon', 'corazón', 'noche', 'vida', 'amor', 'alma', 'luz', 'estrellas',
  'luna', 'sueño', 'sueños', 'tiempo', 'camino', 'canción', 'cancion', 'lluvia',
  'siempre', 'nunca', 'nada', 'algo', 'alguien', 'nadie', 'muy', 'más', 'también',
  'ahora', 'aquí', 'allí', 'todo', 'toda', 'todos', 'todas', 'este', 'esta', 'esto',
  'ese', 'esa', 'eso', 'ojos', 'besos', 'silencio', 'universo', 'mundo',
])

const ENGLISH_STRONG_WORDS = new Set([
  'the', 'and', 'you', 'your', 'our', 'we', 'i', 'im', "i'm", "you're", "we're", "don't",
  'is', 'are', 'was', 'were', 'have', 'has', 'had', 'will', 'would', 'could', 'should',
  'with', 'this', 'that', 'these', 'those', 'from', 'they', 'their', 'them', 'there',
  'here', 'what', 'when', 'where', 'which', 'who', 'why', 'how', 'not', 'but', 'for',
  'all', 'out', 'into', 'through', 'over', 'under', 'across', 'find', 'way', 'home',
  'tonight', 'night', 'silent', 'universe', 'light', 'lights', 'sky', 'star', 'stars',
  'heart', 'time', 'know', 'feel', 'like', 'just', 'love', 'away', 'down', 'back',
])

export function isDevanagariCodePoint(cp: number): boolean {
  return (
    (cp >= 0x0900 && cp <= 0x097f) ||
    (cp >= 0xa8e0 && cp <= 0xa8ff) ||
    (cp >= 0x1cd0 && cp <= 0x1cff)
  )
}

export function isBengaliCodePoint(cp: number): boolean {
  return cp >= 0x0980 && cp <= 0x09ff
}

export function isHiraganaCodePoint(cp: number): boolean {
  return cp >= 0x3040 && cp <= 0x309f
}

export function isKatakanaCodePoint(cp: number): boolean {
  return (
    (cp >= 0x30a0 && cp <= 0x30ff) ||
    (cp >= 0x31f0 && cp <= 0x31ff) ||
    (cp >= 0xff65 && cp <= 0xff9f)
  )
}

export function isKanjiCodePoint(cp: number): boolean {
  return (
    (cp >= 0x4e00 && cp <= 0x9fff) ||
    (cp >= 0x3400 && cp <= 0x4dbf) ||
    (cp >= 0xf900 && cp <= 0xfaff)
  )
}

export function isJapanesePunctCodePoint(cp: number): boolean {
  return (
    (cp >= 0x3001 && cp <= 0x303f) ||
    cp === 0xff01 ||
    cp === 0xff1f ||
    cp === 0xff0c ||
    cp === 0xff0e ||
    cp === 0xff5e
  )
}

export function isJapaneseCodePoint(cp: number): boolean {
  return isHiraganaCodePoint(cp) || isKatakanaCodePoint(cp) || isKanjiCodePoint(cp)
}

function isLatinLetterCodePoint(cp: number): boolean {
  return (
    (cp >= 0x0041 && cp <= 0x005a) ||
    (cp >= 0x0061 && cp <= 0x007a) ||
    (cp >= 0x00c0 && cp <= 0x024f)
  )
}

export function extractPureLyricLines(rawInput: string): string[] {
  const rawLines = rawInput.split(/\r?\n/)
  const out: string[] = []
  for (const raw of rawLines) {
    const trimmed = raw.trim()
    if (!trimmed) continue
    if (LRC_METADATA_LINE.test(trimmed)) continue
    if (SECTION_HEADER_LINE.test(trimmed)) continue
    const stripped = trimmed.replace(LRC_TIMESTAMP_TAG, '').trim()
    if (!stripped) continue
    out.push(stripped)
  }
  return out
}

interface ScriptCounts {
  devanagari: number
  bengali: number
  hiragana: number
  katakana: number
  kanji: number
  latin: number
  otherLetters: number
}

function countScripts(text: string): ScriptCounts {
  const nfc = text.normalize('NFC')
  const counts: ScriptCounts = {
    devanagari: 0,
    bengali: 0,
    hiragana: 0,
    katakana: 0,
    kanji: 0,
    latin: 0,
    otherLetters: 0,
  }

  for (const ch of nfc) {
    const cp = ch.codePointAt(0)
    if (cp === undefined) continue
    if (isDevanagariCodePoint(cp)) {
      counts.devanagari++
    } else if (isBengaliCodePoint(cp)) {
      counts.bengali++
    } else if (isHiraganaCodePoint(cp)) {
      counts.hiragana++
    } else if (isKatakanaCodePoint(cp)) {
      counts.katakana++
    } else if (isKanjiCodePoint(cp)) {
      counts.kanji++
    } else if (isLatinLetterCodePoint(cp)) {
      counts.latin++
    } else if (/\p{L}/u.test(ch)) {
      counts.otherLetters++
    }
  }

  return counts
}

function scoreLatinLanguage(text: string): {
  language: 'en' | 'es' | 'unknown'
  confidence: number
  esScore: number
  enScore: number
} {
  const nfc = text.normalize('NFC')
  const spanishChars = nfc.match(SPANISH_UNIQUE_CHARS)?.length ?? 0

  const tokens = nfc
    .toLowerCase()
    .replace(/[¿¡.,!?;:"'()[\]{}]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)

  let esHits = 0
  let enHits = 0

  for (const tok of tokens) {
    if (SPANISH_STRONG_WORDS.has(tok)) esHits++
    if (ENGLISH_STRONG_WORDS.has(tok)) enHits++
  }

  // Note: short overlapping words like "mi" / "me" or "tu" / "to" only count via explicit word set above.
  const esWeight = spanishChars * 2.4 + esHits * 1.6
  const enWeight = enHits * 1.6

  if (tokens.length === 0 && spanishChars === 0) {
    return { language: 'unknown', confidence: 0.2, esScore: 0, enScore: 0 }
  }

  if (spanishChars > 0 && esWeight >= enWeight) {
    const ratio = esWeight / Math.max(1, esWeight + enWeight)
    return {
      language: 'es',
      confidence: Math.min(0.98, Math.max(0.72, 0.55 + ratio * 0.42)),
      esScore: esWeight,
      enScore: enWeight,
    }
  }

  if (esWeight > enWeight && esHits >= 2) {
    const ratio = esWeight / Math.max(1, esWeight + enWeight)
    return {
      language: 'es',
      confidence: Math.min(0.94, Math.max(0.64, 0.45 + ratio * 0.45)),
      esScore: esWeight,
      enScore: enWeight,
    }
  }

  if (enWeight > esWeight) {
    const ratio = enWeight / Math.max(1, esWeight + enWeight)
    return {
      language: 'en',
      confidence: Math.min(0.97, Math.max(0.68, 0.5 + ratio * 0.46)),
      esScore: esWeight,
      enScore: enWeight,
    }
  }

  // Pure Latin words without decisive stopwords defaults cautiously to English with modest confidence
  const totalLetters = nfc.replace(/[^\p{L}]/gu, '').length
  return {
    language: totalLetters >= 3 ? 'en' : 'unknown',
    confidence: totalLetters >= 6 ? 0.62 : 0.35,
    esScore: esWeight,
    enScore: enWeight,
  }
}

export function detectLineLanguage(lineText: string): {
  language: SupportedLanguage
  confidence: number
  scripts: DetectedScript[]
  isMixedLine: boolean
  languagesInLine: SupportedLanguage[]
} {
  const counts = countScripts(lineText)
  const jaCount = counts.hiragana + counts.katakana + counts.kanji
  const totalKnown = counts.devanagari + counts.bengali + jaCount + counts.latin

  if (totalKnown === 0) {
    return {
      language: 'unknown',
      confidence: 0.15,
      scripts: ['unknown'],
      isMixedLine: false,
      languagesInLine: [],
    }
  }

  const presentLanguages: SupportedLanguage[] = []
  const presentScripts: DetectedScript[] = []
  const scores: Partial<Record<SupportedLanguage, number>> = {}

  if (counts.devanagari > 0) {
    presentLanguages.push('hi')
    presentScripts.push('devanagari')
    scores.hi = counts.devanagari
  }
  if (counts.bengali > 0) {
    presentLanguages.push('bn')
    presentScripts.push('bengali')
    scores.bn = counts.bengali
  }
  if (jaCount > 0) {
    presentLanguages.push('ja')
    presentScripts.push('japanese')
    // Kana makes Japanese unmistakable; pure Kanji in a lyric line also weighs strongly as Japanese
    scores.ja = jaCount + counts.hiragana * 0.5 + counts.katakana * 0.5
  }
  if (counts.latin > 0) {
    const latinEval = scoreLatinLanguage(lineText)
    const latinLang: SupportedLanguage = latinEval.language === 'unknown' ? 'en' : latinEval.language
    presentLanguages.push(latinLang)
    presentScripts.push('latin')
    scores[latinLang] = (scores[latinLang] ?? 0) + counts.latin * latinEval.confidence
  }

  let primary: SupportedLanguage = 'unknown'
  let bestScore = -1
  for (const [lang, sc] of Object.entries(scores) as [SupportedLanguage, number][]) {
    if (sc > bestScore) {
      bestScore = sc
      primary = lang
    }
  }

  // If Latin & non-Latin appear together in a single line, detect mixed-language code switching
  const hasNonLatin = counts.devanagari > 0 || counts.bengali > 0 || jaCount > 0
  const hasMeaningfulLatin = counts.latin >= 2
  const isMixedLine =
    presentLanguages.length > 1 ||
    (hasNonLatin && hasMeaningfulLatin)

  let confidence = 0.5
  if (primary === 'hi' || primary === 'bn' || primary === 'ja') {
    const dominantChars =
      primary === 'hi' ? counts.devanagari : primary === 'bn' ? counts.bengali : jaCount
    const ratio = dominantChars / Math.max(1, totalKnown)
    confidence = Math.min(0.99, Math.max(0.7, 0.55 + ratio * 0.44))
  } else if (primary === 'en' || primary === 'es') {
    const latinEval = scoreLatinLanguage(lineText)
    confidence = latinEval.confidence
  }

  return {
    language: primary,
    confidence: Math.round(confidence * 100) / 100,
    scripts: presentScripts,
    isMixedLine,
    languagesInLine: presentLanguages,
  }
}

/**
 * Identifies the dominant language, script, multilingual status, and confidence
 * directly from the supplied lyrics content (ignoring video title / UI locale).
 */
export function detectLyricsLanguage(
  rawLyrics: string,
  manualOverride: LanguageSelection = 'auto',
): LanguageDetectionResult {
  const lines = extractPureLyricLines(rawLyrics)
  const overrideApplied = manualOverride !== 'auto'

  if (lines.length === 0) {
    return {
      language: overrideApplied ? manualOverride : 'unknown',
      confidence: overrideApplied ? 1 : 0,
      script: overrideApplied
        ? scriptForLanguage(manualOverride)
        : 'unknown',
      isMultilingual: false,
      manualSelectionRecommended: !overrideApplied,
      uncertain: !overrideApplied,
      detectedLanguages: overrideApplied ? [manualOverride] : [],
      lineLanguages: [],
      overrideApplied,
    }
  }

  const combinedText = lines.join('\n')
  const totalCounts = countScripts(combinedText)
  const jaChars = totalCounts.hiragana + totalCounts.katakana + totalCounts.kanji
  const totalKnownChars =
    totalCounts.devanagari + totalCounts.bengali + jaChars + totalCounts.latin

  const lineResults = lines.map((l) => detectLineLanguage(l))
  const lineLanguages = lineResults.map((r) => r.language)

  const languageWeights: Record<SupportedLanguage, number> = {
    en: 0,
    hi: totalCounts.devanagari * 1.2,
    bn: totalCounts.bengali * 1.2,
    ja: jaChars * 1.35 + (totalCounts.hiragana + totalCounts.katakana) * 0.4,
    es: 0,
    unknown: 0,
  }

  // Evaluate Latin text globally across all Latin runs so Spanish/English patterns reinforce across lines
  const latinOnlyText = lines
    .map((l) => l.replace(/[^\p{Script=Latin}\s¿¡'’-]/gu, ' '))
    .join(' ')
    .trim()
  const latinGlobal = totalCounts.latin > 0 ? scoreLatinLanguage(latinOnlyText) : null

  if (latinGlobal && totalCounts.latin > 0) {
    if (latinGlobal.language === 'es') {
      languageWeights.es = totalCounts.latin * 1.15 + latinGlobal.esScore * 2
      if (latinGlobal.enScore >= 3.2) {
        languageWeights.en = latinGlobal.enScore * 1.5
      }
    } else if (latinGlobal.language === 'en') {
      languageWeights.en = totalCounts.latin * 1.15 + latinGlobal.enScore * 2
      if (latinGlobal.esScore >= 4.0) {
        languageWeights.es = latinGlobal.esScore * 1.4
      }
    } else {
      languageWeights.unknown += totalCounts.latin
    }
  }

  // Collect all languages with meaningful presence
  const detectedSet = new Set<SupportedLanguage>()
  if (totalCounts.devanagari >= 2) detectedSet.add('hi')
  if (totalCounts.bengali >= 2) detectedSet.add('bn')
  if (jaChars >= 2) detectedSet.add('ja')
  if (totalCounts.latin >= 3 && latinGlobal) {
    if (latinGlobal.language === 'es') detectedSet.add('es')
    else if (latinGlobal.language === 'en') detectedSet.add('en')
    if (latinGlobal.esScore >= 4.0 && latinGlobal.enScore >= 4.0) {
      detectedSet.add('es')
      detectedSet.add('en')
    }
  }

  for (const r of lineResults) {
    if (r.language !== 'unknown' && r.confidence >= 0.65) {
      detectedSet.add(r.language)
    }
  }

  // Sort detected languages by total weight descending
  const detectedLanguages = [...detectedSet].sort(
    (a, b) => (languageWeights[b] ?? 0) - (languageWeights[a] ?? 0),
  )

  const autoLanguage: SupportedLanguage =
    detectedLanguages[0] ??
    (totalCounts.otherLetters > 0 || totalKnownChars === 0 ? 'unknown' : 'en')

  let confidence = 0
  if (totalKnownChars === 0) {
    confidence = 0.1
  } else if (autoLanguage === 'hi' || autoLanguage === 'bn' || autoLanguage === 'ja') {
    const chars =
      autoLanguage === 'hi'
        ? totalCounts.devanagari
        : autoLanguage === 'bn'
          ? totalCounts.bengali
          : jaChars
    const ratio = chars / Math.max(1, totalKnownChars + totalCounts.otherLetters)
    confidence = Math.min(0.99, Math.max(0.65, 0.52 + ratio * 0.46))
  } else if ((autoLanguage === 'es' || autoLanguage === 'en') && latinGlobal) {
    const latinRatio = totalCounts.latin / Math.max(1, totalKnownChars + totalCounts.otherLetters)
    confidence = Math.min(0.98, latinGlobal.confidence * (0.55 + latinRatio * 0.45))
  } else {
    confidence = 0.25
  }

  const distinctScripts = new Set<DetectedScript>()
  if (totalCounts.devanagari > 0) distinctScripts.add('devanagari')
  if (totalCounts.bengali > 0) distinctScripts.add('bengali')
  if (jaChars > 0) distinctScripts.add('japanese')
  if (totalCounts.latin > 0) distinctScripts.add('latin')

  const script: DetectedScript =
    distinctScripts.size > 1
      ? 'mixed'
      : distinctScripts.size === 1
        ? [...distinctScripts][0]
        : 'unknown'

  const isMultilingual =
    detectedLanguages.length > 1 ||
    lineResults.some((r) => r.isMixedLine)

  const roundedConf = Math.round(confidence * 100) / 100
  const uncertain = autoLanguage === 'unknown' || roundedConf < 0.55
  const manualSelectionRecommended = !overrideApplied && (uncertain || (isMultilingual && roundedConf < 0.72))

  if (overrideApplied) {
    return {
      language: manualOverride,
      confidence: 1,
      script: distinctScripts.size > 1 ? 'mixed' : scriptForLanguage(manualOverride),
      isMultilingual,
      manualSelectionRecommended: false,
      uncertain: false,
      detectedLanguages: detectedLanguages.length > 0 ? detectedLanguages : [manualOverride],
      lineLanguages: lineLanguages.map((l) => (l === 'unknown' ? manualOverride : l)),
      overrideApplied: true,
    }
  }

  return {
    language: autoLanguage,
    confidence: roundedConf,
    script,
    isMultilingual,
    manualSelectionRecommended,
    uncertain,
    detectedLanguages,
    lineLanguages,
    overrideApplied: false,
  }
}

function scriptForLanguage(lang: LanguageSelection | SupportedLanguage): DetectedScript {
  switch (lang) {
    case 'hi':
      return 'devanagari'
    case 'bn':
      return 'bengali'
    case 'ja':
      return 'japanese'
    case 'en':
    case 'es':
      return 'latin'
    default:
      return 'unknown'
  }
}

export const LyricsLanguageDetector = {
  detect: detectLyricsLanguage,
  detectLine: detectLineLanguage,
  extractPureLyricLines,
}
