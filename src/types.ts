export interface Track {
  id: string
  title: string
  artist: string
  album: string
  albumArtist: string
  trackNo: number | null
  year: string
  /** Display-only genre tag. The audio file is never rewritten. */
  genre?: string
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
