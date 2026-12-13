import { useEffect, useRef, useState, type ReactNode } from 'react'
import { usePlayer } from '../player/PlayerContext'
import type { Track } from '../types'

export function CatMark({ className = '' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 64 64" aria-hidden="true">
      <path d="M10 28 18 8l12 14L42 8l8 20" fill="#9b5cff" />
      <circle cx="32" cy="38" r="18" fill="#c9a6ff" />
      <circle cx="25" cy="36" r="2.4" fill="#1a1028" />
      <circle cx="39" cy="36" r="2.4" fill="#1a1028" />
      <path d="M29 42c1.4 1.6 4.6 1.6 6 0" fill="none" stroke="#1a1028" strokeWidth="2" strokeLinecap="round" />
    </svg>
  )
}

export function PawIcon() {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true">
      <circle cx="18" cy="22" r="7" />
      <circle cx="32" cy="14" r="7" />
      <circle cx="46" cy="22" r="7" />
      <ellipse cx="32" cy="40" rx="14" ry="12" />
    </svg>
  )
}

export function Cover({
  track,
  className,
}: {
  track: Pick<Track, 'id' | 'hasArt' | 'title'> | null
  className?: string
}) {
  const player = usePlayer()
  const playerRef = useRef(player)
  playerRef.current = player
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    let alive = true
    if (!track?.hasArt) {
      setUrl(null)
      return
    }
    void playerRef.current.artUrlFor(track.id).then((next) => {
      if (!alive) return
      setUrl(next)
      if (next) playerRef.current.noteArtwork(track.id)
    })
    return () => {
      alive = false
    }
  }, [track?.hasArt, track?.id])

  const classes = ['cover', className].filter(Boolean).join(' ')
  if (!url) {
    return (
      <span className={`placeholder ${classes}`}>
        <CatMark />
      </span>
    )
  }
  return <img className={classes} src={url} alt="" />
}

export function Sheet({
  title,
  onClose,
  children,
}: {
  title: string
  onClose: () => void
  children: ReactNode
}) {
  return (
    <div className="sheet-back" onClick={onClose} role="presentation">
      <div
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="sheet-bar">
          <h2>{title}</h2>
          <button type="button" onClick={onClose}>
            Close
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}
