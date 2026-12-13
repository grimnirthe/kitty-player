import { deflateSync } from 'node:zlib'
import { writeFileSync } from 'node:fs'

const crcTable = new Uint32Array(256)
for (let n = 0; n < 256; n += 1) {
  let c = n
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  crcTable[n] = c >>> 0
}

function crc32(buf) {
  let c = 0xffffffff
  for (const byte of buf) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function chunk(type, data) {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const name = Buffer.from(type)
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(Buffer.concat([name, data])))
  return Buffer.concat([length, name, data, crc])
}

function encodePng(width, height, rgba) {
  const raw = Buffer.alloc((width * 4 + 1) * height)
  for (let y = 0; y < height; y += 1) {
    const row = y * (width * 4 + 1)
    raw[row] = 0
    rgba.copy(raw, row + 1, y * width * 4, (y + 1) * width * 4)
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
  return Buffer.concat([
    signature,
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

function draw(size) {
  const rgba = Buffer.alloc(size * size * 4)
  const set = (x, y, r, g, b, a = 255) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return
    const i = (y * size + x) * 4
    const alpha = a / 255
    rgba[i] = Math.round(rgba[i] * (1 - alpha) + r * alpha)
    rgba[i + 1] = Math.round(rgba[i + 1] * (1 - alpha) + g * alpha)
    rgba[i + 2] = Math.round(rgba[i + 2] * (1 - alpha) + b * alpha)
    rgba[i + 3] = 255
  }
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) set(x, y, 17, 13, 24)
  }
  const circle = (cx, cy, rad, color) => {
    const [r, g, b] = color
    for (let y = Math.floor(cy - rad); y <= cy + rad; y += 1) {
      for (let x = Math.floor(cx - rad); x <= cx + rad; x += 1) {
        const dx = x + 0.5 - cx
        const dy = y + 0.5 - cy
        if (dx * dx + dy * dy <= rad * rad) set(x, y, r, g, b)
      }
    }
  }
  const cx = size / 2
  const cy = size * 0.56
  const head = size * 0.24
  circle(cx, cy, head * 1.35, [80, 40, 150])
  const ear = (ox, sign) => {
    const top = cy - head * 1.35
    const base = cy - head * 0.35
    for (let y = Math.floor(top); y <= base; y += 1) {
      const t = (y - top) / (base - top)
      const half = (size * 0.07 + t * size * 0.08) 
      for (let x = Math.floor(ox - half); x <= ox + half; x += 1) {
        if (sign < 0 && x > ox + half * 0.2) continue
        if (sign > 0 && x < ox - half * 0.2) continue
        set(x, y, 155, 92, 255)
      }
    }
  }
  ear(cx - head * 0.72, -1)
  ear(cx + head * 0.72, 1)
  circle(cx, cy, head, [201, 166, 255])
  circle(cx - head * 0.32, cy - head * 0.08, head * 0.08, [26, 16, 40])
  circle(cx + head * 0.32, cy - head * 0.08, head * 0.08, [26, 16, 40])
  circle(cx, cy + head * 0.22, head * 0.06, [155, 92, 255])
  return rgba
}

for (const size of [192, 512]) {
  writeFileSync(new URL(`../public/pwa-${size}.png`, import.meta.url), encodePng(size, size, draw(size)))
}
