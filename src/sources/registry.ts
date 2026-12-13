import { localSource } from './local'
import { sunoSource } from './suno'
import type { MusicSource } from './types'

/**
 * Sources the app actually uses.
 * AethrMusik stays off this list until its owner says it can be added.
 */
export const sources: readonly MusicSource[] = [localSource, sunoSource]

export function sourceById(id: string): MusicSource | undefined {
  return sources.find((source) => source.id === id)
}
