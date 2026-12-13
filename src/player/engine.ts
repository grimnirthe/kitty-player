export interface EngineHandlers {
  onEnded: () => void
  onTime: (current: number, duration: number) => void
  onPlaying: () => void
  onPaused: () => void
  onError: () => void
  onStall: () => void
}

const HAVE_FUTURE_DATA = 3

/**
 * Two audio elements. The standby one loads the next song while the active
 * one plays, then play() is called on it inside the ended event so Chrome
 * treats it as the same playback gesture. That is what keeps the queue from
 * stalling between tracks, including with the screen off.
 */
export class PlaybackEngine {
  private active: HTMLAudioElement
  private standby: HTMLAudioElement
  private volume = 1
  private currentUrl = ''
  private primedId: string | null = null
  private primedUrl: string | null = null
  private disposed = false
  private audioCtx: AudioContext | null = null
  private analyser: AnalyserNode | null = null
  private vizSources: MediaElementAudioSourceNode[] = []

  constructor(
    host: HTMLElement,
    private handlers: EngineHandlers,
  ) {
    this.active = this.mount(host)
    this.standby = this.mount(host)
    this.standby.volume = 0
  }

  private mount(host: HTMLElement): HTMLAudioElement {
    const el = document.createElement('audio')
    el.preload = 'auto'
    el.setAttribute('playsinline', 'true')
    this.wire(el)
    host.append(el)
    return el
  }

  private wire(el: HTMLAudioElement): void {
    el.addEventListener('ended', () => {
      if (this.disposed || el !== this.active) return
      this.handlers.onEnded()
    })
    el.addEventListener('timeupdate', () => {
      if (el !== this.active) return
      const duration = Number.isFinite(el.duration) ? el.duration : 0
      this.handlers.onTime(el.currentTime || 0, duration)
    })
    el.addEventListener('playing', () => {
      if (el !== this.active) return
      this.handlers.onPlaying()
    })
    el.addEventListener('pause', () => {
      if (el !== this.active || el.ended) return
      this.handlers.onPaused()
    })
    el.addEventListener('error', () => {
      if (el !== this.active || !el.getAttribute('src')) return
      this.handlers.onError()
    })
  }

  async playUrl(url: string): Promise<void> {
    if (this.disposed) return
    if (this.currentUrl === url && this.active.src && !this.active.error) {
      this.active.currentTime = 0
    } else {
      this.currentUrl = url
      this.active.src = url
    }
    this.active.volume = this.volume
    await this.active.play()
  }

  prime(id: string | null, url?: string): void {
    if (!id || !url) {
      this.primedId = null
      this.primedUrl = null
      this.standby.pause()
      this.standby.removeAttribute('src')
      this.standby.load()
      return
    }
    if (this.primedId === id && this.primedUrl === url) return
    this.primedId = id
    this.primedUrl = url
    this.standby.volume = 0
    this.standby.src = url
    this.standby.load()
  }

  /** Start the preloaded element immediately. Call from the ended handler. */
  takePrimed(id: string): boolean {
    if (this.primedId !== id || !this.primedUrl) return false
    if (this.standby.readyState < HAVE_FUTURE_DATA) return false
    const next = this.standby
    const prev = this.active
    this.active = next
    this.standby = prev
    this.currentUrl = this.primedUrl
    this.primedId = null
    this.primedUrl = null
    next.volume = this.volume
    const pending = next.play()
    prev.pause()
    prev.removeAttribute('src')
    prev.load()
    prev.volume = 0
    pending.catch(() => this.handlers.onStall())
    return true
  }

  pause(): void {
    this.active.pause()
  }

  async resume(): Promise<void> {
    this.active.volume = this.volume
    await this.active.play()
  }

  seek(seconds: number): void {
    const duration = this.active.duration
    const next = Number.isFinite(duration) ? Math.min(Math.max(0, seconds), duration) : Math.max(0, seconds)
    this.active.currentTime = next
  }

  setVolume(volume: number): void {
    this.volume = Math.min(1, Math.max(0, volume))
    this.active.volume = this.volume
  }

  currentTime(): number {
    return this.active.currentTime || 0
  }

  duration(): number {
    return Number.isFinite(this.active.duration) ? this.active.duration : 0
  }

  hasEnded(): boolean {
    return this.active.ended
  }

  /** Route playback through Web Audio only while the cover visualizer is on. */
  setVisualizer(on: boolean): void {
    if (this.disposed) return
    if (on) this.attachVisualizer()
    else this.detachVisualizer()
  }

  levels(): number[] | null {
    if (!this.analyser) return null
    const raw = new Uint8Array(this.analyser.frequencyBinCount)
    this.analyser.getByteFrequencyData(raw)
    const bars = 22
    const step = Math.max(1, Math.floor(raw.length / bars))
    const out: number[] = []
    for (let i = 0; i < bars; i += 1) {
      out.push(raw[Math.min(raw.length - 1, i * step)] / 255)
    }
    return out
  }

  private attachVisualizer(): void {
    if (this.audioCtx) return
    const ctx = new AudioContext()
    const analyser = ctx.createAnalyser()
    analyser.fftSize = 64
    analyser.smoothingTimeConstant = 0.8
    const hook = (el: HTMLAudioElement) => {
      const source = ctx.createMediaElementSource(el)
      source.connect(analyser)
      this.vizSources.push(source)
    }
    hook(this.active)
    hook(this.standby)
    analyser.connect(ctx.destination)
    void ctx.resume()
    this.audioCtx = ctx
    this.analyser = analyser
  }

  private detachVisualizer(): void {
    if (!this.audioCtx) return
    const host = this.active.parentElement
    const src = this.active.currentSrc || this.active.getAttribute('src') || ''
    const time = this.active.currentTime || 0
    const playing = !this.active.paused && !this.active.ended && src.length > 0
    const primedId = this.primedId
    const primedUrl = this.primedUrl
    this.vizSources = []
    this.analyser = null
    const ctx = this.audioCtx
    this.audioCtx = null
    this.active.remove()
    this.standby.remove()
    void ctx.close()
    if (!host) return
    this.active = this.mount(host)
    this.standby = this.mount(host)
    this.standby.volume = 0
    this.active.volume = this.volume
    this.primedId = null
    this.primedUrl = null
    if (src) {
      this.currentUrl = src
      this.active.src = src
      const place = () => {
        if (time > 0) {
          try {
            this.active.currentTime = time
          } catch {
            // Metadata may not be ready yet.
          }
        }
      }
      this.active.addEventListener('loadedmetadata', place, { once: true })
      if (playing) void this.active.play().then(place).catch(() => this.handlers.onStall())
    }
    if (primedId && primedUrl) this.prime(primedId, primedUrl)
  }

  dispose(): void {
    this.disposed = true
    this.vizSources = []
    this.analyser = null
    void this.audioCtx?.close()
    this.audioCtx = null
    for (const el of [this.active, this.standby]) {
      el.pause()
      el.removeAttribute('src')
      el.load()
      el.remove()
    }
  }
}
