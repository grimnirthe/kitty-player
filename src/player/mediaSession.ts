import { assetUrl } from '../lib/assetUrl'

export interface SessionTrack {
  title: string
  artist: string
  album: string
  artworkUrl: string | null
  artworkType: string | null
}

export interface SessionActions {
  play: () => void
  pause: () => void
  next: () => void
  prev: () => void
  seekBy: (delta: number) => void
  seekTo: (time: number) => void
}

function artworkList(info: SessionTrack): MediaImage[] {
  const images: MediaImage[] = []
  if (info.artworkUrl) {
    images.push({
      src: info.artworkUrl,
      sizes: '512x512',
      type: info.artworkType || 'image/jpeg',
    })
  }
  images.push({
    src: new URL(assetUrl('icon-face-512.png'), location.href).href,
    sizes: '512x512',
    type: 'image/png',
  })
  return images
}

export function publishSession(info: SessionTrack | null, playing: boolean): void {
  if (!('mediaSession' in navigator)) return
  const session = navigator.mediaSession
  session.playbackState = playing ? 'playing' : 'paused'
  if (!info) {
    session.metadata = null
    return
  }
  session.metadata = new MediaMetadata({
    title: info.title,
    artist: info.artist || 'Unknown artist',
    album: info.album || 'Kitty Player',
    artwork: artworkList(info),
  })
}

export function publishPosition(current: number, duration: number): void {
  if (!('mediaSession' in navigator) || !Number.isFinite(duration) || duration <= 0) return
  const position = Math.min(Math.max(0, current), duration)
  try {
    navigator.mediaSession.setPositionState({
      duration,
      playbackRate: 1,
      position,
    })
  } catch {
    // Some browsers throw if the element has not produced a duration yet.
  }
}

export function bindSessionActions(get: () => SessionActions): () => void {
  if (!('mediaSession' in navigator)) return () => {}
  const session = navigator.mediaSession
  const bind = (name: MediaSessionAction, run: (details: MediaSessionActionDetails) => void) => {
    try {
      session.setActionHandler(name, run)
    } catch {
      // This action isn't supported here.
    }
  }
  bind('play', () => get().play())
  bind('pause', () => get().pause())
  bind('stop', () => get().pause())
  bind('nexttrack', () => get().next())
  bind('previoustrack', () => get().prev())
  bind('seekbackward', (details) => get().seekBy(-(details.seekOffset || 10)))
  bind('seekforward', (details) => get().seekBy(details.seekOffset || 10))
  bind('seekto', (details) => {
    if (typeof details.seekTime === 'number') get().seekTo(details.seekTime)
  })
  return () => {
    for (const name of [
      'play',
      'pause',
      'stop',
      'nexttrack',
      'previoustrack',
      'seekbackward',
      'seekforward',
      'seekto',
    ] as const) {
      try {
        session.setActionHandler(name, null)
      } catch {
        // Ignore unsupported actions on the way out.
      }
    }
  }
}
