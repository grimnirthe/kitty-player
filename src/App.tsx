import { useEffect, useRef, useState } from 'react'
import { formatBytes } from './lib/format'
import { filesFromInput } from './lib/pickers'
import { PlayerProvider, usePlayer } from './player/PlayerContext'
import { listenForAppUpdate } from './pwa'
import { CatMark } from './ui/bits'
import { LibraryView } from './ui/LibraryView'
import { NowPlaying } from './ui/NowPlaying'
import { isKittyNative, nativePlayback } from './native/playback'
import { LaunchSplash, shouldShowSplash } from './ui/Splash'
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
  const [splash, setSplash] = useState(false)
  const nowRef = useRef(false)
  nowRef.current = now
  const [setup, setSetup] = useState(false)
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null)
  const [hideInstall, setHideInstall] = useState(() => localStorage.getItem('kitty-install-dismissed') === '1')
  const [update, setUpdate] = useState<(() => void) | null>(null)
  const [crashNote, setCrashNote] = useState('')
  const [crashLog, setCrashLog] = useState('')
  const reimportRef = useRef<HTMLInputElement>(null)

  useEffect(() => listenForAppUpdate((apply) => setUpdate(() => apply)), [])

  useEffect(() => {
    let cancel = false
    const decide = async () => {
      if (!shouldShowSplash()) return
      if (isKittyNative()) {
        try {
          if (await nativePlayback.playerAlive()) return
        } catch {
          // Show the intro when the player check cannot run.
        }
      }
      if (!cancel) setSplash(true)
    }
    void decide()
    return () => {
      cancel = true
    }
  }, [])

  const copyCrashLog = async () => {
    const text = (await nativePlayback.copyDebugLog()).trim() || 'No crash log yet.'
    setCrashLog(text)
    try {
      await navigator.clipboard.writeText(text)
      setCrashNote('Copied. Paste it into a message.')
    } catch {
      setCrashNote('Select the log below and copy it.')
    }
  }

  useEffect(() => {
    const onHide = () => document.documentElement.classList.toggle('is-hidden', document.hidden)
    onHide()
    document.addEventListener('visibilitychange', onHide)
    return () => document.removeEventListener('visibilitychange', onHide)
  }, [])

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const onDown = (event: PointerEvent) => {
      const target = event.target
      if (!(target instanceof Element) || !target.closest('button')) return
      const paw = document.createElement('span')
      paw.className = 'paw-ripple'
      paw.style.left = `${event.clientX}px`
      paw.style.top = `${event.clientY}px`
      document.body.append(paw)
      paw.addEventListener('animationend', () => paw.remove())
    }
    document.addEventListener('pointerdown', onDown)
    return () => document.removeEventListener('pointerdown', onDown)
  }, [])

  useEffect(() => {
    const onPop = () => {
      if (nowRef.current) setNow(false)
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  const openNow = () => {
    if (nowRef.current) return
    history.pushState({ kittyNow: true }, '')
    setNow(true)
  }

  const closeNow = () => {
    if (!nowRef.current) return
    setNow(false)
    if (history.state?.kittyNow) history.back()
  }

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

  const tabs = [
    ['library', 'Library'],
    ['playlists', 'Playlists'],
    ['suno', 'Suno'],
    ['queue', 'Queue'],
  ] as const
  const tabIndex = Math.max(0, tabs.findIndex(([id]) => id === tab))

  return (
    <div className="app">
      <div className="stars" aria-hidden="true" />
      {splash && <LaunchSplash onDone={() => setSplash(false)} />}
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

      {player.linkedCount > 0 && (
        <div className="banner" data-testid="reimport-banner">
          <p>
            {player.linkedCount} songs are linked to files, so Chrome asks for each one. Re-import them into Kitty
            Player. Playlists stay as they are.
          </p>
          <button
            type="button"
            data-testid="reimport"
            disabled={Boolean(player.importing)}
            onClick={() => reimportRef.current?.click()}
          >
            Re-import into app storage
          </button>
          <input
            ref={(node) => {
              reimportRef.current = node
              if (node) {
                node.setAttribute('webkitdirectory', '')
                node.setAttribute('directory', '')
              }
            }}
            className="file-input"
            data-testid="reimport-input"
            type="file"
            multiple
            onChange={(event) => {
              const files = filesFromInput(event.target.files)
              event.target.value = ''
              void player.reimportFiles(files)
            }}
          />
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
          <div className="mini">
            <button type="button" className="mini-open" data-testid="mini-open" aria-label="Open now playing" onClick={openNow}>
              <strong data-testid="mini-title">{player.currentTrack.title}</strong>
              <em>{player.status === 'playing' ? 'Playing' : 'Paused'}</em>
            </button>
            <div className="mini-controls">
              <button type="button" data-testid="mini-prev" aria-label="Previous" onClick={() => player.prev()}>
                Prev
              </button>
              <button
                type="button"
                className="mini-play"
                data-testid="mini-play"
                aria-label={player.status === 'playing' ? 'Pause' : 'Play'}
                onClick={() => void player.toggle()}
              >
                {player.status === 'playing' ? 'Pause' : 'Play'}
              </button>
              <button type="button" data-testid="mini-next" aria-label="Next" onClick={() => player.next()}>
                Next
              </button>
            </div>
          </div>
        )}
        <nav className="tabs" style={{ ['--tab' as string]: tabIndex }}>
          <span className="tab-pill" aria-hidden="true" />
          {tabs.map(([id, label]) => (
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
          {isKittyNative()
            ? `${player.tracks.length} ${player.tracks.length === 1 ? 'song' : 'songs'}`
            : `${formatBytes(player.libraryBytes)} in app storage`}
        </p>
      </footer>

      {now && player.currentTrack && <NowPlaying onClose={closeNow} />}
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
            <button
              type="button"
              data-testid="viz-toggle"
              aria-pressed={player.visualizer}
              onClick={() => player.setVisualizer(!player.visualizer)}
            >
              Cover visualizer: {player.visualizer ? 'On' : 'Off'}
            </button>
            <p>Off by default. Turning it on routes sound through the browser’s audio graph, which can stop playback when the screen is off. Turn it off to use the normal player again.</p>
            {isKittyNative() && (
              <>
                <button type="button" data-testid="copy-crash-log" onClick={() => void copyCrashLog()}>
                  Copy crash log
                </button>
                {crashNote && <p>{crashNote}</p>}
                {crashLog && <pre className="hint">{crashLog}</pre>}
              </>
            )}
          </div>
        </Sheet>
      )}
    </div>
  )
}
