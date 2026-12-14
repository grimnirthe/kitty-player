import { useEffect, useRef, useState, type PointerEvent, type RefObject } from 'react'

type Drag = { from: number; over: number }

export function reorderRows<T>(list: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return list
  const next = list.slice()
  const [item] = next.splice(from, 1)
  next.splice(to, 0, item)
  return next
}

export function useReorderDrag(): {
  listRef: RefObject<HTMLUListElement | null>
  drag: Drag | null
  gripProps: (origin: number, position: number, onDrop: (from: number, to: number) => void) => {
    onPointerDown: (event: PointerEvent<HTMLButtonElement>) => void
    onPointerMove: (event: PointerEvent<HTMLButtonElement>) => void
    onPointerUp: (event: PointerEvent<HTMLButtonElement>) => void
    onPointerCancel: () => void
  }
} {
  const listRef = useRef<HTMLUListElement>(null)
  const dragRef = useRef<Drag | null>(null)
  const pointerY = useRef(0)
  const frame = useRef(0)
  const [drag, setDrag] = useState<Drag | null>(null)

  const indexAt = (y: number) => {
    const rows = listRef.current?.querySelectorAll<HTMLElement>('[data-reorder-pos]')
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

  const gripProps = (origin: number, position: number, onDrop: (from: number, to: number) => void) => ({
    onPointerDown: (event: PointerEvent<HTMLButtonElement>) => {
      if (event.button !== 0) return
      event.currentTarget.setPointerCapture(event.pointerId)
      dragRef.current = { from: origin, over: position }
      pointerY.current = event.clientY
      setDrag({ from: origin, over: position })
      startScroll()
    },
    onPointerMove: (event: PointerEvent<HTMLButtonElement>) => {
      const current = dragRef.current
      if (!current) return
      pointerY.current = event.clientY
      const over = indexAt(event.clientY)
      if (over !== current.over) {
        current.over = over
        setDrag({ from: current.from, over })
      }
    },
    onPointerUp: (event: PointerEvent<HTMLButtonElement>) => {
      const current = dragRef.current
      if (!current) return
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId)
      }
      dragRef.current = null
      stopScroll()
      setDrag(null)
      if (current.from !== current.over) onDrop(current.from, current.over)
    },
    onPointerCancel: () => {
      dragRef.current = null
      stopScroll()
      setDrag(null)
    },
  })

  return { listRef, drag, gripProps }
}

export function RowControls({
  removeLabel,
  onRemove,
  gripTestId,
  gripProps,
}: {
  removeLabel: string
  onRemove: () => void
  gripTestId?: string
  gripProps: {
    onPointerDown: (event: PointerEvent<HTMLButtonElement>) => void
    onPointerMove: (event: PointerEvent<HTMLButtonElement>) => void
    onPointerUp: (event: PointerEvent<HTMLButtonElement>) => void
    onPointerCancel: () => void
  }
}) {
  return (
    <div className="queue-actions">
      <button type="button" className="queue-x" aria-label={removeLabel} onClick={onRemove}>
        ×
      </button>
      <button type="button" className="grip" aria-label="Drag to reorder" data-testid={gripTestId} {...gripProps}>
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
  )
}
