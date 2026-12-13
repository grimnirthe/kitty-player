import { useMemo, useRef, useState } from 'react'
import { displayAlbum, displayArtist, groupAlbums, groupArtists } from '../lib/group'
import { formatTime } from '../lib/format'
import { canPickDirectory, canPickFiles, filesFromInput, pickAudioDirectory, pickAudioFiles } from '../lib/pickers'
import { usePlayer } from '../player/PlayerContext'
import type { Track } from '../types'
import { Cover, Sheet } from './bits'

export function LibraryView() {
  const player = usePlayer()
  const fileRef = useRef<HTMLInputElement>(null)
  const dirRef = useRef<HTMLInputElement>(null)
  const [mode, setMode] = useState<'songs' | 'albums' | 'artists'>('songs')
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
        return `${track.title} ${track.artist} ${track.album}`.toLowerCase().includes(q)
      }),
    [player.tracks, q],
  )
  const albums = useMemo(() => groupAlbums(filtered), [filtered])
  const artists = useMemo(() => groupArtists(filtered), [filtered])
  const byId = useMemo(() => new Map(player.tracks.map((track) => [track.id, track])), [player.tracks])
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

  return (
    <section className="view">
      <div className="add-row">
        <button
          type="button"
          className="big"
          data-testid="add-songs"
          disabled={Boolean(player.busy)}
          onClick={() => {
            if (!canPickFiles()) {
              fileRef.current?.click()
              return
            }
            void pickAudioFiles().then((handles) => {
              if (handles === null) fileRef.current?.click()
              else if (handles.length) void addHandles(handles)
            })
          }}
        >
          Add songs
        </button>
        <button
          type="button"
          className="big ghost"
          data-testid="add-folder"
          disabled={Boolean(player.busy)}
          onClick={() => {
            if (!canPickDirectory()) {
              dirRef.current?.click()
              return
            }
            void pickAudioDirectory().then((handles) => {
              if (handles === null) dirRef.current?.click()
              else if (handles.length) void addHandles(handles)
            })
          }}
        >
          Add folder
        </button>
      </div>
      {(canPickFiles() || canPickDirectory()) && (
        <button type="button" className="text-btn" onClick={() => fileRef.current?.click()}>
          Use the regular file picker
        </button>
      )}
      <p className="hint" data-testid="storage-note">
        {player.storageNote}
        {player.persisted === false ? ' This browser may clear it if storage gets tight.' : ''}
      </p>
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
      <input
        className="search"
        data-testid="search"
        type="search"
        placeholder="Search songs, albums, artists"
        value={query}
        onChange={(event) => {
          setQuery(event.target.value)
          setAlbumKey(null)
          setArtistKey(null)
        }}
      />
      <div className="segment" role="tablist" aria-label="Library">
        {(['songs', 'albums', 'artists'] as const).map((item) => (
          <button
            key={item}
            type="button"
            role="tab"
            aria-selected={mode === item}
            className={mode === item ? 'on' : ''}
            onClick={() => {
              setMode(item)
              setAlbumKey(null)
              setArtistKey(null)
            }}
          >
            {item}
          </button>
        ))}
      </div>

      {player.tracks.length === 0 && (
        <div className="empty">
          <p>The basket is empty.</p>
          <p>Add songs from this phone. Copies stay here so the next track can start with the screen off.</p>
        </div>
      )}

      {mode === 'songs' && !openAlbum && !openArtist && (
        <ul className="list">
          {filtered.map((track) => (
            <TrackRow
              key={track.id}
              track={track}
              playing={player.currentTrack?.id === track.id && player.status === 'playing'}
              onPlay={() => void player.playTrack(track.id, filtered.map((item) => item.id))}
              onMore={() => {
                setMenu(track)
                setEditing(false)
                setPickingPlaylist(false)
                setDraft({ title: track.title, artist: track.artist, album: track.album })
              }}
            />
          ))}
        </ul>
      )}

      {mode === 'albums' && !openAlbum && (
        <ul className="list">
          {albums.map((album) => (
            <li key={album.key}>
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

      {openAlbum && (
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

      {mode === 'artists' && !openArtist && (
        <ul className="list">
          {artists.map((artist) => (
            <li key={artist.name}>
              <button type="button" className="row-main" onClick={() => setArtistKey(artist.name.toLowerCase())}>
                <span className="cover placeholder">
                  <span>{artist.name.slice(0, 1)}</span>
                </span>
                <span>
                  <span className="row-title">{artist.name}</span>
                  <span className="row-sub">{artist.trackIds.length} songs</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {openArtist && (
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
            {openArtist.trackIds.map((id) => {
              const track = byId.get(id)
              if (!track) return null
              return (
                <TrackRow
                  key={id}
                  track={track}
                  playing={player.currentTrack?.id === id && player.status === 'playing'}
                  onPlay={() => void player.playTrack(id, openArtist.trackIds)}
                  onMore={() => setMenu(track)}
                />
              )
            })}
          </ul>
        </div>
      )}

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
                  ? 'This one is a copy saved in Kitty Player.'
                  : 'This one is linked. Chrome may ask permission again.'}{' '}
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

function TrackRow({
  track,
  playing,
  onPlay,
  onMore,
}: {
  track: Track
  playing: boolean
  onPlay: () => void
  onMore: () => void
}) {
  return (
    <li className={playing ? 'row playing' : 'row'} data-testid={`track-${track.id}`}>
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
