import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core'

export interface NativeFile {
  uri: string
  name: string
  size: number
  title: string
  artist: string
  album: string
  genre?: string
  durationMs: number
  artworkPath: string
  folder?: string
}

export interface NativeQueueTrack {
  id: string
  uri: string
  title: string
  artist: string
  album: string
  fileName?: string
  durationMs?: number
  artworkPath?: string
}

export interface NativeState {
  playing: boolean
  ended: boolean
  index: number
  positionMs: number
  durationMs: number
  mediaId: string
}

interface KittyPlaybackPlugin {
  pickFolder(): Promise<{ cancelled?: boolean; tracks?: NativeFile[] }>
  pickAlbumFolders(): Promise<{ cancelled?: boolean; tracks?: NativeFile[] }>
  setQueue(options: {
    tracks: NativeQueueTrack[]
    index: number
    positionMs: number
    play: boolean
    userSeek?: boolean
    reason?: string
  }): Promise<void>
  play(): Promise<void>
  pause(options?: { reason?: string }): Promise<void>
  next(): Promise<void>
  previous(): Promise<void>
  seek(options: { positionMs: number }): Promise<void>
  setVolume(options: { volume: number }): Promise<void>
  setRepeat(options: { mode: 'off' | 'one' | 'all' }): Promise<void>
  stop(options?: { reason?: string }): Promise<void>
  playerAlive(): Promise<{ alive?: boolean }>
  debugLog(options: { line: string }): Promise<void>
  copyDebugLog(): Promise<{ text?: string }>
  lastCrash(): Promise<{ text?: string }>
  ensureCover(options: { uri: string; key: string }): Promise<{ artworkPath?: string }>
  addListener(eventName: 'state', listener: (event: NativeState) => void): Promise<PluginListenerHandle>
}

const Kitty = registerPlugin<KittyPlaybackPlugin>('KittyPlayback')

let coverQueue: Promise<unknown> = Promise.resolve()

export function isKittyNative(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android'
}

export function nativeArtworkUrl(path: string | undefined): string | null {
  if (!path) return null
  return Capacitor.convertFileSrc(path)
}

function caller(name: string): string {
  const stack = new Error(name).stack ?? name
  return stack.split('\n').slice(0, 6).join(' | ')
}

export const nativePlayback = {
  pickFolder: () => Kitty.pickFolder(),
  pickAlbumFolders: () => Kitty.pickAlbumFolders(),
  setQueue: (options: Parameters<KittyPlaybackPlugin['setQueue']>[0]) => {
    const reason = options.reason ?? caller('setQueue')
    void Kitty.debugLog({ line: `js setQueue ${reason}` }).catch(() => {})
    return Kitty.setQueue({ ...options, reason })
  },
  play: () => Kitty.play(),
  pause: (reason?: string) => {
    const line = reason ?? caller('pause')
    void Kitty.debugLog({ line: `js pause ${line}` }).catch(() => {})
    return Kitty.pause({ reason: line })
  },
  next: () => Kitty.next(),
  previous: () => Kitty.previous(),
  seek: (positionMs: number) => Kitty.seek({ positionMs }),
  setVolume: (volume: number) => Kitty.setVolume({ volume }),
  setRepeat: (mode: 'off' | 'one' | 'all') => Kitty.setRepeat({ mode }),
  stop: (reason?: string) => {
    const line = reason ?? caller('stop')
    void Kitty.debugLog({ line: `js stop ${line}` }).catch(() => {})
    return Kitty.stop({ reason: line })
  },
  playerAlive: async () => {
    const result = await Kitty.playerAlive()
    return Boolean(result.alive)
  },
  copyDebugLog: async () => (await Kitty.copyDebugLog()).text ?? '',
  lastCrash: async () => (await Kitty.lastCrash()).text ?? '',
  ensureCover: (uri: string, key: string) => {
    const job = coverQueue.then(() => Kitty.ensureCover({ uri, key }))
    coverQueue = job.then(() => undefined, () => undefined)
    return job.then((result) => result.artworkPath ?? '')
  },
  onState: (listener: (event: NativeState) => void) => Kitty.addListener('state', listener),
}
