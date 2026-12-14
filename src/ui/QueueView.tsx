import { displayArtist } from '../lib/group'
import { usePlayer } from '../player/PlayerContext'
import { Cover } from './bits'
import { reorderRows, RowControls, useReorderDrag } from './rowControls'

export function QueueView() {
  const player = usePlayer()
  const { listRef, drag, gripProps } = useReorderDrag()
  const byId = new Map(player.tracks.map((track) => [track.id, track]))
  const entries = player.queue.ids.map((id, origin) => ({ id, origin }))
  const shown = drag ? reorderRows(entries, drag.from, drag.over) : entries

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
      <ul className="list" ref={listRef}>
        {shown.map((entry, position) => {
          const track = byId.get(entry.id)
          if (!track) return null
          const current = entry.origin === player.queue.index
          const dragging = drag?.from === entry.origin
          return (
            <li
              key={`${entry.id}-${entry.origin}`}
              className={dragging ? 'row dragging' : current ? 'row playing' : 'row'}
              data-testid={`queue-${position}`}
              data-reorder-pos={position}
            >
              <button type="button" className="row-main" onClick={() => void player.playTrack(entry.id, player.queue.ids)}>
                <Cover track={track} />
                <span>
                  <span className="row-title">
                    {current ? 'Now · ' : ''}
                    {track.title}
                  </span>
                  <span className="row-sub">{displayArtist(track)}</span>
                </span>
              </button>
              <RowControls
                removeLabel="Remove from queue"
                onRemove={() => player.removeFromQueue(entry.origin)}
                gripTestId={`grip-${entry.origin}`}
                gripProps={gripProps(entry.origin, position, player.moveQueue)}
              />
            </li>
          )
        })}
      </ul>
    </section>
  )
}
