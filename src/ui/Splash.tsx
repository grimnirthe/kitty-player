import { useEffect, useRef, useState } from 'react'
import { assetUrl } from '../lib/assetUrl'
import { isKittyNative } from '../native/playback'

let splashConsumed = false
const SPLASH_KEY = 'kitty-splash-shown'

export function shouldShowSplash(): boolean {
  if (splashConsumed) return false
  try {
    if (sessionStorage.getItem(SPLASH_KEY) === '1') return false
  } catch {
    // Private mode can block session storage. The in-memory flag still applies.
  }
  return true
}

export function LaunchSplash({ onDone }: { onDone: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const finished = useRef(false)
  const [fading, setFading] = useState(false)

  const finish = () => {
    if (finished.current) return
    finished.current = true
    splashConsumed = true
    try {
      sessionStorage.setItem(SPLASH_KEY, '1')
    } catch {
      // The in-memory flag still hides the intro until the page is really reloaded.
    }
    const video = videoRef.current
    if (video) {
      video.pause()
      if (isKittyNative()) {
        video.removeAttribute('src')
        video.load()
      }
    }
    setFading(true)
  }

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    const onTime = () => {
      if (video.currentTime >= 3) finish()
    }
    video.addEventListener('timeupdate', onTime)
    const start = async () => {
      if (isKittyNative()) {
        video.muted = true
        try {
          await video.play()
        } catch {
          finish()
        }
        return
      }
      try {
        video.muted = false
        await video.play()
      } catch {
        try {
          video.muted = true
          await video.play()
        } catch {
          finish()
        }
      }
    }
    void start()
    const cap = window.setTimeout(finish, 3600)
    return () => {
      video.removeEventListener('timeupdate', onTime)
      window.clearTimeout(cap)
    }
  }, [])

  useEffect(() => {
    if (!fading) return
    const timer = window.setTimeout(onDone, 480)
    return () => window.clearTimeout(timer)
  }, [fading, onDone])

  return (
    <button
      type="button"
      className={fading ? 'splash out' : 'splash'}
      data-testid="splash"
      aria-label="Skip intro"
      onClick={finish}
    >
      <video
        ref={videoRef}
        poster={assetUrl('splash/aurora.webp')}
        playsInline
        loop
        preload="auto"
        src={assetUrl('splash/aurora.mp4')}
      />
    </button>
  )
}
