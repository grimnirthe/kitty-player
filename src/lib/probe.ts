export function probeDuration(blob: Blob): Promise<number | null> {
  return new Promise((resolve) => {
    const audio = document.createElement('audio')
    const url = URL.createObjectURL(blob)
    const finish = (value: number | null) => {
      URL.revokeObjectURL(url)
      audio.removeAttribute('src')
      audio.load()
      resolve(value)
    }
    const timer = window.setTimeout(() => finish(null), 5000)
    audio.preload = 'metadata'
    audio.onloadedmetadata = () => {
      window.clearTimeout(timer)
      finish(Number.isFinite(audio.duration) ? audio.duration : null)
    }
    audio.onerror = () => {
      window.clearTimeout(timer)
      finish(null)
    }
    audio.src = url
  })
}

export async function shrinkImage(
  bytes: Uint8Array,
  mime: string,
): Promise<{ blob: Blob; mime: string }> {
  const blob = new Blob([bytes as BlobPart], { type: mime || 'application/octet-stream' })
  if (blob.size < 350_000) return { blob, mime: mime || 'image/jpeg' }
  try {
    const bitmap = await createImageBitmap(blob)
    const max = 900
    const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      bitmap.close()
      return { blob, mime }
    }
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    bitmap.close()
    const out = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.84))
    if (!out) return { blob, mime }
    return { blob: out, mime: 'image/jpeg' }
  } catch {
    return { blob, mime: mime || 'image/jpeg' }
  }
}
