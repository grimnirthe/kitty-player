import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core'

export interface NativeFile {
  uri: string
  name: string
  size: number
  title: string
  artist: string
  album: string
  durationMs: number
  artworkPath: string
}

export interface NativeQueueTrack {
  id: string
  uri: string
  title: string
  artist: string
  album: string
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
  setQueue(options: {
    tracks: NativeQueueTrack[]
    index: number
    positionMs: number
    play: boolean
  }): Promise<void>
  play(): Promise<void>
  pause(): Promise<void>
  next(): Promise<void>
  previous(): Promise<void>
  seek(options: { positionMs: number }): Promise<void>
  setVolume(options: { volume: number }): Promise<void>
  setRepeat(options: { mode: 'off' | 'one' | 'all' }): Promise<void>
  stop(): Promise<void>
  addListener(eventName: 'state', listener: (event: NativeState) => void): Promise<PluginListenerHandle>
}

const Kitty = registerPlugin<KittyPlaybackPlugin>('KittyPlayback')

export function isKittyNative(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android'
}

export function nativeArtworkUrl(path: string | undefined): string | null {
  if (!path) return null
  return Capacitor.convertFileSrc(path)
}

export const nativePlayback = {
  pickFolder: () => Kitty.pickFolder(),
  setQueue: (options: Parameters<KittyPlaybackPlugin['setQueue']>[0]) => Kitty.setQueue(options),
  play: () => Kitty.play(),
  pause: () => Kitty.pause(),
  next: () => Kitty.next(),
  previous: () => Kitty.previous(),
  seek: (positionMs: number) => Kitty.seek({ positionMs }),
  setVolume: (volume: number) => Kitty.setVolume({ volume }),
  setRepeat: (mode: 'off' | 'one' | 'all') => Kitty.setRepeat({ mode }),
  stop: () => Kitty.stop(),
  onState: (listener: (event: NativeState) => void) => Kitty.addListener('state', listener),
}
