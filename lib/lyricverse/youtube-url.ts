const ALLOWED_YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtu.be',
  'www.youtube-nocookie.com',
  'youtube-nocookie.com',
])

const VIDEO_ID_REGEX = /^[A-Za-z0-9_-]{11}$/

export interface ParsedYouTubeUrl {
  valid: boolean
  videoId: string | null
  canonicalUrl: string | null
  error: string | null
}

/**
 * Validates and extracts a YouTube 11-character video ID from:
 * - youtube.com/watch?v=VIDEO_ID
 * - youtu.be/VIDEO_ID
 * - youtube.com/embed/VIDEO_ID
 */
export function parseYouTubeUrl(rawInput: string): ParsedYouTubeUrl {
  const trimmed = rawInput.trim()
  if (!trimmed) {
    return { valid: false, videoId: null, canonicalUrl: null, error: 'Paste a YouTube video URL first.' }
  }

  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`

  let url: URL
  try {
    url = new URL(candidate)
  } catch {
    return {
      valid: false,
      videoId: null,
      canonicalUrl: null,
      error: 'Enter a valid YouTube URL (youtube.com/watch?v=..., youtu.be/..., or youtube.com/embed/...).',
    }
  }

  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    return { valid: false, videoId: null, canonicalUrl: null, error: 'Only http/https YouTube URLs are supported.' }
  }

  const hostname = url.hostname.toLowerCase()
  if (!ALLOWED_YOUTUBE_HOSTS.has(hostname)) {
    return {
      valid: false,
      videoId: null,
      canonicalUrl: null,
      error: 'URL must be from youtube.com or youtu.be.',
    }
  }

  let videoId: string | null = null

  if (hostname === 'youtu.be') {
    const seg = url.pathname.split('/').filter(Boolean)[0] ?? ''
    if (VIDEO_ID_REGEX.test(seg)) videoId = seg
  } else {
    const segments = url.pathname.split('/').filter(Boolean)
    if (url.pathname === '/watch' || url.pathname === '/watch/') {
      const v = url.searchParams.get('v') ?? ''
      if (VIDEO_ID_REGEX.test(v)) videoId = v
    } else if (
      (segments[0] === 'embed' || segments[0] === 'shorts' || segments[0] === 'live' || segments[0] === 'v') &&
      segments[1] &&
      VIDEO_ID_REGEX.test(segments[1])
    ) {
      videoId = segments[1]
    }
  }

  if (!videoId) {
    return {
      valid: false,
      videoId: null,
      canonicalUrl: null,
      error: 'Unsupported YouTube link format. Use youtube.com/watch?v=..., youtu.be/..., youtube.com/shorts/..., or youtube.com/embed/...',
    }
  }

  return {
    valid: true,
    videoId,
    canonicalUrl: `https://www.youtube.com/watch?v=${videoId}`,
    error: null,
  }
}

export function cleanTrackMetadata(rawTitle: string, rawChannel: string): { title: string; artist: string } {
  const cleanChannel = rawChannel
    .replace(/\s*-\s*Topic$/i, '')
    .replace(/VEVO$/i, '')
    .trim()

  const strippedTitle = rawTitle
    .replace(/\s*[\(\[]\s*(?:official\s*(?:music\s*)?video|official\s*audio|lyric\s*video|lyrics|hd|4k|hq|visualizer|audio)[^\)\]]*[\)\]]/gi, '')
    .replace(/\s+/g, ' ')
    .trim()

  const dashSplit = strippedTitle.split(/\s+[-–—]\s+/)
  if (dashSplit.length >= 2 && dashSplit[0].length > 0 && dashSplit[1].length > 0) {
    return {
      artist: dashSplit[0].trim(),
      title: dashSplit.slice(1).join(' - ').trim(),
    }
  }

  return {
    title: strippedTitle || rawTitle.trim() || 'YouTube Track',
    artist: cleanChannel,
  }
}
