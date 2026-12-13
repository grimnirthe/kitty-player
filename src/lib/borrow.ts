import { fileExtension, isAudioFileName } from './audioKind'
import type { Track } from '../types'

const MASTERED = /\s*\(\s*mastered\s*\)\s*$/i
const COPY_NUMBER = /\s*\(\s*\d+\s*\)\s*$/

/** Compare key: no extension, no (mastered)/(1) suffixes, case and space folded. */
export function baseTitle(title: string): string {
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

export function needsBorrowedTags(track: Pick<Track, 'artist' | 'album' | 'hasArt'>): boolean {
  return !track.artist.trim() && !track.album.trim() && !track.hasArt
}

function isTagged(track: Track): boolean {
  return Boolean(track.artist.trim() || track.album.trim() || track.hasArt)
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
    const options = (donors.get(key) ?? []).filter((donor) => donor.id !== track.id)
    if (options.length === 0) continue
    const withArt = options.filter((donor) => donor.hasArt)
    const donor = (withArt.length > 0 ? withArt : options)[0]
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
  }
}
