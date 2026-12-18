import type { Track } from '../types'

export function sortPlaylistTracks<T extends Pick<Track, 'trackNo' | 'fileName'>>(tracks: T[]): T[] {
  return tracks.slice().sort((a, b) => {
    const left = a.trackNo ?? Number.POSITIVE_INFINITY
    const right = b.trackNo ?? Number.POSITIVE_INFINITY
    if (left !== right) return left - right
    return a.fileName.localeCompare(b.fileName, undefined, { numeric: true, sensitivity: 'base' })
  })
}

export function uniquePlaylistName(base: string, taken: string[]): string {
  const names = new Set(taken.map((name) => name.toLowerCase()))
  const trimmed = base.trim().slice(0, 80) || 'Playlist'
  if (!names.has(trimmed.toLowerCase())) return trimmed
  for (let n = 2; n < 100; n += 1) {
    const candidate = `${trimmed.slice(0, 74)} ${n}`.trim()
    if (!names.has(candidate.toLowerCase())) return candidate
  }
  return trimmed
}

export function folderFromRelativePath(path: string): string {
  const parts = path.split('/').filter(Boolean)
  return parts.length > 1 ? parts[0] : 'Folder'
}

export function albumsFromLibrary<T extends Pick<Track, 'id' | 'album' | 'trackNo' | 'fileName'>>(tracks: T[]): { name: string; trackIds: string[] }[] {
  const groups = new Map<string, T[]>()
  for (const track of tracks) {
    const name = track.album.trim()
    if (!name) continue
    const key = name.toLowerCase()
    const list = groups.get(key) ?? []
    list.push(track)
    groups.set(key, list)
  }
  return [...groups.entries()]
    .map(([, list]) => ({
      name: list[0].album.trim(),
      trackIds: sortPlaylistTracks(list).map((track) => track.id),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
}

export function groupByFolder<T extends { folder?: string }>(tracks: T[]): { name: string; tracks: T[] }[] {
  const groups = new Map<string, T[]>()
  for (const track of tracks) {
    const name = track.folder?.trim() || 'Folder'
    const list = groups.get(name) ?? []
    list.push(track)
    groups.set(name, list)
  }
  return [...groups.entries()]
    .map(([name, items]) => ({ name, tracks: items }))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
}
