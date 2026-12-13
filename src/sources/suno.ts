import type { EmbedLookup, EmbedSource } from './types'

const HOST = 'suno.com'
/** Suno song ids are URL-safe tokens. Reject anything that could change the path. */
const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{4,80}$/

export function isSunoId(id: string): boolean {
  return ID_PATTERN.test(id)
}

export function parseSunoLink(input: string): { id: string; canonicalUrl: string } | null {
  const trimmed = input.trim()
  if (!trimmed || trimmed.length > 500) return null
  let url: URL
  try {
    url = new URL(trimmed)
  } catch {
    return null
  }
  if (url.username || url.password) return null
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
  const host = url.hostname.toLowerCase().replace(/^www\./, '')
  if (host !== HOST) return null
  const parts = url.pathname.split('/').filter(Boolean)
  if (parts.length < 2) return null
  if (parts[0] !== 'song' && parts[0] !== 'embed') return null
  const id = parts[1]
  if (!isSunoId(id)) return null
  return { id, canonicalUrl: `https://${HOST}/song/${id}` }
}

export function sunoEmbedUrl(id: string): string | null {
  if (!isSunoId(id)) return null
  return `https://${HOST}/embed/${id}`
}

function cleanText(value: unknown, max = 180): string | undefined {
  if (typeof value !== 'string') return undefined
  const text = value.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim()
  if (!text) return undefined
  return text.slice(0, max)
}

function cleanArtwork(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length > 2000) return undefined
  let url: URL
  try {
    url = new URL(value)
  } catch {
    return undefined
  }
  if (url.protocol !== 'https:') return undefined
  if (url.username || url.password) return undefined
  return url.toString()
}

/** Read title and art from a Suno oEmbed JSON body. Ignores the html field. */
export function readOEmbedPayload(data: unknown): EmbedLookup | null {
  if (!data || typeof data !== 'object') return null
  const record = data as Record<string, unknown>
  const title = cleanText(record.title)
  const author = cleanText(record.author_name)
  const artworkUrl = cleanArtwork(record.thumbnail_url)
  if (!title && !author && !artworkUrl) return null
  return { title, author, artworkUrl }
}

export async function lookupSuno(id: string): Promise<EmbedLookup | null> {
  if (!isSunoId(id)) return null
  const page = `https://${HOST}/song/${id}`
  const endpoint = `https://${HOST}/oembed?url=${encodeURIComponent(page)}&format=json`
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 8000)
  try {
    const response = await fetch(endpoint, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    })
    if (!response.ok) return null
    const data: unknown = await response.json()
    return readOEmbedPayload(data)
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

export const sunoSource: EmbedSource = {
  id: 'suno',
  label: 'Suno',
  playback: 'embed',
  notice:
    'Suno songs open in Suno’s player. They stay out of the gapless queue, so your local songs will not roll into them.',
  parseLink: parseSunoLink,
  embedUrl: sunoEmbedUrl,
  lookup: lookupSuno,
}
