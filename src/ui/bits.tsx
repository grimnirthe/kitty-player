import { useEffect, useRef, useState, type ReactNode } from 'react'
import { assetUrl } from '../lib/assetUrl'
import { usePlayer } from '../player/PlayerContext'
import type { Track } from '../types'

export function CatMark({ className = '' }: { className?: string }) {
  return <img className={`mark ${className}`} src={assetUrl('kitty-face.png')} alt="" />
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
  track: Pick<Track, 'id' | 'hasArt' | 'title' | 'nativeUri'> | null
  className?: string
}) {
  const player = usePlayer()
  const playerRef = useRef(player)
  playerRef.current = player
  const holder = useRef<HTMLSpanElement>(null)
  const [visible, setVisible] = useState(false)
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    const node = holder.current
    if (!node) return
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) setVisible(true)
      },
      { rootMargin: '240px' },
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [track?.id])
  useEffect(() => {
    let alive = true
    if (!visible || !track?.id) return
    if (!track.hasArt && !track.nativeUri) {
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
  }, [visible, track?.hasArt, track?.id, track?.nativeUri])

  const classes = ['cover', className].filter(Boolean).join(' ')
  return (
    <span ref={holder} className={url ? classes : `placeholder ${classes}`}>
      {url ? <img src={url} alt="" /> : <CatMark />}
    </span>
  )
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
