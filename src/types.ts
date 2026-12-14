export interface Track {
  id: string
  title: string
  artist: string
  album: string
  albumArtist: string
  trackNo: number | null
  year: string
  duration: number | null
  fileName: string
  mime: string
  size: number
  dedupeKey: string
  storage: 'copy' | 'handle' | 'native'
  /** Content URI for a song that stays in the folder the phone already has. */
  nativeUri?: string
  /** Cached cover image. The audio file itself is never rewritten. */
  artworkPath?: string
  hasArt: boolean
  artMime: string | null
  addedAt: number
}

export interface Playlist {
  id: string
  name: string
  trackIds: string[]
  createdAt: number
  updatedAt: number
}

export interface SunoSong {
  id: string
  canonicalUrl: string
  title: string
  author: string
  artworkUrl: string | null
  /** True when Suno didn't return a title and the name is a placeholder. */
  titleIsFallback: boolean
  addedAt: number
}
