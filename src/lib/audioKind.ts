const AUDIO_EXTENSIONS = new Set([
  'mp3',
  'm4a',
  'aac',
  'flac',
  'ogg',
  'opus',
  'wav',
  'webm',
  'aiff',
  'aif',
  'alac',
  'mp4',
  'm4b',
])

export const AUDIO_ACCEPT =
  'audio/*,.mp3,.m4a,.aac,.flac,.ogg,.opus,.wav,.webm,.aiff,.aif,.alac,.mp4,.m4b'

export function fileExtension(name: string): string {
  const base = name.split(/[/\\]/).pop() ?? name
  const dot = base.lastIndexOf('.')
  if (dot <= 0) return ''
  return base.slice(dot + 1).toLowerCase()
}

export function isAudioFileName(name: string): boolean {
  return AUDIO_EXTENSIONS.has(fileExtension(name))
}

export function titleFromFileName(fileName: string): { title: string; trackNo: number | null } {
  const base = (fileName.split(/[/\\]/).pop() ?? fileName).replace(/\.[^.]+$/, '')
  const cleaned = base.replace(/[_]+/g, ' ').trim()
  const numbered = cleaned.match(/^(\d{1,3})\s*[-.–—]\s+(.+)$/)
  if (numbered) {
    return { title: numbered[2].trim() || 'Untitled', trackNo: Number(numbered[1]) }
  }
  return { title: cleaned || 'Untitled', trackNo: null }
}
