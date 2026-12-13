import type { Track } from '../types'

export interface AlbumGroup {
  key: string
  album: string
  artist: string
  trackIds: string[]
  artTrackId: string | null
}

export interface ArtistGroup {
  name: string
  trackIds: string[]
  albumKeys: string[]
}

export function displayArtist(track: Pick<Track, 'artist'>): string {
  return track.artist.trim() || 'Unknown artist'
}

export function displayAlbum(track: Pick<Track, 'album'>): string {
  return track.album.trim() || 'Unknown album'
}

function byTrackOrder(tracks: Map<string, Track>, a: string, b: string): number {
  const left = tracks.get(a)
  const right = tracks.get(b)
  const leftNo = left?.trackNo ?? Number.POSITIVE_INFINITY
  const rightNo = right?.trackNo ?? Number.POSITIVE_INFINITY
  if (leftNo !== rightNo) return leftNo - rightNo
  return (left?.title ?? '').localeCompare(right?.title ?? '', undefined, { sensitivity: 'base' })
}

export function groupAlbums(tracks: Track[]): AlbumGroup[] {
  const byId = new Map(tracks.map((track) => [track.id, track]))
  const groups = new Map<string, AlbumGroup>()
  for (const track of tracks) {
    const album = displayAlbum(track)
    const artist = track.albumArtist.trim() || displayArtist(track)
    const key = `${artist.toLowerCase()}::${album.toLowerCase()}`
    let group = groups.get(key)
    if (!group) {
      group = { key, album, artist, trackIds: [], artTrackId: null }
      groups.set(key, group)
    }
    group.trackIds.push(track.id)
    if (!group.artTrackId && track.hasArt) group.artTrackId = track.id
  }
  for (const group of groups.values()) {
    group.trackIds.sort((a, b) => byTrackOrder(byId, a, b))
  }
  return [...groups.values()].sort((a, b) =>
    a.album.localeCompare(b.album, undefined, { sensitivity: 'base' }),
  )
}

export function groupArtists(tracks: Track[]): ArtistGroup[] {
  const albums = groupAlbums(tracks)
  const groups = new Map<string, ArtistGroup>()
  for (const track of tracks) {
    const name = displayArtist(track)
    const key = name.toLowerCase()
    let group = groups.get(key)
    if (!group) {
      group = { name, trackIds: [], albumKeys: [] }
      groups.set(key, group)
    }
    group.trackIds.push(track.id)
  }
  for (const album of albums) {
    const key = album.artist.toLowerCase()
    const group = groups.get(key)
    if (group && !group.albumKeys.includes(album.key)) group.albumKeys.push(album.key)
  }
  for (const group of groups.values()) {
    group.trackIds.sort((a, b) => {
      const left = tracks.find((track) => track.id === a)
      const right = tracks.find((track) => track.id === b)
      return (left?.title ?? '').localeCompare(right?.title ?? '', undefined, { sensitivity: 'base' })
    })
  }
  return [...groups.values()].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }),
  )
}
