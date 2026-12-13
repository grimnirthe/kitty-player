import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { RepeatMode } from '../player/queue'
import type { Playlist, SunoSong, Track } from '../types'

interface KittyDB extends DBSchema {
  tracks: { key: string; value: Track }
  audio: { key: string; value: Blob }
  handles: { key: string; value: FileSystemFileHandle }
  art: { key: string; value: Blob }
  playlists: { key: string; value: Playlist }
  suno: { key: string; value: SunoSong }
  kv: { key: string; value: unknown }
}

export interface SavedPlayer {
  queueIds: string[]
  index: number
  shuffle: boolean
  repeat: RepeatMode
  volume: number
  position: number
  shuffleSnapshot: string[] | null
}

const artUrls = new Map<string, string>()
const memory = {
  tracks: new Map<string, Track>(),
  audio: new Map<string, Blob>(),
  handles: new Map<string, FileSystemFileHandle>(),
  art: new Map<string, Blob>(),
  playlists: new Map<string, Playlist>(),
  suno: new Map<string, SunoSong>(),
  kv: new Map<string, unknown>(),
}

let database: IDBPDatabase<KittyDB> | null = null
let memoryOnly = false

export function isMemoryOnly(): boolean {
  return memoryOnly
}

export async function initDb(): Promise<void> {
  try {
    database = await openDB<KittyDB>('kitty-player', 1, {
      upgrade(db) {
        db.createObjectStore('tracks', { keyPath: 'id' })
        db.createObjectStore('audio')
        db.createObjectStore('handles')
        db.createObjectStore('art')
        db.createObjectStore('playlists', { keyPath: 'id' })
        db.createObjectStore('suno', { keyPath: 'id' })
        db.createObjectStore('kv')
      },
    })
    memoryOnly = false
  } catch {
    database = null
    memoryOnly = true
  }
}

export async function listTracks(): Promise<Track[]> {
  if (!database) return [...memory.tracks.values()]
  return database.getAll('tracks')
}

export async function putTrackBundle(
  track: Track,
  audio: Blob | null,
  handle: FileSystemFileHandle | null,
  art: Blob | null,
): Promise<void> {
  if (!database) {
    memory.tracks.set(track.id, track)
    if (audio) memory.audio.set(track.id, audio)
    else memory.audio.delete(track.id)
    if (handle) memory.handles.set(track.id, handle)
    else memory.handles.delete(track.id)
    if (art) memory.art.set(track.id, art)
    else memory.art.delete(track.id)
    return
  }
  const tx = database.transaction(['tracks', 'audio', 'handles', 'art'], 'readwrite')
  await Promise.all([
    tx.objectStore('tracks').put(track),
    audio ? tx.objectStore('audio').put(audio, track.id) : tx.objectStore('audio').delete(track.id),
    handle
      ? tx.objectStore('handles').put(handle, track.id)
      : tx.objectStore('handles').delete(track.id),
    art ? tx.objectStore('art').put(art, track.id) : tx.objectStore('art').delete(track.id),
    tx.done,
  ])
}

export async function updateTrack(track: Track): Promise<void> {
  if (!database) {
    memory.tracks.set(track.id, track)
    return
  }
  await database.put('tracks', track)
}

export async function deleteTrackBundle(id: string): Promise<void> {
  forgetArtUrl(id)
  if (!database) {
    memory.tracks.delete(id)
    memory.audio.delete(id)
    memory.handles.delete(id)
    memory.art.delete(id)
    return
  }
  const tx = database.transaction(['tracks', 'audio', 'handles', 'art'], 'readwrite')
  await Promise.all([
    tx.objectStore('tracks').delete(id),
    tx.objectStore('audio').delete(id),
    tx.objectStore('handles').delete(id),
    tx.objectStore('art').delete(id),
    tx.done,
  ])
}

export async function getAudioBlob(id: string): Promise<Blob | undefined> {
  if (!database) return memory.audio.get(id)
  return database.get('audio', id)
}

export async function getHandle(id: string): Promise<FileSystemFileHandle | undefined> {
  if (!database) return memory.handles.get(id)
  return database.get('handles', id)
}

export async function getArtBlob(id: string): Promise<Blob | undefined> {
  if (!database) return memory.art.get(id)
  return database.get('art', id)
}

export function cachedArtUrl(id: string): string | null {
  return artUrls.get(id) ?? null
}

export function rememberArtUrl(id: string, url: string): void {
  const prev = artUrls.get(id)
  if (prev && prev !== url) URL.revokeObjectURL(prev)
  artUrls.set(id, url)
}

export function forgetArtUrl(id: string): void {
  const prev = artUrls.get(id)
  if (prev) URL.revokeObjectURL(prev)
  artUrls.delete(id)
}

export async function loadPlayable(track: Track): Promise<Blob | null> {
  if (track.storage === 'copy') return (await getAudioBlob(track.id)) ?? null
  const handle = await getHandle(track.id)
  if (!handle) return null
  try {
    return await handle.getFile()
  } catch {
    return null
  }
}

export async function anyHandleNeedsGrant(ids: string[]): Promise<boolean> {
  for (const id of ids) {
    const handle = await getHandle(id)
    if (!handle) return true
    try {
      if (!handle.queryPermission) return true
      const perm = await handle.queryPermission({ mode: 'read' })
      if (perm !== 'granted') return true
    } catch {
      return true
    }
  }
  return false
}

export async function regrantHandles(ids: string[]): Promise<boolean> {
  for (const id of ids) {
    const handle = await getHandle(id)
    if (!handle?.requestPermission) return false
    try {
      const perm = await handle.requestPermission({ mode: 'read' })
      if (perm !== 'granted') return false
    } catch {
      return false
    }
  }
  return true
}

export async function listPlaylists(): Promise<Playlist[]> {
  if (!database) return [...memory.playlists.values()]
  return database.getAll('playlists')
}

export async function putPlaylist(playlist: Playlist): Promise<void> {
  if (!database) {
    memory.playlists.set(playlist.id, playlist)
    return
  }
  await database.put('playlists', playlist)
}

export async function deletePlaylist(id: string): Promise<void> {
  if (!database) {
    memory.playlists.delete(id)
    return
  }
  await database.delete('playlists', id)
}

export async function listSuno(): Promise<SunoSong[]> {
  if (!database) return [...memory.suno.values()]
  return database.getAll('suno')
}

export async function putSuno(song: SunoSong): Promise<void> {
  if (!database) {
    memory.suno.set(song.id, song)
    return
  }
  await database.put('suno', song)
}

export async function deleteSuno(id: string): Promise<void> {
  if (!database) {
    memory.suno.delete(id)
    return
  }
  await database.delete('suno', id)
}

export async function readPlayer(): Promise<SavedPlayer | null> {
  const value = database ? await database.get('kv', 'player') : memory.kv.get('player')
  if (!value || typeof value !== 'object') return null
  return value as SavedPlayer
}

export async function writePlayer(value: SavedPlayer): Promise<void> {
  if (!database) {
    memory.kv.set('player', value)
    return
  }
  await database.put('kv', value, 'player')
}
