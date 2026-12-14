import { useEffect, useRef, useState } from 'react'
import { formatTime } from '../lib/format'
import { displayAlbum, displayArtist } from '../lib/group'
import { usePlayer } from '../player/PlayerContext'
import { localSource } from '../sources/local'
import { Cover, PawIcon } from './bits'

function PointyEars() {
  return (
    <div className="ears" aria-hidden="true">
      <svg className="ear" viewBox="0 0 170 130">
        <path className="ear-outer" d="M8 130 L62 4 Q70 -4 80 6 L164 130 Z" />
        <path className="ear-inner" d="M44 130 L70 44 L128 130 Z" />
      </svg>
      <svg className="ear right" viewBox="0 0 170 130">
        <path className="ear-outer" d="M162 130 L108 4 Q100 -4 90 6 L6 130 Z" />
        <path className="ear-inner" d="M126 130 L100 44 L42 130 Z" />
      </svg>
    </div>
  )
}

function IconShuffle() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M10.59 9.17 5.41 4 4 5.41l5.17 5.17 1.42-1.41zM14.5 4l2.04 2.04L4 18.59 5.41 20 17.96 7.46 20 9.5V4h-5.5zm.33 9.41-1.41 1.41 3.13 3.13L14.5 20H20v-5.5l-2.04 2.04-3.13-3.13z" />
    </svg>
  )
}

function IconPrev() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M6 6h2.4v12H6zM19 6v12l-9.5-6z" />
    </svg>
  )
}

function IconNext() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M15.6 6H18v12h-2.4zM5 6l9.5 6L5 18z" />
    </svg>
  )
}

function IconRepeat() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M17 3l4 4-4 4V8.5H7A3.5 3.5 0 0 0 3.5 12H1.5A5.5 5.5 0 0 1 7 6.5h10zM7 21l-4-4 4-4v2.5h10a3.5 3.5 0 0 0 3.5-3.5h2A5.5 5.5 0 0 1 17 17.5H7z" />
    </svg>
  )
}

export function NowPlaying({ onClose }: { onClose: () => void }) {
  const player = usePlayer()
  const playerRef = useRef(player)
  playerRef.current = player
  const track = player.currentTrack
  const [scrub, setScrub] = useState<number | null>(null)
  const [artUrl, setArtUrl] = useState<string | null>(null)
  const [glow, setGlow] = useState('155, 92, 255')
  const [bars, setBars] = useState<number[]>(() => Array.from({ length: 22 }, () => 0.15))
  useEffect(() => {
    if (!track?.hasArt) {
      setArtUrl(null)
      setGlow('155, 92, 255')
      return
    }
    let alive = true
    void playerRef.current.artUrlFor(track.id).then((url) => {
      if (!alive) return
      setArtUrl(url)
      if (!url) return
      const img = new Image()
      img.onload = () => {
        const canvas = document.createElement('canvas')
        canvas.width = 8
        canvas.height = 8
        const ctx = canvas.getContext('2d', { willReadFrequently: true })
        if (!ctx) return
        ctx.drawImage(img, 0, 0, 8, 8)
        const data = ctx.getImageData(0, 0, 8, 8).data
        let r = 0
        let g = 0
        let b = 0
        let n = 0
        for (let i = 0; i < data.length; i += 4) {
          if (data[i + 3] < 24) continue
          r += data[i]
          g += data[i + 1]
          b += data[i + 2]
          n += 1
        }
        if (n > 0 && alive) setGlow(`${Math.round(r / n)}, ${Math.round(g / n)}, ${Math.round(b / n)}`)
      }
      img.src = url
    })
    return () => {
      alive = false
    }
  }, [track?.hasArt, track?.id])

  useEffect(() => {
    if (!player.visualizer) return
    let frame = 0
    let running = !document.hidden
    const tick = () => {
      if (running) {
        const levels = playerRef.current.sampleVisualizer()
        if (levels) setBars(levels)
      }
      frame = window.requestAnimationFrame(tick)
    }
    const onHide = () => {
      running = !document.hidden
    }
    document.addEventListener('visibilitychange', onHide)
    frame = window.requestAnimationFrame(tick)
    return () => {
      window.cancelAnimationFrame(frame)
      document.removeEventListener('visibilitychange', onHide)
    }
  }, [player.visualizer])

  if (!track) return null
  const shown = scrub ?? player.currentTime
  const repeatLabel =
    player.queue.repeat === 'one' ? 'Repeat one' : player.queue.repeat === 'all' ? 'Repeat all' : 'Repeat off'
  return (
    <div className="now">
      <button type="button" className="text-btn now-back" data-testid="now-back" aria-label="Back" onClick={onClose}>
        <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true">
          <path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      <div className="stage-slot">
        <div className={player.status === 'playing' ? 'stage playing' : 'stage'} style={{ ['--glow' as string]: glow }}>
          {artUrl && (
            <div className="art-blur" aria-hidden="true">
              <img src={artUrl} alt="" />
            </div>
          )}
          <div className="art-halo" aria-hidden="true" />
          <PointyEars />
          <div className="cover-frame">
            <Cover track={track} className="stage-art" />
            {player.visualizer && (
              <div className="viz" data-testid="viz-bars" aria-hidden="true">
                {bars.map((level, index) => (
                  <i key={index} style={{ height: `${Math.max(8, Math.round(level * 100))}%` }} />
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
      <h2 data-testid="now-title">{track.title}</h2>
      <p className="now-sub">
        <span className="now-artist">{displayArtist(track)}</span>
        <br />
        {displayAlbum(track)}
      </p>
      <label className="seek">
        <span className="sr-only">Seek</span>
        <input
          type="range"
          min={0}
          max={player.duration || 0}
          step={0.1}
          value={Math.min(shown, player.duration || 0)}
          onPointerDown={() => setScrub(player.currentTime)}
          onInput={(event) => setScrub(Number(event.currentTarget.value))}
          onPointerUp={(event) => {
            player.seek(Number(event.currentTarget.value))
            setScrub(null)
          }}
          onKeyUp={(event) => {
            if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
              player.seek(Number(event.currentTarget.value))
            }
          }}
          onBlur={() => setScrub(null)}
        />
        <span className="times">
          <span>{formatTime(shown)}</span>
          <span>{formatTime(player.duration)}</span>
        </span>
      </label>
      <div className="transport transport-main">
        <button
          type="button"
          className={player.queue.shuffle ? 'on' : ''}
          aria-pressed={player.queue.shuffle}
          aria-label="Shuffle"
          data-testid="shuffle"
          onClick={player.toggleShuffle}
        >
          <IconShuffle />
        </button>
        <button type="button" className="skip" data-testid="prev" aria-label="Previous" onClick={player.prev}>
          <IconPrev />
        </button>
        <button type="button" className="play" data-testid="play-toggle" aria-label={player.status === 'playing' ? 'Pause' : 'Play'} onClick={() => void player.toggle()}>
          {player.status === 'playing' ? <span className="pause-icon" /> : <PawIcon />}
        </button>
        <button type="button" className="skip" data-testid="next" aria-label="Next" onClick={player.next}>
          <IconNext />
        </button>
        <button
          type="button"
          className={player.queue.repeat !== 'off' ? 'on' : ''}
          aria-pressed={player.queue.repeat !== 'off'}
          aria-label={repeatLabel}
          data-testid="repeat"
          onClick={player.cycleRepeatMode}
        >
          <IconRepeat />
        </button>
      </div>
      <label className="volume">
        Volume
        <input
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={player.volume}
          onChange={(event) => player.setVolume(Number(event.target.value))}
        />
      </label>
      {player.needsTap && <p className="hint">Tap play to keep going. The phone paused the handoff.</p>}
      <p className="hint">{localSource.notice}</p>
    </div>
  )
}
