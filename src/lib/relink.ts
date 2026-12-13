export interface LinkedRef {
  id: string
  fileName: string
  size: number
}

function baseName(fileName: string): string {
  return (fileName.split(/[/\\]/).pop() ?? fileName).toLowerCase()
}

/** Pick one linked track for a file from a folder the user chose once. Never prompts. */
export function matchLinkedTrack(
  file: { name: string; size: number },
  linked: LinkedRef[],
  claimed: Set<string>,
): LinkedRef | undefined {
  const name = file.name.toLowerCase()
  const pending = linked.filter((track) => !claimed.has(track.id) && baseName(track.fileName) === name)
  return pending.find((track) => track.size === file.size) ?? (pending.length === 1 ? pending[0] : undefined)
}
