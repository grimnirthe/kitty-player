export const SKIN_IDS = ['original', 'phonk', 'synthwave', 'hyperpop', 'metal', 'lofi', 'glitch'] as const

export type SkinId = (typeof SKIN_IDS)[number]

export const SKIN_LABEL: Record<SkinId, string> = {
  original: 'Original',
  phonk: 'Phonk',
  synthwave: 'Synthwave',
  hyperpop: 'Hyperpop',
  metal: 'Metal',
  lofi: 'Lo-fi',
  glitch: 'Glitchcore',
}

/** Swatch shown on the picker. Original uses the real violet. */
export const SKIN_SWATCH: Record<SkinId, string> = {
  original: '#9b5cff',
  phonk: '#c5c8d0',
  synthwave: '#ff6a3d',
  hyperpop: '#ff4fa3',
  metal: '#c4192a',
  lofi: '#c4a574',
  glitch: '#b6ff3c',
}

const RULES: { word: string; skin: SkinId }[] = [
  { word: 'hyperpop', skin: 'hyperpop' },
  { word: 'phonk', skin: 'phonk' },
  { word: 'synthwave', skin: 'synthwave' },
  { word: 'retrowave', skin: 'synthwave' },
  { word: 'outrun', skin: 'synthwave' },
  { word: 'glitchcore', skin: 'glitch' },
  { word: 'glitch', skin: 'glitch' },
  { word: 'electronic', skin: 'glitch' },
  { word: 'edm', skin: 'glitch' },
  { word: 'metal', skin: 'metal' },
  { word: 'punk', skin: 'metal' },
  { word: 'rock', skin: 'metal' },
  { word: 'lo-fi', skin: 'lofi' },
  { word: 'lofi', skin: 'lofi' },
  { word: 'chillhop', skin: 'lofi' },
  { word: 'chill', skin: 'lofi' },
  { word: 'synth', skin: 'synthwave' },
  { word: 'pop', skin: 'hyperpop' },
]

export function isSkinId(value: string | null): value is SkinId {
  return SKIN_IDS.includes(value as SkinId)
}

/** Nearest preset for a genre tag. Unknown or empty tags return null. */
export function skinFromGenre(genre: string | undefined | null): SkinId | null {
  const text = (genre ?? '').trim().toLowerCase()
  if (!text) return null
  for (const rule of RULES) {
    const escaped = rule.word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    if (new RegExp(`(?:^|[^a-z0-9])${escaped}(?:[^a-z0-9]|$)`, 'i').test(text)) return rule.skin
  }
  return null
}
