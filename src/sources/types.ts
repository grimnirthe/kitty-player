/**
 * Music sources Kitty Player can show.
 *
 * Gapless sources are files this phone can prefetch, so the queue can roll
 * from one song to the next without waiting on a network.
 * Embed sources open that service's own player. They never enter the queue.
 *
 * AethrMusik is not connected. When its owner agrees, implement EmbedSource
 * or GaplessSource and register it in `registry.ts`. Give an embed source its
 * own screen (see Suno). Do not scrape audio and do not pretend a link is a
 * local file.
 */

export type SourcePlayback = 'gapless' | 'embed'

export interface MusicSource {
  readonly id: string
  readonly label: string
  readonly playback: SourcePlayback
  /** One line the screen can show as-is. */
  readonly notice: string
}

export interface GaplessSource extends MusicSource {
  readonly playback: 'gapless'
}

export interface EmbedLookup {
  title?: string
  author?: string
  artworkUrl?: string
}

export interface EmbedSource extends MusicSource {
  readonly playback: 'embed'
  parseLink(input: string): { id: string; canonicalUrl: string } | null
  /** Official player URL, or null when `id` is not one this source issued. */
  embedUrl(id: string): string | null
  lookup(id: string): Promise<EmbedLookup | null>
}

export function isEmbedSource(source: MusicSource): source is EmbedSource {
  return source.playback === 'embed'
}
