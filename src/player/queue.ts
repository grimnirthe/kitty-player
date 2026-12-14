export type RepeatMode = 'off' | 'all' | 'one'

export interface QueueModel {
  ids: string[]
  index: number
  shuffle: boolean
  repeat: RepeatMode
}

export function emptyQueue(): QueueModel {
  return { ids: [], index: 0, shuffle: false, repeat: 'off' }
}

export type AutoStep = { index: number } | 'replay' | 'stop'

/** What to do when the current song reaches its end. */
export function autoAdvance(queue: QueueModel): AutoStep {
  if (queue.ids.length === 0) return 'stop'
  if (queue.repeat === 'one') return 'replay'
  if (queue.index < queue.ids.length - 1) return { index: queue.index + 1 }
  if (queue.repeat === 'all') return { index: 0 }
  return 'stop'
}

/** Index of the song to prefetch, if a different song should follow. */
export function peekAutoNext(queue: QueueModel): number | null {
  const step = autoAdvance(queue)
  if (step === 'stop' || step === 'replay') return null
  return step.index
}

/** The next songs to have ready, so a locked phone does not read storage at the boundary. */
export function aheadIndexes(queue: QueueModel, count: number): number[] {
  const indexes: number[] = []
  let cursor = queue
  for (let i = 0; i < count; i += 1) {
    const next = peekAutoNext(cursor)
    if (next == null) break
    indexes.push(next)
    cursor = { ...cursor, index: next }
  }
  return indexes
}

/**
 * The element is finished, or sitting on the last fraction of a second.
 * Some phones never fire `ended` for a blob URL, so the queue has to notice.
 */
export function trackStuckAtEnd(current: number, duration: number, ended: boolean): boolean {
  if (ended) return true
  if (!(duration > 1) || !Number.isFinite(current)) return false
  return current >= duration - 0.4
}

export function skipNext(queue: QueueModel): number | null {
  if (queue.ids.length === 0) return null
  if (queue.index < queue.ids.length - 1) return queue.index + 1
  if (queue.repeat === 'off') return null
  return 0
}

export function skipPrev(
  queue: QueueModel,
  currentTime: number,
): { index: number; restart: boolean } {
  if (queue.ids.length === 0) return { index: 0, restart: true }
  if (currentTime > 3) return { index: queue.index, restart: true }
  if (queue.index > 0) return { index: queue.index - 1, restart: false }
  if (queue.repeat === 'all') return { index: queue.ids.length - 1, restart: false }
  return { index: queue.index, restart: true }
}

export function moveItem<T>(list: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) {
    return list.slice()
  }
  const next = list.slice()
  const [item] = next.splice(from, 1)
  next.splice(to, 0, item)
  return next
}

export function moveQueueItem(
  ids: string[],
  index: number,
  from: number,
  to: number,
): { ids: string[]; index: number } {
  const next = moveItem(ids, from, to)
  let newIndex = index
  if (from === index) newIndex = to
  else if (from < index && to >= index) newIndex -= 1
  else if (from > index && to <= index) newIndex += 1
  return { ids: next, index: newIndex }
}

export function removeQueueAt(
  ids: string[],
  index: number,
  removeAt: number,
): { ids: string[]; index: number } {
  if (removeAt < 0 || removeAt >= ids.length) return { ids: ids.slice(), index }
  const next = ids.filter((_, i) => i !== removeAt)
  if (next.length === 0) return { ids: [], index: 0 }
  let newIndex = index
  if (removeAt < index) newIndex -= 1
  else if (removeAt === index) newIndex = Math.min(index, next.length - 1)
  return { ids: next, index: newIndex }
}

export function removeIdEverywhere(
  ids: string[],
  index: number,
  id: string,
): { ids: string[]; index: number; removedCurrent: boolean } {
  const current = ids[index]
  const next = ids.filter((item) => item !== id)
  const removedCurrent = current === id
  if (next.length === 0) return { ids: [], index: 0, removedCurrent }
  if (!removedCurrent) {
    const newIndex = next.indexOf(current)
    return { ids: next, index: newIndex === -1 ? 0 : newIndex, removedCurrent: false }
  }
  return { ids: next, index: Math.min(index, next.length - 1), removedCurrent: true }
}

function shuffleCopy<T>(list: T[], random: () => number): T[] {
  const next = list.slice()
  for (let i = next.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1))
    const swap = next[i]
    next[i] = next[j]
    next[j] = swap
  }
  return next
}

/**
 * Shuffle the songs that haven't played yet. The current song stays put.
 * Turning shuffle off restores `snapshot` when it is the same set of songs.
 */
export function applyShuffle(
  ids: string[],
  index: number,
  on: boolean,
  snapshot: string[] | null,
  random: () => number = Math.random,
): { ids: string[]; index: number; snapshot: string[] | null } {
  if (!on) {
    if (snapshot && sameMultiset(snapshot, ids)) {
      const current = ids[index]
      const restoredIndex = Math.max(0, snapshot.indexOf(current))
      return { ids: snapshot.slice(), index: restoredIndex, snapshot: null }
    }
    return { ids: ids.slice(), index, snapshot: null }
  }
  if (ids.length < 2) return { ids: ids.slice(), index, snapshot: snapshot ?? ids.slice() }
  const saved = snapshot ?? ids.slice()
  const current = ids[index]
  const after = shuffleCopy(ids.slice(index + 1), random)
  return {
    ids: [...ids.slice(0, index), current, ...after],
    index,
    snapshot: saved,
  }
}

function sameMultiset(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false
  const counts = new Map<string, number>()
  for (const id of a) counts.set(id, (counts.get(id) ?? 0) + 1)
  for (const id of b) {
    const left = counts.get(id)
    if (!left) return false
    if (left === 1) counts.delete(id)
    else counts.set(id, left - 1)
  }
  return counts.size === 0
}

export function cycleRepeat(mode: RepeatMode): RepeatMode {
  if (mode === 'off') return 'all'
  if (mode === 'all') return 'one'
  return 'off'
}
