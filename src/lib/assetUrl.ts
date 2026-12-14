/** Public file URL, including the deploy base (`/` or `/player/`). */
export function assetUrl(file: string): string {
  const base = import.meta.env.BASE_URL
  return `${base}${file.replace(/^\//, '')}`
}
