import { AUDIO_ACCEPT, isAudioFileName } from './audioKind'

export function canPickFiles(): boolean {
  return typeof window.showOpenFilePicker === 'function'
}

export function canPickDirectory(): boolean {
  return typeof window.showDirectoryPicker === 'function'
}

export async function pickAudioFiles(): Promise<FileSystemFileHandle[] | null> {
  if (!window.showOpenFilePicker) return null
  try {
    return await window.showOpenFilePicker({
      multiple: true,
      types: [
        {
          description: 'Audio',
          accept: {
            'audio/*': ['.mp3', '.m4a', '.aac', '.flac', '.ogg', '.opus', '.wav', '.webm', '.aiff', '.aif', '.mp4'],
          },
        },
      ],
    })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return []
    return null
  }
}

async function walkDirectory(dir: FileSystemDirectoryHandle): Promise<FileSystemFileHandle[]> {
  const found: FileSystemFileHandle[] = []
  for await (const entry of dir.values()) {
    if (entry.kind === 'file') {
      if (isAudioFileName(entry.name)) found.push(entry)
    } else {
      found.push(...(await walkDirectory(entry)))
    }
  }
  return found
}

export async function pickAudioDirectory(): Promise<FileSystemFileHandle[] | null> {
  if (!window.showDirectoryPicker) return null
  try {
    const dir = await window.showDirectoryPicker({ mode: 'read' })
    return walkDirectory(dir)
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return []
    return null
  }
}

export function filesFromInput(list: FileList | null): File[] {
  if (!list) return []
  return [...list].filter((file) => isAudioFileName(file.name) || file.type.startsWith('audio/'))
}

export { AUDIO_ACCEPT }
