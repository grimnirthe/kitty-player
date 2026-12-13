import { useEffect, useState } from 'react'
import { formatBytes } from './lib/format'
import { PlayerProvider, usePlayer } from './player/PlayerContext'
import { listenForAppUpdate } from './pwa'
import { CatMark } from './ui/bits'
import { LibraryView } from './ui/LibraryView'
import { NowPlaying } from './ui/NowPlaying'
import { PlaylistsView } from './ui/PlaylistsView'
import { QueueView } from './ui/QueueView'
import { SunoView } from './ui/SunoView'
import { Sheet } from './ui/bits'

type Tab = 'library' | 'playlists' | 'suno' | 'queue'

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

function isStandalone(): boolean {
  return window.matchMedia('(display-mode: standalone)').matches
}

export function App() {
  return (
    <PlayerProvider>
      <Shell />
    </PlayerProvider>
  )
}

function Shell() {
  const player = usePlayer()
  const [tab, setTab] = useState<Tab>('library')
  const [now, setNow] = useState(false)
  const [setup, setSetup] = useState(false)
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null)
  const [hideInstall, setHideInstall] = useState(() => localStorage.getItem('kitty-install-dismissed') === '1')
  const [update, setUpdate] = useState<(() => void) | null>(null)

  useEffect(() => listenForAppUpdate((apply) => setUpdate(() => apply)), [])

  useEffect(() => {
    const onPrompt = (event: Event) => {
      event.preventDefault()
      setInstallEvent(event as BeforeInstallPromptEvent)
    }
    window.addEventListener('beforeinstallprompt', onPrompt)
    return () => window.removeEventListener('beforeinstallprompt', onPrompt)
  }, [])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target
      if (target instanceof HTMLElement && target.closest('input, textarea')) return
      if (event.key === ' ') {
        event.preventDefault()
        void player.toggle()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [player])

  const showInstall = !hideInstall && !isStandalone()

  return (
    <div className="app">
      <header className="top">
        <div className="brand">
          <CatMark className="logo" />
          <div>
            <p className="eyebrow">chaos kitty</p>
            <h1>Kitty Player</h1>
          </div>
        </div>
        <button type="button" className="icon-btn" data-testid="setup-open" onClick={() => setSetup(true)}>
          Phone setup
        </button>
      </header>

      {player.needsGrant && (
        <div className="banner" data-testid="permission-banner">
          <p>Chrome needs permission again for linked songs. Copies saved on this phone are ready.</p>
          <button type="button" onClick={() => void player.regrant()}>
            Allow music access
          </button>
        </div>
      )}
      {player.needsTap && (
        <div className="banner">
          <p>Tap play to keep the queue going.</p>
        </div>
      )}
      {showInstall && (
        <div className="banner">
          <p>Add Kitty Player to your home screen so it keeps playing with the screen off. In Chrome: menu, then Install app.</p>
          <div className="add-row">
            {installEvent && (
              <button
                type="button"
                onClick={() => {
                  void installEvent.prompt()
                  setHideInstall(true)
                  localStorage.setItem('kitty-install-dismissed', '1')
                }}
              >
                Install
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setHideInstall(true)
                localStorage.setItem('kitty-install-dismissed', '1')
              }}
            >
              Not now
            </button>
          </div>
        </div>
      )}
      {update && (
        <div className="banner">
          <p>A new version is ready. It won’t reload until you say so.</p>
          <button type="button" onClick={update}>
            Update
          </button>
        </div>
      )}

      <main className="main">
        {!player.ready && <p className="hint">Waking up the basket…</p>}
        {player.ready && tab === 'library' && <LibraryView />}
        {player.ready && tab === 'playlists' && <PlaylistsView />}
        {player.ready && tab === 'suno' && <SunoView />}
        {player.ready && tab === 'queue' && <QueueView />}
      </main>

      <footer className="dock">
        {player.activeSunoId && tab !== 'suno' && (
          <button type="button" className="suno-strip" onClick={() => setTab('suno')}>
            Suno player is open. Local songs stay paused.
          </button>
        )}
        {player.currentTrack && (
          <button type="button" className="mini" onClick={() => setNow(true)}>
            <span>
              <strong data-testid="mini-title">{player.currentTrack.title}</strong>
              <em>{player.status === 'playing' ? 'Playing' : 'Paused'}</em>
            </span>
            <span
              className="mini-play"
              onClick={(event) => {
                event.stopPropagation()
                void player.toggle()
              }}
            >
              {player.status === 'playing' ? 'Pause' : 'Play'}
            </span>
          </button>
        )}
        <nav className="tabs">
          {(
            [
              ['library', 'Library'],
              ['playlists', 'Playlists'],
              ['suno', 'Suno'],
              ['queue', 'Queue'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              data-testid={`tab-${id}`}
              className={tab === id ? 'on' : ''}
              onClick={() => setTab(id)}
            >
              {label}
              {id === 'queue' && player.queue.ids.length > 0 ? ` ${player.queue.ids.length}` : ''}
            </button>
          ))}
        </nav>
        <p className="dock-meta">
          {player.storageBytes != null ? `${formatBytes(player.storageBytes)} in this browser` : 'On this phone'}
          {player.busy ? ` · ${player.busy}` : ''}
        </p>
      </footer>

      {now && player.currentTrack && <NowPlaying onClose={() => setNow(false)} />}
      {player.toast && (
        <div className="toast" role="status" data-testid="toast">
          {player.toast}
        </div>
      )}
      {setup && (
        <Sheet title="Keep it playing" onClose={() => setSetup(false)}>
          <div className="setup">
            <p>On a Moto G, install from Chrome, then tell Android not to put Kitty Player to sleep.</p>
            <ol>
              <li>Open this page in Chrome. Tap the menu (three dots), then Install app. If that row is missing, choose Add to Home screen.</li>
              <li>Open Kitty Player from the new home screen icon.</li>
              <li>Settings → Apps → See all apps → Kitty Player → App battery usage → Unrestricted. On older Android it is Settings → Battery → Battery optimization → Kitty Player → Don’t optimize.</li>
              <li>Turn off Pause app activity if unused.</li>
              <li>Leave Battery saver and Extreme power saver off while you listen. In recent apps, lock Kitty Player so a swipe doesn’t close it.</li>
            </ol>
            <p>Lock-screen and Bluetooth buttons use the phone’s media controls. Local songs are lined up before the current one ends. Suno songs stay in Suno’s player and do not join that queue.</p>
          </div>
        </Sheet>
      )}
    </div>
  )
}
