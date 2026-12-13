import { useState } from 'react'
import { usePlayer } from '../player/PlayerContext'
import { sunoSource } from '../sources/suno'

function httpsUrl(value: string | null): string | null {
  if (!value) return null
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' || url.username || url.password) return null
    return url.toString()
  } catch {
    return null
  }
}

export function SunoView() {
  const player = usePlayer()
  const [link, setLink] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [rename, setRename] = useState('')
  const active = player.suno.find((song) => song.id === player.activeSunoId) ?? null
  const embed = active ? sunoSource.embedUrl(active.id) : null
  const art = httpsUrl(active?.artworkUrl ?? null)

  return (
    <section className="view">
      <p className="notice" data-testid="suno-notice">
        {sunoSource.notice}
      </p>
      <form
        className="stack"
        onSubmit={(event) => {
          event.preventDefault()
          void player.addSunoLink(link).then((message) => {
            setError(message)
            if (!message) setLink('')
          })
        }}
      >
        <label htmlFor="suno-link">Suno song link</label>
        <input
          id="suno-link"
          data-testid="suno-input"
          inputMode="url"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          placeholder="https://suno.com/song/…"
          value={link}
          onChange={(event) => setLink(event.target.value)}
        />
        <button type="submit" className="big" data-testid="suno-add">
          Add to Suno shelf
        </button>
        {error && (
          <p className="hint error" data-testid="suno-error">
            {error}
          </p>
        )}
      </form>

      {active && embed && (
        <div className="suno-player">
          <div className="detail-head">
            {art && <img src={art} alt="" referrerPolicy="no-referrer" />}
            <h2>{active.title}</h2>
            {active.author && <p>{active.author}</p>}
            {active.titleIsFallback && (
              <p className="hint">Suno didn’t share a title. You can rename it.</p>
            )}
            <form
              className="add-row"
              onSubmit={(event) => {
                event.preventDefault()
                void player.renameSuno(active.id, rename)
                setRename('')
              }}
            >
              <input
                value={rename}
                placeholder="Rename"
                onChange={(event) => setRename(event.target.value)}
              />
              <button type="submit">Save</button>
            </form>
          </div>
          <iframe
            data-testid="suno-frame"
            title="Suno player"
            src={embed}
            allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
            referrerPolicy="strict-origin-when-cross-origin"
          />
          <button type="button" className="text-btn" onClick={player.closeSuno}>
            Close Suno player
          </button>
        </div>
      )}

      {player.suno.length === 0 && (
        <div className="empty">
          <p>No Suno songs yet.</p>
          <p>Paste a link. Kitty Player opens Suno’s player and does not download the audio.</p>
        </div>
      )}
      <ul className="list">
        {player.suno.map((song) => (
          <li key={song.id} className="row" data-testid={`suno-${song.id}`}>
            <button type="button" className="row-main" onClick={() => player.openSuno(song.id)}>
              <span>
                <span className="row-title">{song.title}</span>
                <span className="row-sub">{song.author || 'Suno embed'}</span>
              </span>
            </button>
            <button type="button" className="icon-btn" aria-label={`Remove ${song.title}`} onClick={() => void player.removeSuno(song.id)}>
              Remove
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
