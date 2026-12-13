import { useEffect, useRef, useState } from 'react'
import { displayArtist } from '../lib/group'
import { usePlayer } from '../player/PlayerContext'
import { Cover } from './bits'

type Drag = { from: number; over: number }

function reorder<T>(list: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return list
  const next = list.slice()
  const [item] = next.splice(from, 1)
  next.splice(to, 0, item)
  return next
}

export function QueueView() {
  const player = usePlayer()
  const listRef = useRef<HTMLUListElement>(null)
  const dragRef = useRef<Drag | null>(null)
  const pointerY = useRef(0)
  const frame = useRef(0)
  const [drag, setDrag] = useState<Drag | null>(null)
  const byId = new Map(player.tracks.map((track) => [track.id, track]))
  const entries = player.queue.ids.map((id, origin) => ({ id, origin }))
  const shown = drag ? reorder(entries, drag.from, drag.over) : entries

  const indexAt = (y: number) => {
    const rows = listRef.current?.querySelectorAll<HTMLElement>('[data-queue-pos]')
    if (!rows || rows.length === 0) return 0
    for (let i = 0; i < rows.length; i += 1) {
      const rect = rows[i].getBoundingClientRect()
      if (y < rect.top + rect.height / 2) return i
    }
    return rows.length - 1
  }

  const stopScroll = () => {
    if (frame.current) cancelAnimationFrame(frame.current)
    frame.current = 0
  }

  useEffect(() => stopScroll, [])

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

  const startScroll = () => {
    stopScroll()
    const tick = () => {
      const current = dragRef.current
      const scroller = listRef.current?.closest('.main')
      if (!current || !scroller) return
      const rect = scroller.getBoundingClientRect()
      const y = pointerY.current
      const edge = 72
      let delta = 0
      if (y < rect.top + edge) delta = -Math.max(4, Math.ceil((rect.top + edge - y) / 6))
      else if (y > rect.bottom - edge) delta = Math.max(4, Math.ceil((y - (rect.bottom - edge)) / 6))
      if (delta) scroller.scrollTop += delta
      const over = indexAt(y)
      if (over !== current.over) {
        current.over = over
        setDrag({ from: current.from, over })
      }
      frame.current = requestAnimationFrame(tick)
    }
    frame.current = requestAnimationFrame(tick)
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
              data-queue-pos={position}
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
              <div className="queue-actions">
                <button
                  type="button"
                  className="queue-x"
                  aria-label="Remove from queue"
                  onClick={() => player.removeFromQueue(entry.origin)}
                >
                  ×
                </button>
                <button
                  type="button"
                  className="grip"
                  aria-label="Drag to reorder"
                  data-testid={`grip-${entry.origin}`}
                  onPointerDown={(event) => {
                    if (event.button !== 0) return
                    event.currentTarget.setPointerCapture(event.pointerId)
                    dragRef.current = { from: entry.origin, over: position }
                    pointerY.current = event.clientY
                    setDrag({ from: entry.origin, over: position })
                    startScroll()
                  }}
                  onPointerMove={(event) => {
                    const current = dragRef.current
                    if (!current) return
                    pointerY.current = event.clientY
                    const over = indexAt(event.clientY)
                    if (over !== current.over) {
                      current.over = over
                      setDrag({ from: current.from, over })
                    }
                  }}
                  onPointerUp={(event) => {
                    const current = dragRef.current
                    if (!current) return
                    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
                      event.currentTarget.releasePointerCapture(event.pointerId)
                    }
                    dragRef.current = null
                    stopScroll()
                    setDrag(null)
                    if (current.from !== current.over) player.moveQueue(current.from, current.over)
                  }}
                  onPointerCancel={() => {
                    dragRef.current = null
                    stopScroll()
                    setDrag(null)
                  }}
                >
                  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                    <circle cx="9" cy="7" r="1.5" fill="currentColor" />
                    <circle cx="15" cy="7" r="1.5" fill="currentColor" />
                    <circle cx="9" cy="12" r="1.5" fill="currentColor" />
                    <circle cx="15" cy="12" r="1.5" fill="currentColor" />
                    <circle cx="9" cy="17" r="1.5" fill="currentColor" />
                    <circle cx="15" cy="17" r="1.5" fill="currentColor" />
                  </svg>
                </button>
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
