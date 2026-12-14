import { fileExtension, isAudioFileName } from './audioKind'
import type { Track } from '../types'

const MASTERED = /\s*\(\s*mastered\s*\)\s*$/i
const COPY_NUMBER = /\s*\(\s*\d+\s*\)\s*$/

/** Title after suffix, extension, case, and whitespace folding. Punctuation stays. */
export function foldedTitle(title: string): string {
  let text = title.trim()
  if (isAudioFileName(text)) {
    const ext = fileExtension(text)
    text = text.slice(0, -(ext.length + 1))
  }
  let previous = ''
  while (text !== previous) {
    previous = text
    text = text.replace(MASTERED, '').replace(COPY_NUMBER, '').trim()
  }
  return text.replace(/\s+/g, ' ').trim().toLowerCase()
}

/**
 * Compare key. Same folds as `foldedTitle`, then every character that is not
 * a letter or digit is dropped. An empty result must not be used as a match.
 */
export function baseTitle(title: string): string {
  return foldedTitle(title).replace(/[^\p{L}\p{N}]+/gu, '')
}

export function needsBorrowedTags(track: Pick<Track, 'artist' | 'album' | 'hasArt'>): boolean {
  return !track.artist.trim() && !track.album.trim() && !track.hasArt
}

function isTagged(track: Track): boolean {
  return Boolean(track.artist.trim() || track.album.trim() || track.hasArt)
}

/** Exact folded title first, then a donor that has cover art. */
function pickDonor(track: Track, options: Track[]): Track {
  const wanted = foldedTitle(track.title)
  const exact = options.filter((donor) => foldedTitle(donor.title) === wanted)
  const pool = exact.length > 0 ? exact : options
  return pool.find((donor) => donor.hasArt) ?? pool[0]
}

/** Prefer a donor that has cover art when several share the base title. */
export function planBorrow(tracks: Track[]): { id: string; donorId: string }[] {
  const donors = new Map<string, Track[]>()
  for (const track of tracks) {
    if (!isTagged(track)) continue
    const key = baseTitle(track.title)
    if (!key) continue
    const list = donors.get(key) ?? []
    list.push(track)
    donors.set(key, list)
  }
  const plans: { id: string; donorId: string }[] = []
  for (const track of tracks) {
    if (!needsBorrowedTags(track)) continue
    const key = baseTitle(track.title)
    if (!key) continue
    const options = (donors.get(key) ?? []).filter((donor) => donor.id !== track.id)
    if (options.length === 0) continue
    const donor = pickDonor(track, options)
    plans.push({ id: track.id, donorId: donor.id })
  }
  return plans
}

export function applyBorrow(track: Track, donor: Track): Track {
  return {
    ...track,
    artist: donor.artist,
    album: donor.album,
    albumArtist: donor.albumArtist || track.albumArtist,
    hasArt: donor.hasArt || track.hasArt,
    artMime: donor.hasArt ? donor.artMime : track.artMime,
    artworkPath: donor.artworkPath || track.artworkPath,
  }
}
