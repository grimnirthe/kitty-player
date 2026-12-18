import { useEffect, useMemo, useRef, useState } from 'react'
import { displayAlbum, displayArtist, groupAlbums, groupArtists } from '../lib/group'
import { formatBytes, formatTime } from '../lib/format'
import { canPickDirectory, canPickFiles, filesFromInput, pickAudioDirectory, pickAudioFiles } from '../lib/pickers'
import { isKittyNative, nativePlayback } from '../native/playback'
import { usePlayer } from '../player/PlayerContext'
import type { Track } from '../types'
import { Cover, Sheet } from './bits'
import { SkinPicker } from './SkinPicker'

type LibraryViewMode = 'list' | 'grid' | 'artist' | 'album'
type LibrarySort = 'title' | 'artist' | 'added'

const VIEW_MODES = ['list', 'grid', 'artist', 'album'] as const
const SORTS = ['title', 'artist', 'added'] as const
const VIEW_LABEL: Record<LibraryViewMode, string> = {
  list: 'List',
  grid: 'Covers',
  artist: 'Artist',
  album: 'Album',
}
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ#'.split('')

function readStored<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  try {
    const value = localStorage.getItem(key)
    if (value && (allowed as readonly string[]).includes(value)) return value as T
  } catch {
    // Private browsing can refuse storage.
  }
  return fallback
}

function writeStored(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    // Ignore.
  }
}

function letterOf(value: string): string {
  const ch = value.trim().charAt(0).toUpperCase()
  return /[A-Z]/.test(ch) ? ch : '#'
}

function jumpDomId(letter: string): string {
  return `lib-jump-${letter === '#' ? 'hash' : letter}`
}

function sortTracks(tracks: Track[], sort: LibrarySort): Track[] {
  const copy = [...tracks]
  const byTitle = (a: Track, b: Track) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' })
  if (sort === 'added') copy.sort((a, b) => b.addedAt - a.addedAt || byTitle(a, b))
  else if (sort === 'artist') {
    copy.sort(
      (a, b) =>
        displayArtist(a).localeCompare(displayArtist(b), undefined, { sensitivity: 'base' }) || byTitle(a, b),
    )
  } else copy.sort(byTitle)
  return copy
}

function newest(ids: string[], byId: Map<string, Track>): number {
  return ids.reduce((max, id) => Math.max(max, byId.get(id)?.addedAt ?? 0), 0)
}

export function LibraryView() {
  const player = usePlayer()
  const fileRef = useRef<HTMLInputElement>(null)
  const dirRef = useRef<HTMLInputElement>(null)
  const [view, setView] = useState<LibraryViewMode>(() => readStored('kitty-library-view', VIEW_MODES, 'list'))
  const [sort, setSort] = useState<LibrarySort>(() => readStored('kitty-library-sort', SORTS, 'title'))
  const [query, setQuery] = useState('')
  const [albumKey, setAlbumKey] = useState<string | null>(null)
  const [artistKey, setArtistKey] = useState<string | null>(null)
  const [menu, setMenu] = useState<Track | null>(null)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState({ title: '', artist: '', album: '' })
  const [pickingPlaylist, setPickingPlaylist] = useState(false)

  const q = query.trim().toLowerCase()
  const filtered = useMemo(
    () =>
      player.tracks.filter((track) => {
        if (!q) return true
        return `${track.title} ${track.artist} ${track.album} ${track.fileName}`.toLowerCase().includes(q)
      }),
    [player.tracks, q],
  )
  const byId = useMemo(() => new Map(player.tracks.map((track) => [track.id, track])), [player.tracks])
  const sorted = useMemo(() => sortTracks(filtered, sort), [filtered, sort])
  const albums = useMemo(() => {
    const groups = groupAlbums(sorted)
    if (sort === 'artist') {
      groups.sort(
        (a, b) =>
          a.artist.localeCompare(b.artist, undefined, { sensitivity: 'base' }) ||
          a.album.localeCompare(b.album, undefined, { sensitivity: 'base' }),
      )
    } else if (sort === 'added') groups.sort((a, b) => newest(b.trackIds, byId) - newest(a.trackIds, byId))
    return groups
  }, [sorted, sort, byId])
  const artists = useMemo(() => {
    const groups = groupArtists(sorted)
    if (sort === 'added') groups.sort((a, b) => newest(b.trackIds, byId) - newest(a.trackIds, byId))
    return groups
  }, [sorted, sort, byId])
  const openAlbum = albums.find((album) => album.key === albumKey) ?? null
  const openArtist = artists.find((artist) => artist.name.toLowerCase() === artistKey) ?? null

  const addHandles = async (handles: FileSystemFileHandle[]) => {
    const items: { file: File; handle: FileSystemFileHandle }[] = []
    for (const handle of handles) {
      try {
        items.push({ file: await handle.getFile(), handle })
      } catch {
        // Skip files Chrome will not hand back.
      }
    }
    await player.addLocal(items)
  }

  const pickSongs = () => {
    if (isKittyNative()) {
      void player.importDeviceFolder()
      return
    }
    if (!canPickFiles()) {
      fileRef.current?.click()
      return
    }
    void pickAudioFiles().then((handles) => {
      if (handles === null) fileRef.current?.click()
      else if (handles.length) void addHandles(handles)
    })
  }

  const pickFolder = () => {
    if (isKittyNative()) {
      void player.importDeviceFolder()
      return
    }
    if (!canPickDirectory()) {
      dirRef.current?.click()
      return
    }
    void pickAudioDirectory().then((handles) => {
      if (handles === null) dirRef.current?.click()
      else if (handles.length) void addHandles(handles)
    })
  }

  const empty = player.tracks.length === 0
  const importing = player.importing
  const artistTracks = useMemo(() => {
    if (!openArtist) return []
    const tracks = openArtist.trackIds.map((id) => byId.get(id)).filter((track): track is Track => Boolean(track))
    return sortTracks(tracks, sort)
  }, [openArtist, byId, sort])
  const jumpOf = useMemo(() => {
    const marks = new Map<string, string>()
    if (empty || sort === 'added' || (view === 'album' && openAlbum)) return marks
    const labels: { id: string; label: string }[] =
      view === 'album'
        ? albums.map((album) => ({ id: album.key, label: sort === 'artist' ? album.artist : album.album }))
        : view === 'artist' && !openArtist
          ? artists.map((artist) => ({ id: artist.name.toLowerCase(), label: artist.name }))
          : view === 'artist' && openArtist
            ? artistTracks.map((track) => ({
                id: track.id,
                label: sort === 'artist' ? displayArtist(track) : track.title,
              }))
            : sorted.map((track) => ({
                id: track.id,
                label: sort === 'artist' ? displayArtist(track) : track.title,
              }))
    const seen = new Set<string>()
    for (const item of labels) {
      const letter = letterOf(item.label)
      if (seen.has(letter)) continue
      seen.add(letter)
      marks.set(item.id, letter)
    }
    return marks
  }, [empty, sort, view, openAlbum, openArtist, albums, artists, artistTracks, sorted])
  const letters = LETTERS.filter((letter) => [...jumpOf.values()].includes(letter))
  const chooseView = (next: LibraryViewMode) => {
    setView(next)
    setAlbumKey(null)
    setArtistKey(null)
    writeStored('kitty-library-view', next)
  }
  const chooseSort = (next: LibrarySort) => {
    setSort(next)
    writeStored('kitty-library-sort', next)
  }
  const jumpTo = (letter: string) => {
    document.getElementById(jumpDomId(letter))?.scrollIntoView({ block: 'start' })
  }

  return (
    <section className="view">
      {importing && (
        <div className="import" role="status" data-testid="import-progress">
          <p>
            Importing {importing.current} of {importing.total}...
          </p>
          <progress max={importing.total} value={importing.current} />
        </div>
      )}
      {empty ? (
        <div className="empty">
          <p>No songs yet</p>
          <div className="add-row stack">
            <button type="button" className="big" data-testid="add-songs" disabled={Boolean(importing)} onClick={pickSongs}>
              Add songs
            </button>
            <button type="button" className="big ghost" data-testid="add-folder" disabled={Boolean(importing)} onClick={pickFolder}>
              Add folder
            </button>
          </div>
          <p className="hint">They stay on this phone.</p>
        </div>
      ) : (
        <>
          <div className="add-row">
            <button type="button" className="big" data-testid="add-songs" disabled={Boolean(importing)} onClick={pickSongs}>
              Add songs
            </button>
            <button type="button" className="big ghost" data-testid="add-folder" disabled={Boolean(importing)} onClick={pickFolder}>
              Add folder
            </button>
          </div>
          {(canPickFiles() || canPickDirectory()) && (
            <button type="button" className="text-btn" onClick={() => fileRef.current?.click()}>
              Use the regular file picker
            </button>
          )}
          <p className="hint" data-testid="storage-note">
            {isKittyNative()
              ? `${player.tracks.length} ${player.tracks.length === 1 ? 'song' : 'songs'} in the folder you picked. The files are not changed.`
              : `${player.storageNote} ${formatBytes(player.libraryBytes)} in app storage.${player.persisted === false ? ' This browser may clear it if storage gets tight.' : ''}`}
          </p>
        </>
      )}
      <input
        ref={fileRef}
        className="file-input"
        data-testid="file-input"
        type="file"
        accept="audio/*,.mp3,.m4a,.aac,.flac,.ogg,.opus,.wav,.webm,.aiff,.aif,.mp4,.m4b"
        multiple
        onChange={(event) => {
          const files = filesFromInput(event.target.files)
          event.target.value = ''
          void player.addLocal(files.map((file) => ({ file })))
        }}
      />
      <input
        ref={(node) => {
          dirRef.current = node
          if (node) {
            node.setAttribute('webkitdirectory', '')
            node.setAttribute('directory', '')
          }
        }}
        className="file-input"
        data-testid="dir-input"
        type="file"
        multiple
        onChange={(event) => {
          const files = filesFromInput(event.target.files)
          event.target.value = ''
          void player.addLocal(files.map((file) => ({ file })))
        }}
      />
      {!empty && (
        <input
          className="search"
          data-testid="search"
          type="search"
          placeholder="Title, artist, album, file"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value)
            setAlbumKey(null)
            setArtistKey(null)
          }}
        />
      )}
      {!empty && (
        <div className="segment views" role="tablist" aria-label="Library view">
          {VIEW_MODES.map((item) => (
            <button
              key={item}
              type="button"
              role="tab"
              data-testid={`view-${item}`}
              aria-selected={view === item}
              className={view === item ? 'on' : ''}
              onClick={() => chooseView(item)}
            >
              {VIEW_LABEL[item]}
            </button>
          ))}
        </div>
      )}
      {!empty && (
        <label className="sort-line">
          Sort
          <select
            data-testid="sort"
            value={sort}
            onChange={(event) => chooseSort(event.target.value as LibrarySort)}
          >
            <option value="title">Title</option>
            <option value="artist">Artist</option>
            <option value="added">Recently added</option>
          </select>
        </label>
      )}
      {letters.length > 1 && (
        <div className="az" aria-label="Jump to letter">
          {letters.map((letter) => (
            <button key={letter} type="button" data-testid={`az-${letter === '#' ? 'hash' : letter}`} onClick={() => jumpTo(letter)}>
              {letter}
            </button>
          ))}
        </div>
      )}

      {(view === 'list' || view === 'grid') && !empty && (
        view === 'grid' ? (
          <div className="grid">
            {sorted.map((track) => {
              const letter = jumpOf.get(track.id)
              return (
                <button
                  key={track.id}
                  type="button"
                  id={letter ? jumpDomId(letter) : undefined}
                  className={player.currentTrack?.id === track.id && player.status === 'playing' ? 'tile playing' : 'tile'}
                  data-testid={`tile-${track.id}`}
                  onClick={() => void player.playTrack(track.id, sorted.map((item) => item.id))}
                >
                  <Cover track={track} />
                  <span className="tile-title">{track.title}</span>
                  <span className="tile-sub">{displayArtist(track)}</span>
                </button>
              )
            })}
          </div>
        ) : (
          <ul className="list">
            {sorted.map((track) => {
              const letter = jumpOf.get(track.id)
              return (
                <TrackRow
                  key={track.id}
                  track={track}
                  jumpId={letter ? jumpDomId(letter) : undefined}
                  playing={player.currentTrack?.id === track.id && player.status === 'playing'}
                  onPlay={() => void player.playTrack(track.id, sorted.map((item) => item.id))}
                  onMore={() => {
                    setMenu(track)
                    setEditing(false)
                    setPickingPlaylist(false)
                    setDraft({ title: track.title, artist: track.artist, album: track.album })
                  }}
                />
              )
            })}
          </ul>
        )
      )}

      {!empty && view === 'album' && !openAlbum && (
        <ul className="list">
          {albums.map((album) => (
            <li key={album.key} id={jumpOf.get(album.key) ? jumpDomId(jumpOf.get(album.key) as string) : undefined}>
              <button type="button" className="row-main" onClick={() => setAlbumKey(album.key)}>
                <Cover
                  track={
                    album.artTrackId
                      ? { id: album.artTrackId, hasArt: true, title: album.album }
                      : null
                  }
                />
                <span>
                  <span className="row-title">{album.album}</span>
                  <span className="row-sub">
                    {album.artist} · {album.trackIds.length} songs
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {!empty && view === 'album' && openAlbum && (
        <div>
          <button type="button" className="text-btn" onClick={() => setAlbumKey(null)}>
            Back
          </button>
          <div className="detail-head">
            <h2>{openAlbum.album}</h2>
            <p>{openAlbum.artist}</p>
            <button
              type="button"
              className="big"
              onClick={() => void player.playTrack(openAlbum.trackIds[0], openAlbum.trackIds)}
            >
              Play album
            </button>
          </div>
          <ul className="list">
            {openAlbum.trackIds.map((id) => {
              const track = byId.get(id)
              if (!track) return null
              return (
                <TrackRow
                  key={id}
                  track={track}
                  playing={player.currentTrack?.id === id && player.status === 'playing'}
                  onPlay={() => void player.playTrack(id, openAlbum.trackIds)}
                  onMore={() => setMenu(track)}
                />
              )
            })}
          </ul>
        </div>
      )}

      {!empty && view === 'artist' && !openArtist && (
        <ul className="list">
          {artists.map((artist) => {
            const artistId = artist.name.toLowerCase()
            const letter = jumpOf.get(artistId)
            return (
            <li key={artist.name} id={letter ? jumpDomId(letter) : undefined}>
              <button type="button" className="row-main" onClick={() => setArtistKey(artistId)}>
                <span className="cover placeholder">
                  <span>{artist.name.slice(0, 1)}</span>
                </span>
                <span>
                  <span className="row-title">{artist.name}</span>
                  <span className="row-sub">{artist.trackIds.length} songs</span>
                </span>
              </button>
            </li>
            )
          })}
        </ul>
      )}

      {!empty && view === 'artist' && openArtist && (
        <div>
          <button type="button" className="text-btn" onClick={() => setArtistKey(null)}>
            Back
          </button>
          <div className="detail-head">
            <h2>{openArtist.name}</h2>
            <button
              type="button"
              className="big"
              onClick={() => void player.playTrack(openArtist.trackIds[0], openArtist.trackIds)}
            >
              Play all
            </button>
          </div>
          <ul className="list">
            {artistTracks.map((track) => {
              const letter = jumpOf.get(track.id)
              return (
                <TrackRow
                  key={track.id}
                  track={track}
                  jumpId={letter ? jumpDomId(letter) : undefined}
                  playing={player.currentTrack?.id === track.id && player.status === 'playing'}
                  onPlay={() => void player.playTrack(track.id, artistTracks.map((item) => item.id))}
                  onMore={() => setMenu(track)}
                />
              )
            })}
          </ul>
        </div>
      )}

      <SkinPicker />
      {isKittyNative() && <CrashLogLink />}

      {menu && (
        <Sheet title={menu.title} onClose={() => setMenu(null)}>
          {!editing && !pickingPlaylist && (
            <div className="stack">
              <button type="button" onClick={() => void player.playTrack(menu.id)}>
                Play
              </button>
              <button
                type="button"
                onClick={() => {
                  player.playNext(menu.id)
                  setMenu(null)
                }}
              >
                Play next
              </button>
              <button
                type="button"
                onClick={() => {
                  player.enqueue(menu.id)
                  setMenu(null)
                }}
              >
                Add to queue
              </button>
              <button type="button" onClick={() => setPickingPlaylist(true)}>
                Add to playlist
              </button>
              <button type="button" onClick={() => setEditing(true)}>
                Edit details
              </button>
              <button
                type="button"
                className="danger"
                onClick={() => {
                  void player.removeTrack(menu.id)
                  setMenu(null)
                }}
              >
                Remove from this phone
              </button>
              <p className="hint">
                {menu.storage === 'copy'
                  ? 'This one is saved in PAW Player.'
                  : 'This one is still linked. Re-import it into app storage.'}{' '}
                {displayArtist(menu)} · {displayAlbum(menu)}
              </p>
            </div>
          )}
          {editing && (
            <form
              className="stack"
              onSubmit={(event) => {
                event.preventDefault()
                void player.updateTrackDetails(menu.id, draft)
                setMenu(null)
              }}
            >
              <label>
                Title
                <input value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} />
              </label>
              <label>
                Artist
                <input value={draft.artist} onChange={(event) => setDraft({ ...draft, artist: event.target.value })} />
              </label>
              <label>
                Album
                <input value={draft.album} onChange={(event) => setDraft({ ...draft, album: event.target.value })} />
              </label>
              <button type="submit" className="big">
                Save
              </button>
            </form>
          )}
          {pickingPlaylist && (
            <div className="stack">
              {player.playlists.length === 0 && <p>Make a playlist on the Playlists tab first.</p>}
              {player.playlists.map((playlist) => (
                <button
                  key={playlist.id}
                  type="button"
                  onClick={() => {
                    void player.addToPlaylist(playlist.id, [menu.id])
                    setMenu(null)
                  }}
                >
                  {playlist.name}
                </button>
              ))}
            </div>
          )}
        </Sheet>
      )}
    </section>
  )
}

function CrashLogLink() {
  const [note, setNote] = useState('')
  const [lastCrash, setLastCrash] = useState('')
  useEffect(() => {
    void nativePlayback.lastCrash().then(setLastCrash).catch(() => {})
  }, [])
  return (
    <p className="crash-log-line">
      {lastCrash ? <span className="hint">{lastCrash}</span> : null}
      <button
        type="button"
        data-testid="copy-crash-log"
        onClick={() => {
          void (async () => {
            const text = (await nativePlayback.copyDebugLog()).trim() || 'No crash log yet.'
            try {
              await navigator.clipboard.writeText(text)
              setNote('Copied')
            } catch {
              setNote('Could not copy')
            }
          })()
        }}
      >
        {lastCrash ? 'Copy last crash' : 'Copy crash log'}
      </button>
      {note ? <span className="hint">{note}</span> : null}
    </p>
  )
}

function TrackRow({
  track,
  playing,
  onPlay,
  onMore,
  jumpId,
}: {
  track: Track
  playing: boolean
  onPlay: () => void
  onMore: () => void
  jumpId?: string
}) {
  return (
    <li id={jumpId} className={playing ? 'row playing' : 'row'} data-testid={`track-${track.id}`}>
      <button type="button" className="row-main" onClick={onPlay}>
        <Cover track={track} />
        <span>
          <span className="row-title">{track.title}</span>
          <span className="row-sub">
            {displayArtist(track)} · {formatTime(track.duration)}
            {track.storage === 'handle' ? ' · linked' : ''}
          </span>
        </span>
      </button>
      <button type="button" className="icon-btn" aria-label={`More for ${track.title}`} onClick={onMore}>
        ···
      </button>
    </li>
  )
}
