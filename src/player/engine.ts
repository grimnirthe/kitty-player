export interface EngineHandlers {
  onEnded: () => void
  onTime: (current: number, duration: number) => void
  onPlaying: () => void
  onPaused: () => void
  onError: () => void
  onStall: () => void
}

/**
 * One element owns the playback session. The next song has to call play()
 * on that same element, synchronously, from the `ended` handler. Starting a
 * second element, or waiting on a storage read first, loses Android's
 * permission to keep playing — screen on or off.
 *
 * The standby element is only for the optional visualizer hook. It is not
 * used to start the next song.
 */
export class PlaybackEngine {
  private active: HTMLAudioElement
  private standby: HTMLAudioElement
  private volume = 1
  private currentUrl = ''
  private primedId: string | null = null
  private primedUrl: string | null = null
  private disposed = false
  private ignoreTransport = false
  private starting = false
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
      if (this.disposed || el !== this.active || !el.ended) return
      this.handlers.onEnded()
    })
    el.addEventListener('timeupdate', () => {
      if (el !== this.active) return
      const duration = Number.isFinite(el.duration) ? el.duration : 0
      this.handlers.onTime(el.currentTime || 0, duration)
    })
    el.addEventListener('playing', () => {
      if (el !== this.active) return
      this.starting = false
      this.ignoreTransport = false
      this.handlers.onPlaying()
    })
    el.addEventListener('pause', () => {
      if (this.ignoreTransport || el !== this.active || el.ended) return
      this.handlers.onPaused()
    })
    el.addEventListener('stalled', () => {
      if (this.disposed || el !== this.active) return
      this.handlers.onStall()
    })
    el.addEventListener('error', () => {
      if (this.ignoreTransport || el !== this.active || !el.getAttribute('src')) return
      this.handlers.onError()
    })
  }

  isPlaying(): boolean {
    return !this.disposed && !this.active.paused && !this.active.ended && this.active.src.length > 0
  }

  /** play() has been called and has not settled yet. */
  isStarting(): boolean {
    return this.starting
  }

  /**
   * Point the live element at `url` and call play() before returning.
   * Callers inside `ended` must not await anything before this.
   */
  playUrl(url: string): Promise<void> {
    if (this.disposed) return Promise.resolve()
    this.ignoreTransport = true
    this.starting = true
    const same = this.currentUrl === url && !!this.active.getAttribute('src') && !this.active.error
    this.currentUrl = url
    if (!same) this.active.src = url
    this.active.volume = this.volume
    const pending = this.active.play()
    void pending.then(
      () => {
        this.starting = false
      },
      () => {
        this.starting = false
        this.ignoreTransport = false
      },
    )
    return pending
  }

  /** Restart the song that just ended. play() runs before this returns. */
  replay(): Promise<void> {
    if (this.disposed) return Promise.resolve()
    this.ignoreTransport = true
    this.starting = true
    try {
      this.active.currentTime = 0
    } catch {
      // The element may not have metadata yet.
    }
    this.active.volume = this.volume
    return this.playUrl(this.currentUrl || this.active.src)
  }

  /** Remember the next object URL. Do not open it on a second element. */
  prime(id: string | null, url?: string): void {
    this.primedId = id && url ? id : null
    this.primedUrl = id && url ? url : null
    if (this.standby.getAttribute('src')) {
      this.standby.pause()
      this.standby.removeAttribute('src')
      this.standby.load()
      this.standby.volume = 0
    }
  }

  /**
   * Start a prefetched song on the element that is already playing.
   * Ready-state is ignored: a blob URL often stays unbuffered until play().
   */
  takePrimed(id: string): boolean {
    if (this.primedId !== id || !this.primedUrl) return false
    const url = this.primedUrl
    this.primedId = null
    this.primedUrl = null
    void this.playUrl(url).catch(() => this.handlers.onStall())
    return true
  }

  pause(): void {
    this.active.pause()
  }

  async resume(): Promise<void> {
    this.ignoreTransport = true
    this.starting = true
    this.active.volume = this.volume
    try {
      await this.active.play()
    } catch (error) {
      this.starting = false
      this.ignoreTransport = false
      throw error
    }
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
    ctx.addEventListener('statechange', () => {
      if (this.audioCtx !== ctx) return
      if (ctx.state === 'suspended' && document.visibilityState === 'hidden') {
        this.releaseWebAudio()
      }
    })
  }

  /**
   * Drop Web Audio while the screen is off. A suspended AudioContext
   * silences the element that is routed through it. play() is called
   * on a fresh element before this returns.
   */
  releaseWebAudio(): void {
    if (!this.audioCtx) return
    this.detachVisualizer()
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
