import { useState } from 'react'
import { displayArtist } from '../lib/group'
import { usePlayer } from '../player/PlayerContext'
import { Cover } from './bits'

export function PlaylistsView() {
  const player = usePlayer()
  const [name, setName] = useState('')
  const [openId, setOpenId] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const playlist = player.playlists.find((item) => item.id === openId) ?? null
  const byId = new Map(player.tracks.map((track) => [track.id, track]))

  if (!playlist) {
    return (
      <section className="view">
        <form
          className="add-row"
          onSubmit={(event) => {
            event.preventDefault()
            void player.createPlaylist(name).then((id) => {
              if (id) {
                setOpenId(id)
                setName('')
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
        {player.playlists.length === 0 && (
          <div className="empty">
            <p>No playlists yet.</p>
            <p>Make one, then stack songs in the order you want.</p>
          </div>
        )}
        <ul className="list">
          {player.playlists.map((item) => (
            <li key={item.id}>
              <button type="button" className="row-main" onClick={() => setOpenId(item.id)}>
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

  return (
    <section className="view">
      <button type="button" className="text-btn" onClick={() => setOpenId(null)}>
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
          <button type="button" className="big ghost" onClick={() => setAdding(true)}>
            Add songs
          </button>
        </div>
      </div>
      <ul className="list">
        {playlist.trackIds.map((id, index) => {
          const track = byId.get(id)
          if (!track) return null
          return (
            <li key={`${id}-${index}`} className="row" data-testid={`plist-${index}`}>
              <button type="button" className="row-main" onClick={() => void player.playTrack(id, playlist.trackIds)}>
                <Cover track={track} />
                <span>
                  <span className="row-title">{track.title}</span>
                  <span className="row-sub">{displayArtist(track)}</span>
                </span>
              </button>
              <div className="nudge">
                <button
                  type="button"
                  aria-label="Move up"
                  disabled={index === 0}
                  onClick={() => void player.movePlaylistTrack(playlist.id, index, index - 1)}
                >
                  Up
                </button>
                <button
                  type="button"
                  aria-label="Move down"
                  disabled={index === playlist.trackIds.length - 1}
                  onClick={() => void player.movePlaylistTrack(playlist.id, index, index + 1)}
                >
                  Down
                </button>
                <button type="button" aria-label="Remove from playlist" onClick={() => void player.removeFromPlaylist(playlist.id, index)}>
                  Remove
                </button>
              </div>
            </li>
          )
        })}
      </ul>
      <button type="button" className="text-btn danger" onClick={() => void player.deletePlaylistById(playlist.id).then(() => setOpenId(null))}>
        Delete playlist
      </button>
      {adding && (
        <div className="stack card">
          <h3>Add to {playlist.name}</h3>
          {player.tracks.map((track) => (
            <button key={track.id} type="button" onClick={() => void player.addToPlaylist(playlist.id, [track.id])}>
              {track.title}
            </button>
          ))}
          <button type="button" onClick={() => setAdding(false)}>
            Done
          </button>
        </div>
      )}
    </section>
  )
}
