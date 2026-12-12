import {
  detectLineLanguage,
  isBengaliCodePoint,
  isDevanagariCodePoint,
  isHiraganaCodePoint,
  isJapaneseCodePoint,
  isJapanesePunctCodePoint,
  isKanjiCodePoint,
  isKatakanaCodePoint,
  type LanguageSelection,
  type SupportedLanguage,
} from './LyricsLanguageDetector'

export interface TokenSegment {
  text: string
  language: SupportedLanguage
}

export interface TokenizedLineResult {
  tokens: string[]
  segments: TokenSegment[]
  language: SupportedLanguage
  isMixed: boolean
  uncertainFallback: boolean
}

type RunKind = 'devanagari' | 'bengali' | 'japanese' | 'latin' | 'other'

const JA_MULTI_WORD_UNITS = new Set([
  'から', 'まで', 'だけ', 'ほど', 'ばかり', 'ながら', 'ように', 'みたい',
  'けれど', 'けど', 'でも', 'しかし', 'そして', 'だから', 'それでも',
  'ずっと', 'きっと', 'もっと', 'そっと', 'ふと', 'まだ', 'もう', 'ただ',
  'あなた', 'わたし', 'ぼく', 'きみ', 'いま', 'ここ', 'そこ', 'どこ', 'いつ',
  'なに', 'なん', 'なぜ', 'どう', '誰か', '何か', 'どこか', 'いつも',
  'ありがとう', 'さよなら', 'さようなら', 'ごめん', 'ひとり', 'ふたり',
  'こころ', 'せかい', 'ひかり', 'ほし', 'ゆめ', 'あい', 'うた', 'そら',
])

const JA_SINGLE_PARTICLES = new Set([
  'を', 'は', 'が', 'の', 'に', 'へ', 'で', 'と', 'も', 'や', 'か', 'ね', 'よ', 'わ',
])

const JA_OPEN_PUNCT = new Set(['「', '『', '（', '(', '[', '【', '〈', '《', '"', '“', '‘'])
const JA_CLOSE_PUNCT = new Set(['」', '』', '）', ')', ']', '】', '〉', '》', '、', '。', '！', '？', '!', '?', ',', '.', '・', '〜', 'ー', '"', '”', '’'])

function isAsciiPunctOnly(text: string): boolean {
  return /^[\p{P}\p{S}]+$/u.test(text)
}

function classifyCodePointRun(cp: number): RunKind | 'space' | 'punct' {
  if (/\s/u.test(String.fromCodePoint(cp))) return 'space'
  if (isDevanagariCodePoint(cp)) return 'devanagari'
  if (isBengaliCodePoint(cp)) return 'bengali'
  if (isJapaneseCodePoint(cp)) return 'japanese'
  if (isJapanesePunctCodePoint(cp)) return 'punct'
  if (
    (cp >= 0x0041 && cp <= 0x005a) ||
    (cp >= 0x0061 && cp <= 0x007a) ||
    (cp >= 0x00c0 && cp <= 0x024f) ||
    (cp >= 0x0030 && cp <= 0x0039)
  ) {
    return 'latin'
  }
  const ch = String.fromCodePoint(cp)
  if (/[\p{P}\p{S}]/u.test(ch)) return 'punct'
  return 'other'
}

/**
 * Splits a single raw text line into contiguous script runs without breaking
 * Unicode surrogate pairs or combining diacritics/vowel signs.
 */
function splitScriptRuns(lineText: string): { kind: RunKind; text: string }[] {
  const chars = Array.from(lineText)
  const runs: { kind: RunKind; text: string }[] = []

  let currentKind: RunKind | null = null
  let buffer = ''
  let pendingLeadingPunct = ''

  const flush = () => {
    if (buffer) {
      runs.push({ kind: currentKind ?? 'other', text: buffer })
      buffer = ''
      currentKind = null
    }
  }

  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i]
    const cp = ch.codePointAt(0)
    if (cp === undefined) continue

    // Keep Unicode combining marks attached to the preceding character
    if (/\p{M}/u.test(ch)) {
      if (buffer) {
        buffer += ch
      } else if (runs.length > 0) {
        runs[runs.length - 1].text += ch
      } else {
        buffer = ch
        currentKind = 'other'
      }
      continue
    }

    const kind = classifyCodePointRun(cp)
    if (kind === 'space') {
      flush()
      if (pendingLeadingPunct) {
        if (runs.length > 0) {
          runs[runs.length - 1].text += pendingLeadingPunct
        } else {
          runs.push({ kind: 'other', text: pendingLeadingPunct })
        }
        pendingLeadingPunct = ''
      }
      continue
    }

    if (kind === 'punct') {
      // Opening quotes/brackets bind forward to the next word; closing/sentence marks bind backward
      const isOpening = JA_OPEN_PUNCT.has(ch) || ch === '¿' || ch === '¡'
      if (isOpening && !buffer) {
        pendingLeadingPunct += ch
      } else if (buffer) {
        buffer += ch
      } else if (runs.length > 0) {
        runs[runs.length - 1].text += ch
      } else {
        pendingLeadingPunct += ch
      }
      continue
    }

    if (currentKind && currentKind !== kind) {
      flush()
    }

    if (!currentKind) {
      currentKind = kind
    }

    if (pendingLeadingPunct) {
      buffer += pendingLeadingPunct
      pendingLeadingPunct = ''
    }
    buffer += ch
  }

  flush()
  if (pendingLeadingPunct) {
    if (runs.length > 0) {
      runs[runs.length - 1].text += pendingLeadingPunct
    } else {
      runs.push({ kind: 'other', text: pendingLeadingPunct })
    }
  }

  return runs
}

/**
 * Pure TypeScript, zero-dependency Japanese morphological word & phrase segmenter.
 * Keeps Kanji + okurigana endings, Katakana loans, multi-char particles, and Japanese
 * punctuation naturally grouped without ever exploding Japanese text into 1-char tokens.
 */
function tokenizeJapaneseChunk(chunk: string): string[] {
  const chars = Array.from(chunk)
  if (chars.length === 0) return []

  const tokens: string[] = []
  let i = 0
  let pendingOpen = ''

  const pushToken = (tok: string) => {
    const combined = pendingOpen + tok
    pendingOpen = ''
    if (!combined) return
    if (tokens.length > 0 && Array.from(combined).every((c) => JA_CLOSE_PUNCT.has(c))) {
      tokens[tokens.length - 1] += combined
    } else {
      tokens.push(combined)
    }
  }

  while (i < chars.length) {
    const ch = chars[i]
    const cp = ch.codePointAt(0) ?? 0

    if (JA_OPEN_PUNCT.has(ch)) {
      pendingOpen += ch
      i++
      continue
    }

    if (JA_CLOSE_PUNCT.has(ch)) {
      if (tokens.length > 0) {
        tokens[tokens.length - 1] += ch
      } else {
        pendingOpen += ch
      }
      i++
      continue
    }

    // 1. Katakana run (keep loanwords / names together)
    if (isKatakanaCodePoint(cp)) {
      let end = i + 1
      while (end < chars.length) {
        const ncp = chars[end].codePointAt(0) ?? 0
        if (isKatakanaCodePoint(ncp) || chars[end] === 'ー') end++
        else break
      }
      pushToken(chars.slice(i, end).join(''))
      i = end
      continue
    }

    // 2. Kanji stem + attached okurigana (e.g., 聞こえる, 向こう, 輝く, 夜空)
    if (isKanjiCodePoint(cp)) {
      let end = i + 1
      // Consume contiguous Kanji compound (e.g. 夜空, 世界)
      while (end < chars.length) {
        const ncp = chars[end].codePointAt(0) ?? 0
        if (isKanjiCodePoint(ncp) || chars[end] === '々') end++
        else break
      }

      // Inspect trailing Hiragana: attach okurigana until hitting a particle or multi-word unit
      if (end < chars.length && isHiraganaCodePoint(chars[end].codePointAt(0) ?? 0)) {
        const restStr = chars.slice(end).join('')
        const startsMultiUnit = findLongestMatch(restStr, JA_MULTI_WORD_UNITS)
        const nextChar = chars[end]

        // Only break immediately if the next kana is a clear grammatical particle
        // (and doesn't form a verb stem ending like 出る or 繋がる)
        const looksLikeVerbStemEnd =
          (nextChar === 'で' && chars[end + 1] === 'る') ||
          (nextChar === 'が' && ['る', 'っ', 'り', 'れ', 'ろ'].includes(chars[end + 1] ?? '')) ||
          (nextChar === 'か' && ['ら', 'け', 'く', 'れ'].includes(chars[end + 1] ?? '') && end - i === 1)

        if (!startsMultiUnit && (!JA_SINGLE_PARTICLES.has(nextChar) || looksLikeVerbStemEnd)) {
          let hEnd = end
          while (hEnd < chars.length) {
            const hch = chars[hEnd]
            const hcp = hch.codePointAt(0) ?? 0
            if (!isHiraganaCodePoint(hcp)) break
            const tail = chars.slice(hEnd).join('')
            if (hEnd > end && findLongestMatch(tail, JA_MULTI_WORD_UNITS)) break
            if (hEnd > end && JA_SINGLE_PARTICLES.has(hch)) {
              // e.g. 聞こえる -> keeps 聞こえる; stop before trailing sentence particle ね/よ/か if followed by end/punct
              if (hEnd === chars.length - 1 || JA_CLOSE_PUNCT.has(chars[hEnd + 1] ?? '')) {
                if (['ね', 'よ', 'わ', 'か'].includes(hch)) break
              }
              // Keep inflectional syllables like いる/える/ける/てる/る inside okurigana
              if (!['て', 'で', 'と', 'に', 'を', 'は', 'が', 'の', 'も', 'へ'].includes(hch)) {
                hEnd++
                continue
              }
              break
            }
            hEnd++
          }
          // Cap attached okurigana reasonably so run-on kana splits naturally at phrase boundaries
          if (hEnd - end <= 6) {
            end = hEnd
          }
        }
      }

      pushToken(chars.slice(i, end).join(''))
      i = end
      continue
    }

    // 3. Hiragana runs (multi-char postpositions/pronouns, particles, or cohesive kana phrases)
    if (isHiraganaCodePoint(cp)) {
      const rest = chars.slice(i).join('')
      const multiMatch = findLongestMatch(rest, JA_MULTI_WORD_UNITS)
      if (multiMatch) {
        pushToken(multiMatch)
        i += Array.from(multiMatch).length
        continue
      }

      if (JA_SINGLE_PARTICLES.has(ch)) {
        // Standalone particle only if preceded by something or followed by another morpheme;
        // avoid emitting orphan single-char tokens if the whole input is 1 kana
        if (chars.length > 1) {
          pushToken(ch)
          i++
          continue
        }
      }

      let end = i + 1
      while (end < chars.length) {
        const nextCh = chars[end]
        const ncp = nextCh.codePointAt(0) ?? 0
        if (!isHiraganaCodePoint(ncp)) break
        const subRest = chars.slice(end).join('')
        if (findLongestMatch(subRest, JA_MULTI_WORD_UNITS)) break
        if (JA_SINGLE_PARTICLES.has(nextCh) && end - i >= 2) break
        if (end - i >= 5) break
        end++
      }
      pushToken(chars.slice(i, end).join(''))
      i = end
      continue
    }

    // 4. Other non-Japanese chars inside chunk
    let end = i + 1
    while (end < chars.length) {
      const ncp = chars[end].codePointAt(0) ?? 0
      if (isJapaneseCodePoint(ncp) || JA_OPEN_PUNCT.has(chars[end]) || JA_CLOSE_PUNCT.has(chars[end])) {
        break
      }
      end++
    }
    pushToken(chars.slice(i, end).join(''))
    i = end
  }

  if (pendingOpen) {
    if (tokens.length > 0) tokens[tokens.length - 1] += pendingOpen
    else tokens.push(pendingOpen)
  }

  return tokens.filter(Boolean)
}

function findLongestMatch(str: string, dict: Set<string>): string | null {
  // Check lengths 5 down to 2
  const chars = Array.from(str)
  const maxLen = Math.min(6, chars.length)
  for (let len = maxLen; len >= 2; len--) {
    const candidate = chars.slice(0, len).join('')
    if (dict.has(candidate)) return candidate
  }
  return null
}

/**
 * Tokenizes Hindi / Devanagari text while preserving virama conjuncts,
 * matras, anusvara/visarga/candrabindu, numerals, and attached punctuation.
 */
function tokenizeIndicOrSpaceDelimited(text: string): string[] {
  const parts = text.split(/\s+/).filter(Boolean)
  const merged: string[] = []
  for (const part of parts) {
    if (merged.length > 0 && isAsciiPunctOnly(part)) {
      merged[merged.length - 1] += part
    } else {
      merged.push(part)
    }
  }
  return merged
}

/**
 * Tokenizes a single lyric line using the specified language override or
 * automatic script/line language detection, supporting mixed-language runs.
 */
export function tokenizeLyricLine(
  lineText: string,
  languagePreference: LanguageSelection | SupportedLanguage = 'auto',
): TokenizedLineResult {
  const trimmed = lineText.trim()
  if (!trimmed) {
    return {
      tokens: [],
      segments: [],
      language: languagePreference === 'auto' ? 'unknown' : languagePreference,
      isMixed: false,
      uncertainFallback: false,
    }
  }

  const lineInfo = detectLineLanguage(trimmed)
  const resolvedLanguage: SupportedLanguage =
    languagePreference === 'auto' ? lineInfo.language : languagePreference

  const runs = splitScriptRuns(trimmed)
  const segments: TokenSegment[] = []

  for (const run of runs) {
    const runLang: SupportedLanguage =
      run.kind === 'devanagari'
        ? 'hi'
        : run.kind === 'bengali'
          ? 'bn'
          : run.kind === 'japanese'
            ? 'ja'
            : run.kind === 'latin'
              ? resolvedLanguage === 'es' || lineInfo.language === 'es'
                ? 'es'
                : 'en'
              : resolvedLanguage

    if (run.kind === 'japanese') {
      const jaTokens = tokenizeJapaneseChunk(run.text)
      for (const t of jaTokens) {
        if (segments.length > 0 && isAsciiPunctOnly(t)) {
          segments[segments.length - 1].text += t
        } else {
          segments.push({ text: t, language: 'ja' })
        }
      }
      continue
    }

    const words = tokenizeIndicOrSpaceDelimited(run.text)
    for (const w of words) {
      if (segments.length > 0 && isAsciiPunctOnly(w)) {
        segments[segments.length - 1].text += w
      } else {
        segments.push({ text: w, language: runLang })
      }
    }
  }

  // Filter out pure empty whitespace segments just in case
  const cleanSegments = segments.filter((s) => s.text.trim().length > 0)

  return {
    tokens: cleanSegments.map((s) => s.text),
    segments: cleanSegments,
    language: resolvedLanguage,
    isMixed: lineInfo.isMixedLine,
    uncertainFallback: resolvedLanguage === 'unknown',
  }
}

/**
 * Estimates phonological weight (syllables or morae) for pacing line-timed
 * `.lrc` words fairly across English, Spanish, Hindi, Bengali, and Japanese.
 */
export function estimateMultilingualWordWeight(
  token: string,
  language: SupportedLanguage = 'unknown',
): number {
  const nfc = token.normalize('NFC')
  const punctPause = /[,.!?;:।॥、。！？]$/.test(nfc) ? 0.55 : 0

  let jaMorae = 0
  let hiSyllables = 0
  let bnSyllables = 0
  let latinBuffer = ''

  const chars = Array.from(nfc)
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i]
    const cp = ch.codePointAt(0) ?? 0

    if (isJapaneseCodePoint(cp)) {
      if (isKanjiCodePoint(cp)) {
        jaMorae += 1.9
      } else if ('ゃゅょぁぃぅぇぉャュョァィゥェォ'.includes(ch)) {
        jaMorae += 0.15
      } else {
        jaMorae += 1
      }
      continue
    }

    if (isDevanagariCodePoint(cp)) {
      const next = chars[i + 1] ?? ''
      const nextCp = next.codePointAt(0) ?? 0
      const isVowelSign = cp >= 0x093e && cp <= 0x094c
      const isIndepVowel = cp >= 0x0904 && cp <= 0x0914
      const isConsonant = cp >= 0x0915 && cp <= 0x0939
      const nextIsVirama = nextCp === 0x094d
      const nextIsMatra = nextCp >= 0x093e && nextCp <= 0x094c
      if (isIndepVowel || isVowelSign) {
        hiSyllables += 1
      } else if (isConsonant && !nextIsVirama && !nextIsMatra) {
        hiSyllables += 1
      }
      continue
    }

    if (isBengaliCodePoint(cp)) {
      const next = chars[i + 1] ?? ''
      const nextCp = next.codePointAt(0) ?? 0
      const isVowelSign = cp >= 0x09be && cp <= 0x09cc
      const isIndepVowel = cp >= 0x0985 && cp <= 0x0994
      const isConsonant = cp >= 0x0995 && cp <= 0x09b9
      const nextIsHasanta = nextCp === 0x09cd
      const nextIsMatra = nextCp >= 0x09be && nextCp <= 0x09cc
      if (isIndepVowel || isVowelSign) {
        bnSyllables += 1
      } else if (isConsonant && !nextIsHasanta && !nextIsMatra) {
        bnSyllables += 1
      }
      continue
    }

    latinBuffer += ch
  }

  let latinSyllables = 0
  if (latinBuffer) {
    const cleanedLatin = latinBuffer
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z]/g, '')
    if (cleanedLatin) {
      const groups = cleanedLatin.match(/[aeiouy]+/g)
      latinSyllables = Math.max(1, groups ? groups.length : 1)
    } else if (/\d/.test(latinBuffer)) {
      latinSyllables = 1
    }
  }

  const jaWeight = jaMorae > 0 ? Math.max(1, jaMorae * 0.72) : 0
  const indicWeight = Math.max(hiSyllables, 0) + Math.max(bnSyllables, 0)
  const totalBase = jaWeight + indicWeight + latinSyllables

  if (totalBase <= 0) {
    return Math.max(1, chars.length * (language === 'ja' ? 0.9 : 0.5)) + punctPause
  }
  return Math.max(0.85, totalBase) + punctPause
}

/**
 * Reconstructs readable line display text from tokens without injecting artificial
 * spaces between unspaced Japanese segments while preserving spaces around Latin/English words.
 */
export function joinTokensForDisplay(segments: readonly TokenSegment[]): string {
  if (segments.length === 0) return ''
  let out = segments[0].text
  for (let i = 1; i < segments.length; i++) {
    const prev = segments[i - 1]
    const curr = segments[i]
    const bothJapanese = prev.language === 'ja' && curr.language === 'ja'
    out += bothJapanese ? curr.text : ` ${curr.text}`
  }
  return out
}

export const MultilingualWordTokenizer = {
  tokenizeLine: tokenizeLyricLine,
  estimateWordWeight: estimateMultilingualWordWeight,
  joinTokensForDisplay,
}
