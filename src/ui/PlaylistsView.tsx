import { useEffect, useMemo, useRef, useState } from 'react'
import { displayArtist } from '../lib/group'
import { albumsFromLibrary, folderFromRelativePath, groupByFolder, sortPlaylistTracks } from '../lib/playlistFolders'
import { isKittyNative, nativePlayback, type NativeFile } from '../native/playback'
import { usePlayer } from '../player/PlayerContext'
import type { Track } from '../types'
import { Cover } from './bits'
import { reorderRows, RowControls, useReorderDrag } from './rowControls'

type FolderGroup = { name: string; nativeFiles: NativeFile[]; trackIds: string[] }

function screenFromHistory(): { id: string | null; adding: boolean } {
  const state = history.state as { kittyPlaylist?: unknown; kittyPicker?: unknown } | null
  if (state && typeof state.kittyPlaylist === 'string') {
    return { id: state.kittyPlaylist, adding: state.kittyPicker === true }
  }
  return { id: null, adding: false }
}

export function PlaylistsView() {
  const player = usePlayer()
  const [name, setName] = useState('')
  const [query, setQuery] = useState('')
  const initial = screenFromHistory()
  const [openId, setOpenId] = useState<string | null>(initial.id)
  const [adding, setAdding] = useState(initial.adding)
  const [folderGroups, setFolderGroups] = useState<FolderGroup[] | null>(null)
  const [pickerKind, setPickerKind] = useState<'folder' | 'album'>('folder')
  const [note, setNote] = useState('')
  const [folderOn, setFolderOn] = useState<Record<string, boolean>>({})
  const [folderTarget, setFolderTarget] = useState<string | null>(null)
  const [existingId, setExistingId] = useState('')
  const folderInput = useRef<HTMLInputElement>(null)
  const playlist = player.playlists.find((item) => item.id === openId) ?? null
  const byId = new Map(player.tracks.map((track) => [track.id, track]))
  const { listRef, drag, gripProps } = useReorderDrag()
  const playlistEntries = playlist ? playlist.trackIds.map((id, origin) => ({ id, origin })) : []
  const shownEntries = drag ? reorderRows(playlistEntries, drag.from, drag.over) : playlistEntries

  useEffect(() => {
    const onPop = () => {
      const next = screenFromHistory()
      setOpenId(next.id)
      setAdding(next.adding)
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  useEffect(() => {
    document.querySelector('.main')?.scrollTo(0, 0)
  }, [openId, adding])

  const goBack = () => {
    if (typeof history.state?.kittyPlaylist === 'string') history.back()
    else {
      setAdding(false)
      setOpenId(null)
    }
  }

  const openPlaylist = (id: string) => {
    history.pushState({ kittyPlaylist: id }, '')
    setOpenId(id)
    setAdding(false)
  }

  const openPicker = () => {
    if (!playlist) return
    history.pushState({ kittyPlaylist: playlist.id, kittyPicker: true }, '')
    setQuery('')
    setAdding(true)
  }

  const showFolders = (groups: FolderGroup[], targetId: string | null, kind: 'folder' | 'album') => {
    if (!groups.length) return
    const on: Record<string, boolean> = {}
    for (const group of groups) on[group.name] = true
    setFolderOn(on)
    setFolderTarget(targetId)
    setExistingId(targetId ?? player.playlists[0]?.id ?? '')
    setPickerKind(kind)
    setFolderGroups(groups)
  }

  const openAlbums = (targetId: string | null) => {
    const groups = albumsFromLibrary(player.tracks).map((group) => ({
      name: group.name,
      nativeFiles: [],
      trackIds: group.trackIds,
    }))
    if (!groups.length) {
      setNote('No album tags in the library yet.')
      return
    }
    setNote('')
    showFolders(groups, targetId, 'album')
  }

  const pickFolders = async (targetId: string | null) => {
    if (isKittyNative()) {
      const picked = await nativePlayback.pickAlbumFolders()
      if (picked.cancelled || !picked.tracks?.length) return
      setNote('')
      showFolders(
        groupByFolder(picked.tracks).map((group) => ({ name: group.name, nativeFiles: group.tracks, trackIds: [] })),
        targetId,
        'folder',
      )
      return
    }
    setFolderTarget(targetId)
    folderInput.current?.click()
  }

  const onWebFolders = (list: FileList | null) => {
    const files = list ? Array.from(list) : []
    if (folderInput.current) folderInput.current.value = ''
    if (!files.length) return
    const buckets = new Map<string, File[]>()
    for (const file of files) {
      const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name
      const folder = folderFromRelativePath(rel)
      const rows = buckets.get(folder) ?? []
      rows.push(file)
      buckets.set(folder, rows)
    }
    const groups: FolderGroup[] = []
    let skipped = 0
    for (const [folder, rows] of buckets) {
      const ids: string[] = []
      for (const file of rows) {
        const hits = player.tracks.filter((track) => track.fileName.toLowerCase() === file.name.toLowerCase())
        if (hits.length === 1) ids.push(hits[0].id)
        else skipped += 1
      }
      if (ids.length) {
        const ordered = sortPlaylistTracks(
          ids
            .map((id) => player.tracks.find((track) => track.id === id))
            .filter((track): track is Track => Boolean(track)),
        ).map((track) => track.id)
        groups.push({ name: folder, nativeFiles: [], trackIds: ordered })
      }
    }
    if (!groups.length) {
      setNote(skipped ? 'Those files are not in the library yet.' : 'No songs in that folder.')
      return
    }
    setNote(skipped ? `${skipped} files were not already in the library.` : '')
    showFolders(groups, folderTarget, 'folder')
  }

  if (folderGroups) {
    const selected = folderGroups.filter((group) => folderOn[group.name] !== false)
    const save = (targetId: string | null) => {
      void player.buildPlaylistsFromFolders(selected, targetId).then(() => setFolderGroups(null))
    }
    return (
      <section className="view">
        <button type="button" className="text-btn" onClick={() => setFolderGroups(null)}>
          Back
        </button>
        <h2>{pickerKind === 'album' ? 'Albums' : 'Folders'}</h2>
        <ul className="list">
          {folderGroups.map((group) => {
            const count = group.nativeFiles.length + group.trackIds.length
            const on = folderOn[group.name] !== false
            return (
              <li key={group.name}>
                <button
                  type="button"
                  className="row-main"
                  aria-pressed={on}
                  onClick={() => setFolderOn((prev) => ({ ...prev, [group.name]: !on }))}
                >
                  <span>
                    <span className="row-title">{on ? '✓ ' : ''}{group.name}</span>
                    <span className="row-sub">{count} songs</span>
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
        <div className="add-row">
          <button type="button" className="big" disabled={selected.length === 0} onClick={() => save(null)}>
            New playlist for each
          </button>
          {player.playlists.length > 0 && (
            <>
              <select value={existingId} onChange={(event) => setExistingId(event.target.value)} aria-label="Existing playlist">
                {player.playlists.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
              <button type="button" className="big ghost" disabled={selected.length === 0 || !existingId} onClick={() => save(existingId)}>
                Add to playlist
              </button>
            </>
          )}
        </div>
      </section>
    )
  }

  if (!playlist) {
    return (
      <section className="view">
        <div className="playlist-create">
          <div className="add-row">
            <button type="button" className="big ghost" data-testid="playlist-folders" onClick={() => void pickFolders(null)}>
              By folder
            </button>
            <button type="button" className="big ghost" data-testid="playlist-albums" onClick={() => openAlbums(null)}>
              By album
            </button>
          </div>
          <form
            className="add-row playlist-name-row"
            onSubmit={(event) => {
              event.preventDefault()
              void player.createPlaylist(name).then((id) => {
                if (id) {
                  setName('')
                  openPlaylist(id)
                }
              })
            }}
          >
            <input
              data-testid="playlist-name"
              value={name}
              placeholder="New playlist name"
              onChange={(event) => setName(event.target.value)}
            />
            <button type="submit" className="big" data-testid="playlist-create">
              Create
            </button>
          </form>
        </div>
        {note ? <p className="hint">{note}</p> : null}
        <input
          ref={folderInput}
          className="file-input"
          type="file"
          multiple
          onChange={(event) => onWebFolders(event.target.files)}
          {...{ webkitdirectory: '', directory: '' }}
        />
        {player.playlists.length === 0 && (
          <div className="empty">
            <p>No playlists yet.</p>
            <p>Make one, then stack songs in the order you want.</p>
          </div>
        )}
        <ul className="list">
          {player.playlists.map((item) => (
            <li key={item.id}>
              <button type="button" className="row-main" onClick={() => openPlaylist(item.id)}>
                <span>
                  <span className="row-title">{item.name}</span>
                  <span className="row-sub">{item.trackIds.length} songs</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    )
  }

  if (adding) {
    return <SongPicker playlistId={playlist.id} playlistName={playlist.name} trackIds={playlist.trackIds} query={query} setQuery={setQuery} onClose={goBack} />
  }

  return (
    <section className="view">
      <button type="button" className="text-btn" data-testid="playlist-back" onClick={goBack}>
        All playlists
      </button>
      <div className="detail-head">
        <h2>{playlist.name}</h2>
        <div className="add-row">
          <button
            type="button"
            className="big"
            disabled={playlist.trackIds.length === 0}
            onClick={() => void player.playTrack(playlist.trackIds[0], playlist.trackIds)}
          >
            Play
          </button>
          <button type="button" className="big ghost" data-testid="playlist-add" onClick={openPicker}>
            Add songs
          </button>
          <button type="button" className="big ghost" data-testid="playlist-add-folder" onClick={() => void pickFolders(playlist.id)}>
            Add folder
          </button>
          <button type="button" className="big ghost" data-testid="playlist-add-album" onClick={() => openAlbums(playlist.id)}>
            Add album
          </button>
        </div>
        {note ? <p className="hint">{note}</p> : null}
      </div>
      <ul className="list" ref={listRef}>
        {shownEntries.map((entry, position) => {
          const track = byId.get(entry.id)
          if (!track) return null
          const dragging = drag?.from === entry.origin
          return (
            <li
              key={`${entry.id}-${entry.origin}`}
              className={dragging ? 'row dragging' : 'row'}
              data-testid={`plist-${position}`}
              data-reorder-pos={position}
            >
              <button type="button" className="row-main" onClick={() => void player.playTrack(entry.id, playlist.trackIds)}>
                <Cover track={track} />
                <span>
                  <span className="row-title">{track.title}</span>
                  <span className="row-sub">{displayArtist(track)}</span>
                </span>
              </button>
              <RowControls
                removeLabel="Remove from playlist"
                onRemove={() => void player.removeFromPlaylist(playlist.id, entry.origin)}
                gripTestId={`plist-grip-${entry.origin}`}
                gripProps={gripProps(entry.origin, position, (from, to) => {
                  void player.movePlaylistTrack(playlist.id, from, to)
                })}
              />
            </li>
          )
        })}
      </ul>
      <button
        type="button"
        className="text-btn danger"
        onClick={() => {
          const id = playlist.id
          void player.deletePlaylistById(id).then(() => {
            if (history.state?.kittyPlaylist === id) history.back()
            else setOpenId(null)
          })
        }}
      >
        Delete playlist
      </button>
    </section>
  )
}

const PICK_LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ#'.split('')

function pickLetter(value: string): string {
  const ch = value.trim().charAt(0).toUpperCase()
  return /[A-Z]/.test(ch) ? ch : '#'
}

function SongPicker({
  playlistId,
  playlistName,
  trackIds,
  query,
  setQuery,
  onClose,
}: {
  playlistId: string
  playlistName: string
  trackIds: string[]
  query: string
  setQuery: (value: string) => void
  onClose: () => void
}) {
  const player = usePlayer()
  const listRef = useRef<HTMLDivElement>(null)
  const needle = query.trim().toLowerCase()
  const visible = useMemo(() => {
    const tracks = player.tracks.filter((track) => {
      if (!needle) return true
      return [track.title, track.artist, track.album, track.fileName].join('\n').toLowerCase().includes(needle)
    })
    return tracks.sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }))
  }, [player.tracks, needle])
  const marks = useMemo(() => {
    const seen = new Set<string>()
    const first = new Map<string, string>()
    for (const track of visible) {
      const letter = pickLetter(track.title)
      if (seen.has(letter)) continue
      seen.add(letter)
      first.set(letter, track.id)
    }
    return first
  }, [visible])
  const letters = PICK_LETTERS.filter((letter) => marks.has(letter))

  const jumpTo = (letter: string) => {
    const id = marks.get(letter)
    const scroller = listRef.current
    const node = id ? scroller?.querySelector(`[data-pick-id="${id}"]`) : null
    if (!(node instanceof HTMLElement) || !scroller) return
    const top = node.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop
    scroller.scrollTo({ top })
  }

  return (
    <section className="picker" role="dialog" aria-modal="true" aria-label={`Add to ${playlistName}`}>
      <div className="picker-bar">
        <div className="picker-search">
          <input
            className="search"
            data-testid="playlist-search"
            type="text"
            enterKeyHint="search"
            placeholder="Title, artist, album, file"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          {query && (
            <button type="button" className="picker-clear" data-testid="playlist-clear" onClick={() => setQuery('')}>
              Clear
            </button>
          )}
        </div>
        <button type="button" className="picker-close" data-testid="playlist-close" aria-label="Close" onClick={onClose}>
          ×
        </button>
      </div>
      {letters.length > 1 && (
        <div className="az" aria-label="Jump to letter">
          {letters.map((letter) => (
            <button key={letter} type="button" data-testid={`pick-az-${letter === '#' ? 'hash' : letter}`} onClick={() => jumpTo(letter)}>
              {letter}
            </button>
          ))}
        </div>
      )}
      <div className="picker-list" ref={listRef}>
        {player.tracks.length === 0 && <p className="hint">No songs yet. Add some from the Library tab.</p>}
        {player.tracks.length > 0 && visible.length === 0 && <p className="hint">No songs match.</p>}
        <ul className="list">
          {visible.map((track) => {
            const added = trackIds.includes(track.id)
            return (
              <li key={track.id} className="row" data-pick-id={track.id}>
                <div className="row-main">
                  <Cover track={track} />
                  <span>
                    <span className="row-title">{track.title}</span>
                    <span className="row-sub">{displayArtist(track)}</span>
                  </span>
                </div>
                <button
                  type="button"
                  className="pick-add"
                  data-testid={`pick-add-${track.id}`}
                  aria-pressed={added}
                  onClick={() => {
                    if (added) {
                      const index = trackIds.indexOf(track.id)
                      if (index >= 0) void player.removeFromPlaylist(playlistId, index)
                      return
                    }
                    void player.addToPlaylist(playlistId, [track.id])
                  }}
                >
                  {added ? 'Added' : 'Add'}
                </button>
              </li>
            )
          })}
        </ul>
      </div>
    </section>
  )
}
