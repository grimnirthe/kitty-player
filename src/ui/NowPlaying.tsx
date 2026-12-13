import { useState } from 'react'
import { formatTime } from '../lib/format'
import { displayAlbum, displayArtist } from '../lib/group'
import { usePlayer } from '../player/PlayerContext'
import { localSource } from '../sources/local'
import { Cover, PawIcon } from './bits'

export function NowPlaying({ onClose }: { onClose: () => void }) {
  const player = usePlayer()
  const track = player.currentTrack
  const [scrub, setScrub] = useState<number | null>(null)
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
        <div className={player.status === 'playing' ? 'stage playing' : 'stage'}>
          <div className="ears" aria-hidden="true">
            <i className="ear">
              <span />
            </i>
            <i className="ear right">
              <span />
            </i>
          </div>
          <Cover track={track} className="stage-art" />
        </div>
      </div>
      <h2 data-testid="now-title">{track.title}</h2>
      <p className="now-sub">
        {displayArtist(track)}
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
        <button type="button" data-testid="prev" aria-label="Previous" onClick={player.prev}>
          Previous
        </button>
        <button type="button" className="play" data-testid="play-toggle" aria-label={player.status === 'playing' ? 'Pause' : 'Play'} onClick={() => void player.toggle()}>
          {player.status === 'playing' ? <span className="pause-icon" /> : <PawIcon />}
        </button>
        <button type="button" data-testid="next" aria-label="Next" onClick={player.next}>
          Next
        </button>
      </div>
      <div className="transport">
        <button
          type="button"
          className={player.queue.shuffle ? 'on' : ''}
          aria-pressed={player.queue.shuffle}
          data-testid="shuffle"
          onClick={player.toggleShuffle}
        >
          Shuffle
        </button>
        <button type="button" className={player.queue.repeat !== 'off' ? 'on' : ''} aria-pressed={player.queue.repeat !== 'off'} data-testid="repeat" onClick={player.cycleRepeatMode}>
          {repeatLabel}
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
