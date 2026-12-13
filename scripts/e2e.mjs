import { chromium } from 'playwright-core'
import { mkdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

function wav(seconds, frequency) {
  const sampleRate = 8000
  const count = Math.floor(sampleRate * seconds)
  const dataSize = count * 2
  const buffer = Buffer.alloc(44 + dataSize)
  buffer.write('RIFF', 0)
  buffer.writeUInt32LE(36 + dataSize, 4)
  buffer.write('WAVE', 8)
  buffer.write('fmt ', 12)
  buffer.writeUInt32LE(16, 16)
  buffer.writeUInt16LE(1, 20)
  buffer.writeUInt16LE(1, 22)
  buffer.writeUInt32LE(sampleRate, 24)
  buffer.writeUInt32LE(sampleRate * 2, 28)
  buffer.writeUInt16LE(2, 32)
  buffer.writeUInt16LE(16, 34)
  buffer.write('data', 36)
  buffer.writeUInt32LE(dataSize, 40)
  for (let i = 0; i < count; i += 1) {
    const sample = Math.sin((2 * Math.PI * frequency * i) / sampleRate) * 0.2
    buffer.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(sample * 32767))), 44 + i * 2)
  }
  return buffer
}

const dir = new URL('../test-results/', import.meta.url)
await mkdir(dir, { recursive: true })
const alpha = new URL('../test-results/Alpha Tune.wav', import.meta.url)
const beta = new URL('../test-results/Beta Tune.wav', import.meta.url)
await writeFile(alpha, wav(8, 440))
await writeFile(beta, wav(8, 660))

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
  headless: true,
  args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'],
})
const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
const errors = []
page.on('pageerror', (error) => errors.push(String(error)))
await page.goto(process.env.KITTY_URL || 'http://127.0.0.1:5173/', { waitUntil: 'networkidle' })
const splash = page.getByTestId('splash')
if (await splash.count()) await splash.click()
await page.getByRole('button', { name: 'Not now' }).click()
await page.getByTestId('file-input').setInputFiles([fileURLToPath(alpha), fileURLToPath(beta)])
await page.locator('.row-main', { hasText: 'Alpha Tune' }).waitFor()
await page.locator('.row-main', { hasText: 'Beta Tune' }).waitFor()
await page.getByTestId('toast').waitFor({ state: 'hidden' })
await page.locator('.row-main', { hasText: 'Alpha Tune' }).click()
await page.getByTestId('mini-title').filter({ hasText: 'Alpha Tune' }).waitFor()
await page.getByTestId('mini-title').click()
await page.getByTestId('now-title').filter({ hasText: 'Alpha Tune' }).waitFor()
await page.getByTestId('next').click()
await page.getByTestId('now-title').filter({ hasText: 'Beta Tune' }).waitFor({ timeout: 5000 })
await page.getByTestId('prev').click()
await page.getByTestId('now-title').filter({ hasText: 'Alpha Tune' }).waitFor({ timeout: 5000 })
await page.waitForFunction(() => {
  const active = [...document.querySelectorAll('#audio-host audio')].find((el) => el.src && !el.paused)
  return (
    navigator.mediaSession.metadata?.title === 'Alpha Tune' &&
    active &&
    active.currentTime < 2 &&
    Number.isFinite(active.duration) &&
    active.duration > 3
  )
})
await page.evaluate(() => {
  const active = [...document.querySelectorAll('#audio-host audio')].find((el) => el.src && !el.paused)
  if (!active || !Number.isFinite(active.duration)) throw new Error('No active audio')
  active.currentTime = Math.max(0, active.duration - 0.25)
})
await page.getByTestId('now-title').filter({ hasText: 'Beta Tune' }).waitFor({ timeout: 8000 })
const session = await page.evaluate(() => ({
  title: navigator.mediaSession.metadata?.title ?? null,
  state: navigator.mediaSession.playbackState,
  paused: [...document.querySelectorAll('#audio-host audio')].some((el) => el.src && !el.paused),
}))
if (session.title !== 'Beta Tune' || session.state !== 'playing' || !session.paused) {
  throw new Error(`Queue stalled: ${JSON.stringify(session)}`)
}
await page.getByRole('button', { name: 'Back' }).click()

await page.getByTestId('tab-playlists').click()
await page.getByTestId('playlist-name').fill('Night Drive')
await page.getByTestId('playlist-create').click()
await page.getByRole('button', { name: 'Add songs' }).click()
await page.locator('.card').getByRole('button', { name: 'Beta Tune', exact: true }).click()
await page.locator('.card').getByRole('button', { name: 'Alpha Tune', exact: true }).click()
await page.getByRole('button', { name: 'Done' }).click()
const order = await page.getByTestId(/plist-/).allTextContents()
if (!order[0]?.includes('Beta Tune') || !order[1]?.includes('Alpha Tune')) {
  throw new Error(`Playlist order ${order.join(' | ')}`)
}
await page.getByRole('button', { name: 'Move down' }).first().click()
await page.getByTestId('plist-0').filter({ hasText: 'Alpha Tune' }).waitFor()

await page.getByTestId('tab-suno').click()
await page.getByTestId('suno-notice').waitFor()
await page.getByTestId('suno-input').fill('https://evil.example/song/abcde12')
await page.getByTestId('suno-add').click()
await page.getByTestId('suno-error').waitFor()
await page.getByTestId('suno-input').fill('https://suno.com/song/abcde12')
await page.getByTestId('suno-add').click()
await page.getByTestId('suno-abcde12').click()
await page.getByTestId('suno-frame').waitFor()
const src = await page.getByTestId('suno-frame').getAttribute('src')
if (src !== 'https://suno.com/embed/abcde12') throw new Error(`Bad embed ${src}`)
await page.screenshot({ path: 'test-results/kitty-suno.png', fullPage: true })
await page.getByRole('button', { name: 'Close Suno player' }).click()
await page.getByTestId('tab-library').click()
await page.screenshot({ path: 'test-results/kitty-library.png', fullPage: true })

if (errors.length) throw new Error(errors.join('\n'))
await browser.close()
console.log('e2e ok')
