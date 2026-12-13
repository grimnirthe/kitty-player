import { displayArtist } from '../lib/group'
import { usePlayer } from '../player/PlayerContext'
import { Cover } from './bits'

export function QueueView() {
  const player = usePlayer()
  const byId = new Map(player.tracks.map((track) => [track.id, track]))
  if (player.queue.ids.length === 0) {
    return (
      <section className="view">
        <div className="empty">
          <p>The queue is clear.</p>
          <p>Play a song, an album, or a playlist and the next one lines up here.</p>
        </div>
      </section>
    )
  }
  return (
    <section className="view">
      <div className="add-row">
        <button type="button" className="big ghost" onClick={player.clearQueue}>
          Clear queue
        </button>
      </div>
      <ul className="list">
        {player.queue.ids.map((id, index) => {
          const track = byId.get(id)
          if (!track) return null
          const current = index === player.queue.index
          return (
            <li key={`${id}-${index}`} className={current ? 'row playing' : 'row'} data-testid={`queue-${index}`}>
              <button type="button" className="row-main" onClick={() => void player.playTrack(id, player.queue.ids)}>
                <Cover track={track} />
                <span>
                  <span className="row-title">
                    {current ? 'Now · ' : ''}
                    {track.title}
                  </span>
                  <span className="row-sub">{displayArtist(track)}</span>
                </span>
              </button>
              <div className="nudge">
                <button type="button" aria-label="Move up" disabled={index === 0} onClick={() => player.moveQueue(index, index - 1)}>
                  Up
                </button>
                <button
                  type="button"
                  aria-label="Move down"
                  disabled={index === player.queue.ids.length - 1}
                  onClick={() => player.moveQueue(index, index + 1)}
                >
                  Down
                </button>
                <button type="button" aria-label="Remove from queue" onClick={() => player.removeFromQueue(index)}>
                  Remove
                </button>
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
