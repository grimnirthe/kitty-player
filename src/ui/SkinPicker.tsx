import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { usePlayer } from '../player/PlayerContext'
import { isSkinId, SKIN_IDS, SKIN_LABEL, SKIN_SWATCH, skinFromGenre, type SkinId } from '../skins'

const SKIN_KEY = 'kitty-skin'
const AUTO_KEY = 'kitty-skin-auto'

function readSkin(): SkinId {
  try {
    const stored = localStorage.getItem(SKIN_KEY)
    if (isSkinId(stored)) return stored
  } catch {
    // Private browsing can refuse storage.
  }
  return 'original'
}

function readAuto(): boolean {
  try {
    return localStorage.getItem(AUTO_KEY) === '1'
  } catch {
    return false
  }
}

const SkinControls = createContext<{
  active: SkinId
  setManual: (skin: SkinId) => void
  auto: boolean
  setAuto: (on: boolean) => void
} | null>(null)

export function SkinTheme({ children }: { children: ReactNode }) {
  const player = usePlayer()
  const [manual, setManual] = useState<SkinId>(readSkin)
  const [auto, setAuto] = useState(readAuto)
  const genre = player.status === 'idle' ? '' : player.currentTrack?.genre
  const active = (auto ? skinFromGenre(genre) : null) ?? manual

  useEffect(() => {
    document.documentElement.dataset.skin = active === 'original' ? '' : active
    const theme = document.querySelector('meta[name="theme-color"]')
    const bg = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim()
    if (theme && bg) theme.setAttribute('content', bg)
  }, [active])

  useEffect(() => {
    try {
      localStorage.setItem(SKIN_KEY, manual)
      localStorage.setItem(AUTO_KEY, auto ? '1' : '0')
    } catch {
      // Ignore.
    }
  }, [manual, auto])

  return <SkinControls.Provider value={{ active, setManual, auto, setAuto }}>{children}</SkinControls.Provider>
}

export function SkinPicker() {
  const controls = useContext(SkinControls)
  if (!controls) return null
  return (
    <div className="skin-picker" data-testid="skin-picker">
      <div className="skin-swatches" role="listbox" aria-label="Skin">
        {SKIN_IDS.map((id) => (
          <button
            key={id}
            type="button"
            role="option"
            aria-selected={controls.active === id}
            aria-label={SKIN_LABEL[id]}
            title={SKIN_LABEL[id]}
            data-testid={`skin-${id}`}
            className={controls.active === id ? 'on' : ''}
            style={{ background: SKIN_SWATCH[id] }}
            onClick={() => controls.setManual(id)}
          />
        ))}
      </div>
      <label className="skin-auto">
        <input
          type="checkbox"
          data-testid="skin-auto"
          checked={controls.auto}
          onChange={(event) => controls.setAuto(event.target.checked)}
        />
        Auto skin
      </label>
    </div>
  )
}
