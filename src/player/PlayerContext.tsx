import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import {
  cachedArtUrl,
  copyTrackArt,
  deletePlaylist,
  deleteTrackBundle,
  getArtBlob,
  initDb,
  isMemoryOnly,
  listPlaylists,
  listTracks,
  loadPlayable,
  putPlaylist,
  putTrackBundle,
  readPlayer,
  replaceAudioWithCopy,
  rememberArtUrl,
  updateTrack,
  writePlayer,
  type SavedPlayer,
} from '../db/db'
import { isAudioFileName, titleFromFileName } from '../lib/audioKind'
import { isKittyNative, nativeArtworkUrl, nativePlayback, type NativeFile, type NativeQueueTrack } from '../native/playback'
import { sortPlaylistTracks, uniquePlaylistName } from '../lib/playlistFolders'
import { applyBorrow, planBorrow } from '../lib/borrow'
import { readMetadataFile } from '../lib/metadata'
import { prefersAppCopies } from '../lib/pickers'
import { matchLinkedTrack } from '../lib/relink'
import { probeDuration, shrinkImage } from '../lib/probe'
import { PlaybackEngine } from './engine'
import { bindSessionActions, publishPosition, publishSession } from './mediaSession'
import {
  applyShuffle,
  aheadIndexes,
  autoAdvance,
  cycleRepeat,
  emptyQueue,
  moveItem,
  moveQueueItem,
  removeIdEverywhere,
  trackStuckAtEnd,
  removeQueueAt,
  skipNext,
  skipPrev,
  type QueueModel,
  type RepeatMode,
} from './queue'
import type { Playlist, Track } from '../types'

export interface LocalIngestItem {
  file: File
  handle?: FileSystemFileHandle
}

interface PlayerContextValue {
  ready: boolean
  memoryOnly: boolean
  persisted: boolean | null
  storageBytes: number | null
  tracks: Track[]
  playlists: Playlist[]
  queue: QueueModel
  status: 'idle' | 'playing' | 'paused'
  currentTime: number
  duration: number
  volume: number
  needsTap: boolean
  needsGrant: boolean
  visualizer: boolean
  importing: { current: number; total: number } | null
  toast: string | null
  storageNote: string
  libraryBytes: number
  linkedCount: number
  currentTrack: Track | null
  dismissToast: () => void
  addLocal: (items: LocalIngestItem[]) => Promise<void>
  importDeviceFolder: () => Promise<void>
  removeTrack: (id: string) => Promise<void>
  updateTrackDetails: (id: string, patch: Pick<Track, 'title' | 'artist' | 'album'>) => Promise<void>
  playTrack: (id: string, queueIds?: string[]) => Promise<void>
  toggle: () => Promise<void>
  next: () => void
  prev: () => void
  seek: (seconds: number) => void
  setVolume: (volume: number) => void
  toggleShuffle: () => void
  cycleRepeatMode: () => void
  moveQueue: (from: number, to: number) => void
  removeFromQueue: (index: number) => void
  clearQueue: () => void
  enqueue: (id: string) => void
  playNext: (id: string) => void
  createPlaylist: (name: string) => Promise<string | null>
  renamePlaylist: (id: string, name: string) => Promise<void>
  deletePlaylistById: (id: string) => Promise<void>
  addToPlaylist: (playlistId: string, trackIds: string[]) => Promise<void>
  buildPlaylistsFromFolders: (
    groups: { name: string; nativeFiles: NativeFile[]; trackIds: string[] }[],
    targetPlaylistId: string | null,
  ) => Promise<void>
  removeFromPlaylist: (playlistId: string, index: number) => Promise<void>
  movePlaylistTrack: (playlistId: string, from: number, to: number) => Promise<void>
  reimportFiles: (files: File[]) => Promise<void>
  setVisualizer: (on: boolean) => void
  sampleVisualizer: () => number[] | null
  noteArtwork: (id: string) => void
  artUrlFor: (id: string) => Promise<string | null>
}

const PlayerContext = createContext<PlayerContextValue | null>(null)

export function usePlayer(): PlayerContextValue {
  const value = useContext(PlayerContext)
  if (!value) throw new Error('Player is not ready')
  return value
}

function storageSentence(tracks: Track[], memoryOnly: boolean): string {
  if (tracks.some((track) => track.storage === 'native')) {
    return 'Songs stay in the folder you picked. The files are not changed.'
  }
  if (memoryOnly) return 'This browser blocked saved storage. Songs last until you close the tab.'
  const copies = tracks.some((track) => track.storage === 'copy')
  const links = tracks.some((track) => track.storage === 'handle')
  if (copies && links) return 'Some songs are in app storage. Linked ones still make Chrome ask.'
  if (links) return 'These songs are still linked to files. Re-import them into app storage.'
  if (copies) return 'Copies are saved in app storage.'
  return 'Nothing saved yet.'
}

async function fillBorrowedTags(list: Track[]): Promise<Track[]> {
  const plans = planBorrow(list)
  if (plans.length === 0) return list
  const byId = new Map(list.map((track) => [track.id, track]))
  const next = new Map(byId)
  for (const plan of plans) {
    const track = byId.get(plan.id)
    const donor = byId.get(plan.donorId)
    if (!track || !donor) continue
    const filled = applyBorrow(track, donor)
    await updateTrack(filled)
    if (donor.hasArt) await copyTrackArt(donor.id, track.id)
    next.set(track.id, filled)
  }
  return list.map((track) => next.get(track.id) ?? track)
}

export function PlayerProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false)
  const [memoryOnly, setMemoryOnly] = useState(false)
  const [persisted, setPersisted] = useState<boolean | null>(null)
  const [storageBytes, setStorageBytes] = useState<number | null>(null)
  const [tracks, setTracks] = useState<Track[]>([])
  const [playlists, setPlaylists] = useState<Playlist[]>([])
  const [queue, setQueue] = useState<QueueModel>(emptyQueue())
  const [status, setStatus] = useState<'idle' | 'playing' | 'paused'>('idle')
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [volume, setVolumeState] = useState(1)
  const [needsTap, setNeedsTap] = useState(false)
  const [needsGrant, setNeedsGrant] = useState(false)
  const [visualizer, setVisualizerOn] = useState(false)
  const [importing, setImporting] = useState<{ current: number; total: number } | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const [artStamp, setArtStamp] = useState(0)

  const tracksRef = useRef(tracks)
  const queueRef = useRef(queue)
  const playlistsRef = useRef(playlists)
  const statusRef = useRef(status)
  const volumeRef = useRef(volume)
  const snapshotRef = useRef<string[] | null>(null)
  const positionRef = useRef(0)
  const engineRef = useRef<PlaybackEngine | null>(null)
  const urls = useRef(new Map<string, string>())
  const loadedId = useRef<string | null>(null)
  const notedArt = useRef(new Set<string>())
  const skippedCovers = useRef(new Set<string>())
  const failStreak = useRef(0)
  const resumeRef = useRef<{ id: string; position: number } | null>(null)
  const toastTimer = useRef(0)
  const persistTimer = useRef(0)
  const lastPosPublish = useRef(0)
  const endedRef = useRef<() => void>(() => {})
  const errorRef = useRef<() => void>(() => {})
  const stallRef = useRef<() => void>(() => {})
  const timeRef = useRef<(current: number, length: number) => void>(() => {})
  const handedFrom = useRef<string | null>(null)
  const holdRef = useRef(false)
  const vizRef = useRef(false)
  const warming = useRef(false)
  const startGen = useRef(0)
  const actionsRef = useRef({
    play: () => {},
    pause: () => {},
    next: () => {},
    prev: () => {},
    seekBy: (_delta: number) => {},
    seekTo: (_time: number) => {},
  })

  tracksRef.current = tracks
  queueRef.current = queue
  playlistsRef.current = playlists
  statusRef.current = status
  volumeRef.current = volume

  const flash = (message: string) => {
    setToast(message)
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(null), 4600)
  }

  const schedulePersist = () => {
    window.clearTimeout(persistTimer.current)
    persistTimer.current = window.setTimeout(() => {
      const current = queueRef.current
      const payload: SavedPlayer = {
        queueIds: current.ids,
        index: current.index,
        shuffle: current.shuffle,
        repeat: current.repeat,
        volume: volumeRef.current,
        position: positionRef.current,
        shuffleSnapshot: snapshotRef.current,
      }
      void writePlayer(payload)
    }, 180)
  }

  const commitQueue = (next: QueueModel, snapshot = snapshotRef.current) => {
    queueRef.current = next
    snapshotRef.current = snapshot
    setQueue(next)
    schedulePersist()
  }

  const remember = (id: string, blob: Blob, replace = false) => {
    const existing = urls.current.get(id)
    if (existing && !replace) return existing
    if (existing) URL.revokeObjectURL(existing)
    const url = URL.createObjectURL(blob)
    urls.current.set(id, url)
    return url
  }

  const markPlaying = (id: string) => {
    loadedId.current = id
    failStreak.current = 0
    setNeedsTap(false)
    setStatus('playing')
    statusRef.current = 'playing'
  }

  const announce = (id: string, playing: boolean) => {
    if (isKittyNative()) return
    const track = tracksRef.current.find((item) => item.id === id)
    if (!track) {
      publishSession(null, playing)
      return
    }
    publishSession(
      {
        title: track.title,
        artist: track.artist,
        album: track.album,
        artworkUrl: cachedArtUrl(track.id),
        artworkType: track.artMime,
      },
      playing,
    )
  }

  const warmAhead = async (ids: string[], index: number) => {
    if (warming.current) return
    warming.current = true
    try {
      const ahead = aheadIndexes({ ...queueRef.current, ids, index }, 2)
      const engine = engineRef.current
      if (ahead.length === 0) {
        engine?.prime(null)
        return
      }
      for (const nextIndex of ahead) {
        const id = ids[nextIndex]
        if (!id || urls.current.has(id)) continue
        const track = tracksRef.current.find((item) => item.id === id)
        if (!track) continue
        const blob = await loadPlayable(track)
        if (!blob) continue
        const url = remember(id, blob)
        if (nextIndex === ahead[0]) engine?.prime(id, url)
      }
      const keep = new Set<string>([ids[index], ...ahead.map((item) => ids[item])].filter((id): id is string => Boolean(id)))
      for (const [id, url] of urls.current) {
        if (keep.has(id)) continue
        URL.revokeObjectURL(url)
        urls.current.delete(id)
      }
    } finally {
      warming.current = false
    }
  }

  const nativeQueue = (ids: string[]): NativeQueueTrack[] => {
    const items: NativeQueueTrack[] = []
    for (const id of ids) {
      const track = tracksRef.current.find((item) => item.id === id)
      if (!track?.nativeUri) continue
      items.push({
        id: track.id,
        uri: track.nativeUri,
        title: track.title.trim() || titleFromFileName(track.fileName).title,
        artist: track.artist,
        album: track.album,
        fileName: track.fileName,
        durationMs: track.duration && track.duration > 0 ? Math.round(track.duration * 1000) : 0,
        artworkPath: track.artworkPath,
      })
    }
    return items
  }

  const pushNative = (ids: string[], index: number, play: boolean, positionMs = 0) => {
    const tracks = nativeQueue(ids)
    if (tracks.length === 0) return
    const safeIndex = Math.min(Math.max(0, index), tracks.length - 1)
    void nativePlayback.setQueue({ tracks, index: safeIndex, positionMs, play }).catch(() => {
      setNeedsTap(true)
    })
    const id = tracks[safeIndex]?.id
    if (id) {
      loadedId.current = id
      if (play) markPlaying(id)
    }
  }

  const startAt = async (ids: string[], index: number, replaceUrl = false) => {
    const id = ids[index]
    const track = tracksRef.current.find((item) => item.id === id)
    if (isKittyNative()) {
      if (!track?.nativeUri) {
        flash('That song is not in the folder you picked.')
        return
      }
      const resume = resumeRef.current
      const positionMs = resume && resume.id === id && resume.position > 1 ? Math.round(resume.position * 1000) : 0
      resumeRef.current = null
      holdRef.current = false
      pushNative(ids, index, true, positionMs)
      void nativePlayback.setRepeat(queueRef.current.repeat)
      return
    }
    const engine = engineRef.current
    if (!track || !engine) return
    if (!replaceUrl && loadedId.current === id && engine.isPlaying()) {
      void warmAhead(ids, index)
      return
    }
    const generation = ++startGen.current
    const blob = await loadPlayable(track)
    if (generation !== startGen.current) return
    if (!blob) {
      if (track.storage === 'handle') setNeedsGrant(true)
      flash(
        track.storage === 'handle'
          ? 'That song is still linked. Re-import it into app storage so Chrome stops asking.'
          : 'That copy is missing. Add the song again.',
      )
      return
    }
    try {
      await engine.playUrl(remember(id, blob, replaceUrl))
      if (generation !== startGen.current) return
      markPlaying(id)
      announce(id, true)
      const resume = resumeRef.current
      if (resume && resume.id === id && resume.position > 1) {
        engine.seek(resume.position)
        setCurrentTime(resume.position)
        resumeRef.current = null
      }
      await warmAhead(ids, index)
    } catch {
      if (generation !== startGen.current) return
      setNeedsTap(true)
      setStatus('paused')
      statusRef.current = 'paused'
    }
  }

  const beginTrack = (ids: string[], index: number) => {
    const id = ids[index]
    const engine = engineRef.current
    const cached = id ? urls.current.get(id) : undefined
    if (engine && cached) {
      loadedId.current = id
      holdRef.current = false
      void engine.playUrl(cached).catch(() => {
        setNeedsTap(true)
        setStatus('paused')
        statusRef.current = 'paused'
      })
      markPlaying(id)
      announce(id, true)
      void warmAhead(ids, index)
      return true
    }
    void startAt(ids, index)
    return false
  }

  endedRef.current = () => {
    const current = queueRef.current
    const fromId = current.ids[current.index] ?? null
    if (fromId && handedFrom.current === fromId) return
    const step = autoAdvance(current)
    const engine = engineRef.current
    if (step === 'replay') {
      handedFrom.current = null
      holdRef.current = false
      void engine?.replay().catch(() => setNeedsTap(true))
      setCurrentTime(0)
      if (fromId) {
        markPlaying(fromId)
        announce(fromId, true)
      }
      return
    }
    if (step === 'stop') {
      handedFrom.current = null
      setStatus('paused')
      statusRef.current = 'paused'
      engine?.prime(null)
      if (fromId) announce(fromId, false)
      return
    }
    handedFrom.current = fromId
    beginTrack(current.ids, step.index)
    commitQueue({ ...current, index: step.index })
  }

  stallRef.current = () => {
    if (holdRef.current) return
    const engine = engineRef.current
    if (!engine) return
    if (engine.hasEnded() || trackStuckAtEnd(engine.currentTime(), engine.duration(), engine.hasEnded())) {
      endedRef.current()
    }
  }

  errorRef.current = () => {
    failStreak.current += 1
    flash('This phone could not play that file.')
    if (failStreak.current > 3) {
      setStatus('paused')
      return
    }
    const current = queueRef.current
    const index = skipNext({ ...current, repeat: current.repeat === 'one' ? 'all' : current.repeat })
    if (index == null) {
      setStatus('paused')
      return
    }
    commitQueue({ ...current, index })
    void startAt(current.ids, index)
  }

  timeRef.current = (current, length) => {
    positionRef.current = current
    setCurrentTime(current)
    setDuration(length)
    const now = performance.now()
    if (now - lastPosPublish.current > 1000) {
      lastPosPublish.current = now
      publishPosition(current, length)
      schedulePersist()
    }
    const queueNow = queueRef.current
    const playingId = queueNow.ids[queueNow.index]
    if (
      handedFrom.current &&
      handedFrom.current !== playingId &&
      current > 0.25 &&
      !trackStuckAtEnd(current, length, false)
    ) {
      handedFrom.current = null
    }
    const missing = aheadIndexes(queueNow, 2).some((item) => !urls.current.has(queueNow.ids[item] ?? ''))
    if (missing) void warmAhead(queueNow.ids, queueNow.index)
    if (holdRef.current || statusRef.current !== 'playing') return
    if (document.visibilityState === 'hidden' && trackStuckAtEnd(current, length, false)) endedRef.current()
  }

  useEffect(() => {
    if (isKittyNative()) return
    const host = document.getElementById('audio-host')
    if (!host) return
    const engine = new PlaybackEngine(host, {
      onEnded: () => endedRef.current(),
      onTime: (current, length) => timeRef.current(current, length),
      onPlaying: () => {
        statusRef.current = 'playing'
        setStatus('playing')
      },
      onPaused: () => {
        if (statusRef.current === 'idle') return
        const live = engineRef.current
        if (live?.isPlaying()) return
        if (holdRef.current) {
          statusRef.current = 'paused'
          setStatus('paused')
          return
        }
        if (live && (live.hasEnded() || trackStuckAtEnd(live.currentTime(), live.duration(), live.hasEnded()))) {
          endedRef.current()
          return
        }
        statusRef.current = 'paused'
        setStatus('paused')
      },
      onError: () => errorRef.current(),
      onStall: () => stallRef.current(),
    })
    engine.setVolume(volumeRef.current)
    engineRef.current = engine
    const onVisible = () => {
      const live = engineRef.current
      if (!live) return
      if (document.visibilityState === 'hidden') {
        live.releaseWebAudio()
        return
      }
      if (vizRef.current) live.setVisualizer(true)
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      engine.dispose()
      engineRef.current = null
    }
  }, [])

  useEffect(() => {
    if (isKittyNative()) return
    return bindSessionActions(() => actionsRef.current)
  }, [])

  useEffect(() => {
    if (!isKittyNative()) return
    let gone = false
    const pending = nativePlayback.onState((event) => {
      if (gone) return
      const current = queueRef.current
      let index = event.index
      if (event.mediaId) {
        const found = current.ids.indexOf(event.mediaId)
        if (found >= 0) index = found
      }
      if (event.playing) holdRef.current = false
      const playing = event.playing && !event.ended
      statusRef.current = playing ? 'playing' : 'paused'
      setStatus(playing ? 'playing' : 'paused')
      if (event.positionMs >= 0) {
        const seconds = event.positionMs / 1000
        positionRef.current = seconds
        setCurrentTime(seconds)
      }
      if (event.durationMs > 0) setDuration(event.durationMs / 1000)
      if (index !== current.index && index >= 0 && index < current.ids.length) {
        commitQueue({ ...current, index })
      }
      const id = current.ids[index] ?? event.mediaId
      if (id) loadedId.current = id
    })
    return () => {
      gone = true
      void pending.then((handle) => handle.remove())
    }
  }, [])

  useEffect(() => {
    let cancel = false
    void (async () => {
      await initDb()
      const [trackList, playlistList, saved] = await Promise.all([
        listTracks(),
        listPlaylists(),
        readPlayer(),
      ])
      if (cancel) return
      const filled = await fillBorrowedTags(trackList)
      if (cancel) return
      filled.sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }))
      setTracks(filled)
      tracksRef.current = filled
      setPlaylists(playlistList.sort((a, b) => a.name.localeCompare(b.name)))
      const live = new Set(trackList.map((track) => track.id))
      if (saved) {
        const ids = saved.queueIds.filter((id) => live.has(id))
        const index = ids.length === 0 ? 0 : Math.min(Math.max(0, saved.index), ids.length - 1)
        const repeat: RepeatMode = saved.repeat === 'all' || saved.repeat === 'one' ? saved.repeat : 'off'
        const model: QueueModel = {
          ids,
          index,
          shuffle: Boolean(saved.shuffle),
          repeat,
        }
        queueRef.current = model
        setQueue(model)
        snapshotRef.current = saved.shuffleSnapshot
        const nextVolume = Number.isFinite(saved.volume) ? Math.min(1, Math.max(0, saved.volume)) : 1
        volumeRef.current = nextVolume
        setVolumeState(nextVolume)
        engineRef.current?.setVolume(nextVolume)
        if (ids[index] && saved.position > 1) {
          resumeRef.current = { id: ids[index], position: saved.position }
        }
      }
      if (trackList.some((track) => track.storage === 'handle')) setNeedsGrant(true)
      try {
        const estimate = await navigator.storage?.estimate?.()
        if (!cancel && estimate?.usage != null) setStorageBytes(estimate.usage)
        if (!cancel && navigator.storage?.persisted) setPersisted(await navigator.storage.persisted())
      } catch {
        // Storage estimates are optional.
      }
      if (!cancel) {
        setMemoryOnly(isMemoryOnly())
        setReady(true)
      }
    })()
    return () => {
      cancel = true
    }
  }, [])

  const currentTrack = tracks.find((track) => track.id === queue.ids[queue.index]) ?? null

  useEffect(() => {
    if (isKittyNative()) return
    if (!currentTrack) {
      publishSession(null, false)
      document.title = 'PAW Player'
      return
    }
    document.title = `${currentTrack.title} — PAW Player`
    publishSession(
      {
        title: currentTrack.title,
        artist: currentTrack.artist,
        album: currentTrack.album,
        artworkUrl: cachedArtUrl(currentTrack.id),
        artworkType: currentTrack.artMime,
      },
      status === 'playing',
    )
  }, [currentTrack, status, artStamp])

  const playIds = async (ids: string[], startId: string) => {
    if (ids.length === 0) return
    let index = Math.max(0, ids.indexOf(startId))
    let nextIds = ids.slice()
    let snapshot = snapshotRef.current
    if (queueRef.current.shuffle) {
      const shuffled = applyShuffle(nextIds, index, true, null)
      nextIds = shuffled.ids
      index = shuffled.index
      snapshot = shuffled.snapshot
    }
    commitQueue(
      { ids: nextIds, index, shuffle: queueRef.current.shuffle, repeat: queueRef.current.repeat },
      snapshot,
    )
    await startAt(nextIds, index)
  }

  const toggle = async () => {
    const current = queueRef.current
    if (isKittyNative()) {
      if (current.ids.length === 0) return
      if (statusRef.current === 'playing') {
        holdRef.current = true
        setStatus('paused')
        statusRef.current = 'paused'
        await nativePlayback.pause()
        return
      }
      holdRef.current = false
      if (!loadedId.current) {
        await startAt(current.ids, current.index)
        return
      }
      setStatus('playing')
      statusRef.current = 'playing'
      await nativePlayback.play()
      return
    }
    const engine = engineRef.current
    if (!engine || current.ids.length === 0) return
    if (statusRef.current === 'playing') {
      holdRef.current = true
      engine.pause()
      setStatus('paused')
      statusRef.current = 'paused'
      return
    }
    holdRef.current = false
    const id = current.ids[current.index]
    if (loadedId.current !== id || engine.hasEnded()) {
      await startAt(current.ids, current.index)
      return
    }
    try {
      await engine.resume()
      setNeedsTap(false)
      setStatus('playing')
      statusRef.current = 'playing'
    } catch {
      setNeedsTap(true)
    }
  }

  const next = () => {
    if (isKittyNative()) {
      holdRef.current = false
      void nativePlayback.next()
      return
    }
    const current = queueRef.current
    const index = skipNext(current)
    if (index == null) return
    holdRef.current = false
    handedFrom.current = null
    commitQueue({ ...current, index })
    beginTrack(current.ids, index)
  }

  const prev = () => {
    if (isKittyNative()) {
      holdRef.current = false
      void nativePlayback.previous()
      return
    }
    const engine = engineRef.current
    const current = queueRef.current
    const step = skipPrev(current, engine?.currentTime() ?? 0)
    if (step.restart) {
      engine?.seek(0)
      setCurrentTime(0)
      positionRef.current = 0
      if (statusRef.current !== 'playing') void toggle()
      return
    }
    handedFrom.current = null
    commitQueue({ ...current, index: step.index })
    beginTrack(current.ids, step.index)
  }

  actionsRef.current = {
    play: () => {
      holdRef.current = false
      void toggle()
    },
    pause: () => {
      holdRef.current = true
      engineRef.current?.pause()
      setStatus('paused')
      statusRef.current = 'paused'
      const id = queueRef.current.ids[queueRef.current.index]
      if (id) announce(id, false)
    },
    next,
    prev,
    seekBy: (delta) => {
      const engine = engineRef.current
      if (!engine) return
      const target = Math.max(0, engine.currentTime() + delta)
      engine.seek(target)
      setCurrentTime(engine.currentTime())
    },
    seekTo: (time) => {
      engineRef.current?.seek(time)
      setCurrentTime(time)
      positionRef.current = time
    },
  }

  const addLocal = async (items: LocalIngestItem[]) => {
    const audioItems = items.filter((item) => item.file.size > 0)
    if (audioItems.length === 0) {
      flash('No audio files in that pick.')
      return
    }
    let added = 0
    let skipped = 0
    let failed = 0
    const existing = new Set(tracksRef.current.map((track) => track.dedupeKey))
    const created: Track[] = []
    const total = audioItems.length
    for (let i = 0; i < audioItems.length; i += 1) {
      const item = audioItems[i]
      setImporting({ current: i + 1, total })
      await new Promise<void>((resolve) => {
        setTimeout(resolve, 16)
      })
      const key = `${item.file.name}::${item.file.size}`
      if (existing.has(key)) {
        skipped += 1
        continue
      }
      try {
        const tags = await readMetadataFile(item.file)
        const named = titleFromFileName(item.file.name)
        let art: Blob | null = null
        let artMime: string | null = null
        if (tags.art) {
          const shrunk = await shrinkImage(tags.art.bytes, tags.art.mime)
          art = shrunk.blob
          artMime = shrunk.mime
        }
        const duration = tags.duration ?? (await probeDuration(item.file))
        const track: Track = {
          id: crypto.randomUUID(),
          title: tags.title || named.title,
          artist: tags.artist || '',
          album: tags.album || '',
          albumArtist: tags.albumArtist || '',
          trackNo: tags.trackNo ?? named.trackNo,
          year: tags.year || '',
          genre: tags.genre || '',
          duration,
          fileName: item.file.name,
          mime: item.file.type || 'audio/*',
          size: item.file.size,
          dedupeKey: key,
          storage: item.handle && !prefersAppCopies() ? 'handle' : 'copy',
          hasArt: Boolean(art),
          artMime,
          addedAt: Date.now(),
        }
        const link = track.storage === 'handle'
        await putTrackBundle(track, link ? null : item.file, link ? (item.handle ?? null) : null, art)
        existing.add(key)
        created.push(track)
        added += 1
      } catch (error) {
        const name = error instanceof DOMException ? error.name : ''
        if (name === 'QuotaExceededError') {
          flash('This phone is out of room for more copies. Free some space, then try again.')
          break
        }
        failed += 1
      }
    }
    if (created.length) {
      const merged = await fillBorrowedTags([...tracksRef.current, ...created])
      const nextTracks = merged.sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }))
      tracksRef.current = nextTracks
      setTracks(nextTracks)
    }
    setImporting(null)
    if (added && navigator.storage?.persist) {
      try {
        setPersisted(await navigator.storage.persist())
      } catch {
        // Persistence is a hint, not a requirement.
      }
    }
    try {
      const estimate = await navigator.storage?.estimate?.()
      if (estimate?.usage != null) setStorageBytes(estimate.usage)
    } catch {
      // Ignore.
    }
    const parts = [`Added ${added}`]
    if (skipped) parts.push(`${skipped} already saved`)
    if (failed) parts.push(`${failed} could not be read`)
    flash(parts.join(' · '))
  }

  const reimportFiles = async (files: File[]) => {
    const audioFiles = files.filter((file) => file.size > 0 && (isAudioFileName(file.name) || file.type.startsWith('audio/')))
    const linked = tracksRef.current.filter((track) => track.storage === 'handle')
    if (linked.length === 0) {
      flash('Every song is already in app storage.')
      return
    }
    if (audioFiles.length === 0) {
      flash('No audio files in that folder.')
      return
    }
    const claimed = new Set<string>()
    let copied = 0
    setImporting({ current: 0, total: linked.length })
    for (const file of audioFiles) {
      const hit = matchLinkedTrack(file, linked, claimed)
      if (!hit) continue
      const track = linked.find((item) => item.id === hit.id)
      if (!track) continue
      claimed.add(track.id)
      copied += 1
      setImporting({ current: copied, total: linked.length })
      await new Promise<void>((resolve) => {
        setTimeout(resolve, 16)
      })
      const next: Track = { ...track, storage: 'copy', size: file.size }
      await replaceAudioWithCopy(next, file)
      const list = tracksRef.current.map((item) => (item.id === next.id ? next : item))
      tracksRef.current = list
      setTracks(list)
    }
    setImporting(null)
    const left = tracksRef.current.filter((track) => track.storage === 'handle').length
    setNeedsGrant(left > 0)
    try {
      const estimate = await navigator.storage?.estimate?.()
      if (estimate?.usage != null) setStorageBytes(estimate.usage)
    } catch {
      // Ignore.
    }
    if (copied === 0) flash('None of those files matched the linked songs. Pick the folder they came from.')
    else if (left === 0) flash(`Copied ${copied} songs into app storage. Chrome will not ask again.`)
    else flash(`Copied ${copied} songs into app storage. ${left} are still linked.`)
  }

  const importDeviceFolder = async () => {
    if (!isKittyNative()) return
    setImporting({ current: 0, total: 1 })
    let picked: { cancelled?: boolean; tracks?: import('../native/playback').NativeFile[] }
    try {
      picked = await nativePlayback.pickFolder()
    } catch {
      setImporting(null)
      flash('Could not open that folder.')
      return
    }
    if (picked.cancelled || !picked.tracks) {
      setImporting(null)
      return
    }
    const existing = new Set(tracksRef.current.map((track) => track.dedupeKey))
    const created: Track[] = []
    const total = picked.tracks.length
    let added = 0
    for (const file of picked.tracks) {
      added += 1
      setImporting({ current: added, total: Math.max(total, 1) })
      if (!file.uri || existing.has(file.uri)) continue
      const named = titleFromFileName(file.name || 'song')
      const track: Track = {
        id: crypto.randomUUID(),
        title: file.title.trim() || named.title,
        artist: file.artist.trim(),
        album: file.album.trim(),
        albumArtist: '',
        trackNo: named.trackNo,
        year: '',
        genre: file.genre?.trim() || '',
        duration: file.durationMs > 0 ? file.durationMs / 1000 : null,
        fileName: file.name || 'song',
        mime: 'audio/*',
        size: file.size || 0,
        dedupeKey: file.uri,
        storage: 'native',
        nativeUri: file.uri,
        artworkPath: file.artworkPath || undefined,
        hasArt: Boolean(file.artworkPath),
        artMime: file.artworkPath ? 'image/jpeg' : null,
        addedAt: Date.now(),
      }
      await putTrackBundle(track, null, null, null)
      existing.add(file.uri)
      created.push(track)
    }
    if (created.length) {
      const merged = await fillBorrowedTags([...tracksRef.current, ...created])
      const nextTracks = merged.sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }))
      tracksRef.current = nextTracks
      setTracks(nextTracks)
      flash(`Added ${created.length} songs. They stay in that folder.`)
    } else if (total === 0) {
      flash('No audio files in that folder.')
    } else {
      flash('Those songs are already in the library.')
    }
    setImporting(null)
  }

  const removeTrack = async (id: string) => {
    await deleteTrackBundle(id)
    const url = urls.current.get(id)
    if (url) {
      URL.revokeObjectURL(url)
      urls.current.delete(id)
    }
    const nextTracks = tracksRef.current.filter((track) => track.id !== id)
    tracksRef.current = nextTracks
    setTracks(nextTracks)
    const nextPlaylists = playlistsRef.current.map((playlist) =>
      playlist.trackIds.includes(id)
        ? { ...playlist, trackIds: playlist.trackIds.filter((trackId) => trackId !== id), updatedAt: Date.now() }
        : playlist,
    )
    setPlaylists(nextPlaylists)
    await Promise.all(
      nextPlaylists
        .filter((playlist, index) => playlist !== playlistsRef.current[index])
        .map((playlist) => putPlaylist(playlist)),
    )
    const removed = removeIdEverywhere(queueRef.current.ids, queueRef.current.index, id)
    const wasCurrent = removed.removedCurrent && loadedId.current === id
    commitQueue({ ...queueRef.current, ids: removed.ids, index: removed.index })
    if (removed.ids.length === 0) {
      engineRef.current?.pause()
      engineRef.current?.prime(null)
      loadedId.current = null
      setStatus('idle')
      statusRef.current = 'idle'
      return
    }
    if (wasCurrent && statusRef.current === 'playing') void startAt(removed.ids, removed.index)
  }

  const updateTrackDetails = async (id: string, patch: Pick<Track, 'title' | 'artist' | 'album'>) => {
    const track = tracksRef.current.find((item) => item.id === id)
    if (!track) return
    const next = {
      ...track,
      title: patch.title.trim() || track.title,
      artist: patch.artist.trim(),
      album: patch.album.trim(),
    }
    await updateTrack(next)
    const nextTracks = tracksRef.current.map((item) => (item.id === id ? next : item))
    tracksRef.current = nextTracks
    setTracks(nextTracks)
  }

  const value = useMemo<PlayerContextValue>(() => {
    const active = tracks.find((track) => track.id === queue.ids[queue.index]) ?? null
    return {
      ready,
      memoryOnly,
      persisted,
      storageBytes,
      tracks,
      playlists,
      queue,
      status,
      currentTime,
      duration,
      volume,
      needsTap,
      needsGrant,
      visualizer,
      importing,
      toast,
      storageNote: storageSentence(tracks, memoryOnly),
      libraryBytes: tracks.reduce((sum, track) => sum + (track.storage === 'copy' ? track.size : 0), 0),
      linkedCount: tracks.filter((track) => track.storage === 'handle').length,
      currentTrack: active,
      dismissToast: () => setToast(null),
      addLocal,
      importDeviceFolder,
      removeTrack,
      updateTrackDetails,
      playTrack: async (id, queueIds) => {
        const ids = queueIds && queueIds.length > 0 ? queueIds : [id]
        await playIds(ids, id)
      },
      toggle,
      next,
      prev,
      seek: (seconds) => {
        if (isKittyNative()) {
          positionRef.current = seconds
          setCurrentTime(seconds)
          void nativePlayback.seek(Math.round(seconds * 1000))
          return
        }
        engineRef.current?.seek(seconds)
        positionRef.current = seconds
        setCurrentTime(seconds)
        publishPosition(seconds, engineRef.current?.duration() ?? duration)
      },
      setVolume: (level) => {
        const next = Math.min(1, Math.max(0, level))
        volumeRef.current = next
        setVolumeState(next)
        engineRef.current?.setVolume(next)
        if (isKittyNative()) void nativePlayback.setVolume(next)
        schedulePersist()
      },
      toggleShuffle: () => {
        const current = queueRef.current
        const on = !current.shuffle
        const applied = applyShuffle(current.ids, current.index, on, snapshotRef.current)
        commitQueue({ ...current, ids: applied.ids, index: applied.index, shuffle: on }, applied.snapshot)
        if (isKittyNative()) pushNative(applied.ids, applied.index, statusRef.current === 'playing', Math.round(positionRef.current * 1000))
        else if (statusRef.current === 'playing') void warmAhead(applied.ids, applied.index)
      },
      cycleRepeatMode: () => {
        const current = queueRef.current
        const repeat = cycleRepeat(current.repeat)
        commitQueue({ ...current, repeat })
        if (isKittyNative()) void nativePlayback.setRepeat(repeat)
        else if (statusRef.current === 'playing') void warmAhead(current.ids, current.index)
      },
      moveQueue: (from, to) => {
        const current = queueRef.current
        const moved = moveQueueItem(current.ids, current.index, from, to)
        commitQueue({ ...current, ids: moved.ids, index: moved.index })
        if (isKittyNative()) pushNative(moved.ids, moved.index, statusRef.current === 'playing', Math.round(positionRef.current * 1000))
        else if (statusRef.current !== 'idle') void warmAhead(moved.ids, moved.index)
      },
      removeFromQueue: (index) => {
        const current = queueRef.current
        const wasCurrent = index === current.index
        const removed = removeQueueAt(current.ids, current.index, index)
        commitQueue({ ...current, ids: removed.ids, index: removed.index })
        if (removed.ids.length === 0) {
          engineRef.current?.pause()
          engineRef.current?.prime(null)
          if (isKittyNative()) void nativePlayback.stop()
          loadedId.current = null
          setStatus('idle')
          statusRef.current = 'idle'
          return
        }
        if (isKittyNative()) {
          if (removed.ids.length === 0) void nativePlayback.stop()
          else pushNative(removed.ids, removed.index, wasCurrent && statusRef.current === 'playing', wasCurrent ? 0 : Math.round(positionRef.current * 1000))
          return
        }
        if (wasCurrent && statusRef.current === 'playing') void startAt(removed.ids, removed.index)
      },
      clearQueue: () => {
        engineRef.current?.pause()
        engineRef.current?.prime(null)
        if (isKittyNative()) void nativePlayback.stop()
        loadedId.current = null
        setStatus('idle')
        statusRef.current = 'idle'
        setCurrentTime(0)
        commitQueue({ ...queueRef.current, ids: [], index: 0 })
      },
      enqueue: (id) => {
        const current = queueRef.current
        const ids = [...current.ids, id]
        commitQueue({ ...current, ids })
        if (isKittyNative() && statusRef.current === 'playing') {
          pushNative(ids, current.index, true, Math.round(positionRef.current * 1000))
        } else if (statusRef.current === 'playing') void warmAhead(ids, current.index)
      },
      playNext: (id) => {
        const current = queueRef.current
        if (current.ids.length === 0) {
          void playIds([id], id)
          return
        }
        const ids = current.ids.slice()
        ids.splice(current.index + 1, 0, id)
        commitQueue({ ...current, ids })
        if (isKittyNative() && statusRef.current === 'playing') {
          pushNative(ids, current.index, true, Math.round(positionRef.current * 1000))
        } else if (statusRef.current === 'playing') void warmAhead(ids, current.index)
      },
      createPlaylist: async (name) => {
        const trimmed = name.trim()
        if (!trimmed) return null
        const playlist: Playlist = {
          id: crypto.randomUUID(),
          name: trimmed.slice(0, 80),
          trackIds: [],
          createdAt: Date.now(),
          updatedAt: Date.now(),
        }
        await putPlaylist(playlist)
        const nextList = [...playlistsRef.current, playlist].sort((a, b) => a.name.localeCompare(b.name))
        playlistsRef.current = nextList
        setPlaylists(nextList)
        return playlist.id
      },
      renamePlaylist: async (id, name) => {
        const trimmed = name.trim()
        if (!trimmed) return
        const playlist = playlistsRef.current.find((item) => item.id === id)
        if (!playlist) return
        const next = { ...playlist, name: trimmed.slice(0, 80), updatedAt: Date.now() }
        await putPlaylist(next)
        setPlaylists((prev) => prev.map((item) => (item.id === id ? next : item)))
      },
      deletePlaylistById: async (id) => {
        await deletePlaylist(id)
        setPlaylists((prev) => prev.filter((item) => item.id !== id))
      },
      buildPlaylistsFromFolders: async (groups, targetPlaylistId) => {
        const chosen = groups.filter((group) => group.nativeFiles.length > 0 || group.trackIds.length > 0)
        if (!chosen.length) {
          flash('No songs in those folders.')
          return
        }
        const ensureNative = async (files: NativeFile[]): Promise<Track[]> => {
          const byUri = new Map(
            tracksRef.current.filter((track) => track.nativeUri).map((track) => [track.nativeUri as string, track]),
          )
          const created: Track[] = []
          const found: Track[] = []
          for (const file of files) {
            if (!file.uri) continue
            const existing = byUri.get(file.uri)
            if (existing) {
              found.push(existing)
              continue
            }
            const named = titleFromFileName(file.name || 'song')
            const track: Track = {
              id: crypto.randomUUID(),
              title: file.title.trim() || named.title,
              artist: file.artist.trim(),
              album: file.album.trim(),
              albumArtist: '',
              trackNo: named.trackNo,
              year: '',
              genre: file.genre?.trim() || '',
              duration: file.durationMs > 0 ? file.durationMs / 1000 : null,
              fileName: file.name || 'song',
              mime: 'audio/*',
              size: file.size || 0,
              dedupeKey: file.uri,
              storage: 'native',
              nativeUri: file.uri,
              artworkPath: file.artworkPath || undefined,
              hasArt: Boolean(file.artworkPath),
              artMime: file.artworkPath ? 'image/jpeg' : null,
              addedAt: Date.now(),
            }
            await putTrackBundle(track, null, null, null)
            byUri.set(file.uri, track)
            created.push(track)
            found.push(track)
          }
          if (!created.length) return found
          const merged = await fillBorrowedTags([...tracksRef.current, ...created])
          const nextTracks = merged.sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }))
          tracksRef.current = nextTracks
          setTracks(nextTracks)
          const byId = new Map(nextTracks.map((track) => [track.id, track]))
          return found.map((track) => byId.get(track.id) ?? track)
        }
        const ordered = chosen.slice().sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
        const tracksFor = async (group: (typeof ordered)[number]) => {
          const nativeTracks = sortPlaylistTracks(await ensureNative(group.nativeFiles))
          const known = group.trackIds
            .map((id) => tracksRef.current.find((track) => track.id === id))
            .filter((track): track is Track => Boolean(track))
          return [...nativeTracks, ...sortPlaylistTracks(known)]
        }
        if (targetPlaylistId) {
          const playlist = playlistsRef.current.find((item) => item.id === targetPlaylistId)
          if (!playlist) return
          const ids: string[] = []
          for (const group of ordered) ids.push(...(await tracksFor(group)).map((track) => track.id))
          const seen = new Set(playlist.trackIds)
          const trackIdsNext = playlist.trackIds.slice()
          for (const id of ids) {
            if (!seen.has(id)) {
              seen.add(id)
              trackIdsNext.push(id)
            }
          }
          if (trackIdsNext.length === playlist.trackIds.length) {
            flash(`Already in ${playlist.name}`)
            return
          }
          const next = { ...playlist, trackIds: trackIdsNext, updatedAt: Date.now() }
          const previous = playlistsRef.current
          const updated = previous.map((item) => (item.id === targetPlaylistId ? next : item))
          playlistsRef.current = updated
          setPlaylists(updated)
          flash(`Added to ${playlist.name}`)
          try {
            await putPlaylist(next)
          } catch {
            playlistsRef.current = previous
            setPlaylists(previous)
            flash('Could not save that playlist.')
          }
          return
        }
        let made = 0
        for (const group of ordered) {
          const tracks = await tracksFor(group)
          if (!tracks.length) continue
          const playlist: Playlist = {
            id: crypto.randomUUID(),
            name: uniquePlaylistName(group.name, playlistsRef.current.map((item) => item.name)),
            trackIds: tracks.map((track) => track.id),
            createdAt: Date.now(),
            updatedAt: Date.now(),
          }
          await putPlaylist(playlist)
          const nextList = [...playlistsRef.current, playlist].sort((a, b) => a.name.localeCompare(b.name))
          playlistsRef.current = nextList
          setPlaylists(nextList)
          made += 1
        }
        if (made === 0) flash('No songs in those folders.')
        else if (made === 1) flash('Playlist saved.')
        else flash(`Saved ${made} playlists.`)
      },
      addToPlaylist: async (playlistId, trackIds) => {
        const playlist = playlistsRef.current.find((item) => item.id === playlistId)
        if (!playlist) return
        const seen = new Set(playlist.trackIds)
        const trackIdsNext = playlist.trackIds.slice()
        for (const id of trackIds) {
          if (!seen.has(id)) {
            seen.add(id)
            trackIdsNext.push(id)
          }
        }
        if (trackIdsNext.length === playlist.trackIds.length) {
          flash(`Already in ${playlist.name}`)
          return
        }
        const next = { ...playlist, trackIds: trackIdsNext, updatedAt: Date.now() }
        const previous = playlistsRef.current
        const updated = previous.map((item) => (item.id === playlistId ? next : item))
        playlistsRef.current = updated
        setPlaylists(updated)
        flash(`Added to ${playlist.name}`)
        try {
          await putPlaylist(next)
        } catch {
          playlistsRef.current = previous
          setPlaylists(previous)
          flash('Could not save that playlist.')
        }
      },
      removeFromPlaylist: async (playlistId, index) => {
        const playlist = playlistsRef.current.find((item) => item.id === playlistId)
        if (!playlist || index < 0 || index >= playlist.trackIds.length) return
        const next = {
          ...playlist,
          trackIds: playlist.trackIds.filter((_, itemIndex) => itemIndex !== index),
          updatedAt: Date.now(),
        }
        const previous = playlistsRef.current
        const updated = previous.map((item) => (item.id === playlistId ? next : item))
        playlistsRef.current = updated
        setPlaylists(updated)
        flash(`Removed from ${playlist.name}`)
        try {
          await putPlaylist(next)
        } catch {
          playlistsRef.current = previous
          setPlaylists(previous)
          flash('Could not save that playlist.')
        }
      },
      movePlaylistTrack: async (playlistId, from, to) => {
        const playlist = playlistsRef.current.find((item) => item.id === playlistId)
        if (!playlist) return
        const trackIds = moveItem(playlist.trackIds, from, to)
        if (trackIds === playlist.trackIds || trackIds.every((id, index) => id === playlist.trackIds[index])) return
        const next = { ...playlist, trackIds, updatedAt: Date.now() }
        const previous = playlistsRef.current
        const updated = previous.map((item) => (item.id === playlistId ? next : item))
        playlistsRef.current = updated
        setPlaylists(updated)
        try {
          await putPlaylist(next)
        } catch {
          playlistsRef.current = previous
          setPlaylists(previous)
          flash('Could not save that playlist.')
        }
      },
      reimportFiles,
      setVisualizer: (on: boolean) => {
        vizRef.current = on
        setVisualizerOn(on)
        if (on && document.visibilityState === 'hidden') return
        engineRef.current?.setVisualizer(on)
      },
      sampleVisualizer: () => engineRef.current?.levels() ?? null,
      noteArtwork: (id) => {
        if (notedArt.current.has(id)) return
        notedArt.current.add(id)
        if (queueRef.current.ids[queueRef.current.index] === id) setArtStamp((n) => n + 1)
      },
      artUrlFor: async (id) => {
        const track = tracksRef.current.find((item) => item.id === id)
        if (track?.artworkPath) return nativeArtworkUrl(track.artworkPath)
        if (skippedCovers.current.has(id)) return null
        if (isKittyNative() && track?.nativeUri) {
          const path = await nativePlayback.ensureCover(track.nativeUri, track.id)
          if (!path) {
            skippedCovers.current.add(id)
            return null
          }
          const next = { ...track, artworkPath: path, hasArt: true, artMime: 'image/jpeg' }
          tracksRef.current = tracksRef.current.map((item) => (item.id === id ? next : item))
          void updateTrack(next).catch(() => {})
          return nativeArtworkUrl(path)
        }
        const cached = cachedArtUrl(id)
        if (cached) return cached
        const blob = await getArtBlob(id)
        if (!blob) return null
        const url = URL.createObjectURL(blob)
        rememberArtUrl(id, url)
        return url
      },
    }
    // The callbacks close over refs and setters. Recreating the object each render
    // keeps the screen in step with state without a giant dependency list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    ready,
    memoryOnly,
    persisted,
    storageBytes,
    tracks,
    playlists,
    queue,
    status,
    currentTime,
    duration,
    volume,
    needsTap,
    needsGrant,
    visualizer,
    importing,
    toast,
  ])

  return (
    <PlayerContext.Provider value={value}>
      <div id="audio-host" className="audio-host" />
      {children}
    </PlayerContext.Provider>
  )
}
