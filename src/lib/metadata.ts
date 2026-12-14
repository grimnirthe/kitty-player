export interface ParsedArt {
  bytes: Uint8Array
  mime: string
}

export interface ParsedTags {
  title?: string
  artist?: string
  album?: string
  albumArtist?: string
  trackNo?: number
  year?: string
  genre?: string
  duration?: number
  art?: ParsedArt
}

const textDecoder = new TextDecoder('utf-8', { fatal: false })

function ascii(bytes: Uint8Array, offset: number, length: number): string {
  let out = ''
  for (let i = 0; i < length && offset + i < bytes.length; i += 1) {
    out += String.fromCharCode(bytes[offset + i])
  }
  return out
}

function u32(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] << 24) |
      (bytes[offset + 1] << 16) |
      (bytes[offset + 2] << 8) |
      bytes[offset + 3]) >>>
    0
  )
}

function u32le(bytes: Uint8Array, offset: number): number {
  return (
    (bytes[offset] |
      (bytes[offset + 1] << 8) |
      (bytes[offset + 2] << 16) |
      (bytes[offset + 3] << 24)) >>>
    0
  )
}

function syncsafe(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] & 0x7f) << 21) |
    ((bytes[offset + 1] & 0x7f) << 14) |
    ((bytes[offset + 2] & 0x7f) << 7) |
    (bytes[offset + 3] & 0x7f)
  )
}

function latin1(bytes: Uint8Array): string {
  let out = ''
  for (const byte of bytes) out += String.fromCharCode(byte)
  return out
}

function decodeEncoded(encoding: number, bytes: Uint8Array): string {
  if (bytes.length === 0) return ''
  if (encoding === 0) return latin1(bytes).replace(/\u0000/g, '')
  if (encoding === 3) return textDecoder.decode(bytes).replace(/\u0000/g, '')
  const little = encoding === 1 && !(bytes[0] === 0xfe && bytes[1] === 0xff)
  const start = bytes[0] === 0xfe || bytes[0] === 0xff ? 2 : 0
  const view = bytes.subarray(start)
  const even = view.length - (view.length % 2)
  const chars: string[] = []
  for (let i = 0; i < even; i += 2) {
    const code = little ? view[i] | (view[i + 1] << 8) : (view[i] << 8) | view[i + 1]
    if (code !== 0) chars.push(String.fromCharCode(code))
  }
  return chars.join('')
}

function firstString(encoding: number, bytes: Uint8Array): string {
  return decodeEncoded(encoding, bytes).split('\u0000')[0]?.trim() ?? ''
}

function cString(bytes: Uint8Array, offset: number): { text: string; next: number } {
  let end = offset
  while (end < bytes.length && bytes[end] !== 0) end += 1
  return { text: latin1(bytes.subarray(offset, end)), next: Math.min(bytes.length, end + 1) }
}

function deunsync(bytes: Uint8Array): Uint8Array {
  const out: number[] = []
  for (let i = 0; i < bytes.length; i += 1) {
    out.push(bytes[i])
    if (bytes[i] === 0xff && bytes[i + 1] === 0x00) i += 1
  }
  return Uint8Array.from(out)
}

function trackNumber(value: string): number | undefined {
  const match = value.match(/^\d+/)
  if (!match) return undefined
  const n = Number(match[0])
  return Number.isFinite(n) && n > 0 ? n : undefined
}

function yearOf(value: string): string | undefined {
  const match = value.match(/\d{4}/)
  return match?.[0]
}

function preferArt(current: ParsedArt | undefined, next: ParsedArt, type: number): ParsedArt {
  if (!current) return next
  if (type === 3) return next
  return current
}

function parseId3(bytes: Uint8Array, into: ParsedTags): void {
  if (ascii(bytes, 0, 3) !== 'ID3' || bytes.length < 10) return
  const version = bytes[3]
  if (version < 2 || version > 4) return
  const flags = bytes[5]
  let size = syncsafe(bytes, 6)
  let start = 10
  let tag = bytes.subarray(start, Math.min(bytes.length, start + size))
  if (flags & 0x80) tag = deunsync(tag)
  if (flags & 0x40 && tag.length >= 4) {
    const ext = version === 4 ? syncsafe(tag, 0) : u32(tag, 0) + 4
    if (ext > 0 && ext < tag.length) tag = tag.subarray(ext)
  }
  const frameIdLen = version === 2 ? 3 : 4
  const headerLen = version === 2 ? 6 : 10
  let offset = 0
  while (offset + headerLen <= tag.length) {
    const id = ascii(tag, offset, frameIdLen)
    if (id === '\0\0\0' || id === '\0\0\0\0' || !/^[A-Z0-9]{3,4}$/.test(id)) break
    const frameSize =
      version === 2
        ? (tag[offset + 3] << 16) | (tag[offset + 4] << 8) | tag[offset + 5]
        : version === 4
          ? syncsafe(tag, offset + frameIdLen)
          : u32(tag, offset + frameIdLen)
    if (frameSize <= 0 || offset + headerLen + frameSize > tag.length) break
    let data = tag.subarray(offset + headerLen, offset + headerLen + frameSize)
    const formatFlags = version === 2 ? 0 : tag[offset + 9]
    offset += headerLen + frameSize
    if (version === 4) {
      // Compression or encryption. Grouping identity sits in front of the text.
      if (formatFlags & 0x0c) continue
      if (formatFlags & 0x40 && data.length > 0) data = data.subarray(1)
      if (formatFlags & 0x01 && data.length >= 4) data = data.subarray(4)
      if (formatFlags & 0x02) data = deunsync(data)
    } else if (version === 3 && formatFlags & 0x80) {
      continue
    }
    const textIds =
      version === 2
        ? { title: 'TT2', artist: 'TP1', album: 'TAL', albumArtist: 'TP2', track: 'TRK', year: 'TYE', genre: 'TCO' }
        : { title: 'TIT2', artist: 'TPE1', album: 'TALB', albumArtist: 'TPE2', track: 'TRCK', year: 'TDRC', genre: 'TCON' }
    if (
      id === textIds.title ||
      id === textIds.artist ||
      id === textIds.album ||
      id === textIds.albumArtist ||
      id === textIds.track ||
      id === 'TYER' ||
      id === textIds.year ||
      id === textIds.genre
    ) {
      if (data.length < 2) continue
      const value = firstString(data[0], data.subarray(1))
      if (!value) continue
      if (id === textIds.title && !into.title) into.title = value
      else if (id === textIds.artist && !into.artist) into.artist = value
      else if (id === textIds.album && !into.album) into.album = value
      else if (id === textIds.albumArtist && !into.albumArtist) into.albumArtist = value
      else if (id === textIds.track && into.trackNo == null) into.trackNo = trackNumber(value)
      else if ((id === textIds.year || id === 'TYER') && !into.year) into.year = yearOf(value)
      else if (id === textIds.genre && !into.genre) into.genre = value
      continue
    }
    if (id === 'APIC' || id === 'PIC') {
      const art = id === 'PIC' ? readPic(data) : readApic(data)
      if (art) into.art = preferArt(into.art, art.art, art.type)
    }
  }
}

function readApic(data: Uint8Array): { art: ParsedArt; type: number } | null {
  if (data.length < 4) return null
  const encoding = data[0]
  const mimeInfo = cString(data, 1)
  if (!mimeInfo.text.startsWith('image/')) return null
  const type = data[mimeInfo.next] ?? 0
  let descEnd = mimeInfo.next + 1
  if (encoding === 0 || encoding === 3) {
    while (descEnd < data.length && data[descEnd] !== 0) descEnd += 1
    descEnd += 1
  } else {
    while (descEnd + 1 < data.length && !(data[descEnd] === 0 && data[descEnd + 1] === 0)) descEnd += 2
    descEnd += 2
  }
  if (descEnd >= data.length) return null
  const bytes = data.subarray(descEnd)
  if (bytes.length < 16) return null
  return { art: { bytes, mime: mimeInfo.text === 'image/jpg' ? 'image/jpeg' : mimeInfo.text }, type }
}

function readPic(data: Uint8Array): { art: ParsedArt; type: number } | null {
  if (data.length < 6) return null
  const format = ascii(data, 1, 3).toUpperCase()
  const mime = format === 'PNG' ? 'image/png' : format === 'JPG' ? 'image/jpeg' : ''
  if (!mime) return null
  const type = data[4]
  let descEnd = 5
  const encoding = data[0]
  if (encoding === 0 || encoding === 3) {
    while (descEnd < data.length && data[descEnd] !== 0) descEnd += 1
    descEnd += 1
  } else {
    while (descEnd + 1 < data.length && !(data[descEnd] === 0 && data[descEnd + 1] === 0)) descEnd += 2
    descEnd += 2
  }
  if (descEnd >= data.length) return null
  return { art: { bytes: data.subarray(descEnd), mime }, type }
}

function parseId3v1(tail: Uint8Array, into: ParsedTags): void {
  if (tail.length < 128) return
  const start = tail.length - 128
  if (ascii(tail, start, 3) !== 'TAG') return
  const field = (offset: number, length: number) =>
    latin1(tail.subarray(start + offset, start + offset + length)).replace(/\u0000/g, '').trim()
  if (!into.title) into.title = field(3, 30) || undefined
  if (!into.artist) into.artist = field(33, 30) || undefined
  if (!into.album) into.album = field(63, 30) || undefined
  if (!into.year) into.year = yearOf(field(93, 4))
}

interface Atom {
  type: string
  start: number
  end: number
}

function* atoms(bytes: Uint8Array, start: number, end: number): Generator<Atom> {
  let offset = start
  while (offset + 8 <= end) {
    let size = u32(bytes, offset)
    const type = ascii(bytes, offset + 4, 4)
    let header = 8
    if (size === 1 && offset + 16 <= end) {
      const hi = u32(bytes, offset + 8)
      const lo = u32(bytes, offset + 12)
      size = hi * 2 ** 32 + lo
      header = 16
    } else if (size === 0) {
      size = end - offset
    }
    if (!Number.isFinite(size) || size < header || offset + size > end) return
    yield { type, start: offset + header, end: offset + size }
    offset += size
  }
}

const MP4_CONTAINERS = new Set(['moov', 'udta', 'trak', 'mdia', 'minf', 'stbl', 'ilst'])

function parseMp4(bytes: Uint8Array, into: ParsedTags): void {
  if (bytes.length < 12) return
  const looksLike = ascii(bytes, 4, 4) === 'ftyp' || indexOfType(bytes, 'moov') >= 0
  if (!looksLike) return
  walkMp4(bytes, 0, bytes.length, into)
}

function indexOfType(bytes: Uint8Array, type: string): number {
  const needle = [type.charCodeAt(0), type.charCodeAt(1), type.charCodeAt(2), type.charCodeAt(3)]
  for (let i = 4; i < bytes.length - 4; i += 1) {
    if (
      bytes[i] === needle[0] &&
      bytes[i + 1] === needle[1] &&
      bytes[i + 2] === needle[2] &&
      bytes[i + 3] === needle[3]
    ) {
      return i - 4
    }
  }
  return -1
}

function walkMp4(bytes: Uint8Array, start: number, end: number, into: ParsedTags): void {
  for (const atom of atoms(bytes, start, end)) {
    if (atom.type === 'meta') {
      walkMp4(bytes, atom.start + 4, atom.end, into)
      continue
    }
    if (MP4_CONTAINERS.has(atom.type)) {
      walkMp4(bytes, atom.start, atom.end, into)
      continue
    }
    if (atom.type === 'mvhd') readMvhd(bytes, atom, into)
    else readIlstItem(bytes, atom, into)
  }
}

function readMvhd(bytes: Uint8Array, atom: Atom, into: ParsedTags): void {
  if (into.duration || atom.end - atom.start < 20) return
  const version = bytes[atom.start]
  const timescaleAt = version === 1 ? 20 : 12
  const durationAt = version === 1 ? 24 : 16
  if (atom.start + durationAt + (version === 1 ? 8 : 4) > atom.end) return
  const timescale = u32(bytes, atom.start + timescaleAt)
  const duration =
    version === 1
      ? u32(bytes, atom.start + durationAt) * 2 ** 32 + u32(bytes, atom.start + durationAt + 4)
      : u32(bytes, atom.start + durationAt)
  if (timescale > 0 && duration > 0) into.duration = duration / timescale
}

function readIlstItem(bytes: Uint8Array, atom: Atom, into: ParsedTags): void {
  const known = new Set(['\u00a9nam', '\u00a9ART', 'aART', '\u00a9alb', '\u00a9day', 'trkn', 'covr'])
  if (!known.has(atom.type)) return
  for (const child of atoms(bytes, atom.start, atom.end)) {
    if (child.type !== 'data' || child.end - child.start < 8) continue
    const indicator = u32(bytes, child.start)
    const payload = bytes.subarray(child.start + 8, child.end)
    if (atom.type === 'covr') {
      const mime = indicator === 14 ? 'image/png' : indicator === 13 || indicator === 0 ? 'image/jpeg' : ''
      if (mime && payload.length > 16 && !into.art) into.art = { bytes: payload, mime }
      continue
    }
    if (atom.type === 'trkn') {
      if (payload.length >= 4 && into.trackNo == null) {
        const n = (payload[2] << 8) | payload[3]
        if (n > 0) into.trackNo = n
      }
      continue
    }
    const text = textDecoder.decode(payload).replace(/\u0000/g, '').trim()
    if (!text) continue
    if (atom.type === '\u00a9nam' && !into.title) into.title = text
    else if (atom.type === '\u00a9ART' && !into.artist) into.artist = text
    else if (atom.type === 'aART' && !into.albumArtist) into.albumArtist = text
    else if (atom.type === '\u00a9alb' && !into.album) into.album = text
    else if (atom.type === '\u00a9day' && !into.year) into.year = yearOf(text)
    else if (atom.type === '\u00a9gen' && !into.genre) into.genre = text
  }
}

function parseVorbisComments(packet: Uint8Array, into: ParsedTags, offset = 0): void {
  if (packet.length < offset + 8) return
  const vendorLen = u32le(packet, offset)
  let cursor = offset + 4 + vendorLen
  if (cursor + 4 > packet.length) return
  const count = u32le(packet, cursor)
  cursor += 4
  for (let i = 0; i < count && cursor + 4 <= packet.length; i += 1) {
    const len = u32le(packet, cursor)
    cursor += 4
    if (cursor + len > packet.length) return
    const line = textDecoder.decode(packet.subarray(cursor, cursor + len))
    cursor += len
    const eq = line.indexOf('=')
    if (eq <= 0) continue
    const key = line.slice(0, eq).toLowerCase()
    const value = line.slice(eq + 1).trim()
    if (!value) continue
    if (key === 'title' && !into.title) into.title = value
    else if (key === 'artist' && !into.artist) into.artist = value
    else if (key === 'album' && !into.album) into.album = value
    else if (key === 'albumartist' && !into.albumArtist) into.albumArtist = value
    else if ((key === 'tracknumber' || key === 'track') && into.trackNo == null) {
      into.trackNo = trackNumber(value)
    } else if ((key === 'date' || key === 'year') && !into.year) into.year = yearOf(value)
    else if (key === 'genre' && !into.genre) into.genre = value
    else if (key === 'metadata_block_picture' && !into.art) {
      const art = pictureFromBase64(value)
      if (art) into.art = art
    }
  }
}

function pictureFromBase64(value: string): ParsedArt | null {
  try {
    const binary = atob(value.replace(/\s/g, ''))
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
    return readFlacPicture(bytes)
  } catch {
    return null
  }
}

function readFlacPicture(block: Uint8Array): ParsedArt | null {
  if (block.length < 32) return null
  const mimeLen = u32(block, 4)
  if (8 + mimeLen > block.length) return null
  const mime = ascii(block, 8, mimeLen)
  let cursor = 8 + mimeLen
  if (cursor + 4 > block.length) return null
  const descLen = u32(block, cursor)
  cursor += 4 + descLen + 16
  if (cursor + 4 > block.length) return null
  const dataLen = u32(block, cursor)
  cursor += 4
  if (!mime.startsWith('image/') || cursor + dataLen > block.length) return null
  return { bytes: block.subarray(cursor, cursor + dataLen), mime }
}

function parseFlac(bytes: Uint8Array, into: ParsedTags): void {
  if (ascii(bytes, 0, 4) !== 'fLaC') return
  let offset = 4
  while (offset + 4 <= bytes.length) {
    const header = bytes[offset]
    const last = (header & 0x80) !== 0
    const type = header & 0x7f
    const size = (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3]
    const start = offset + 4
    const end = start + size
    if (end > bytes.length) return
    const block = bytes.subarray(start, end)
    if (type === 0 && block.length >= 18 && into.duration == null) {
      const sampleRate = (block[10] << 12) | (block[11] << 4) | (block[12] >> 4)
      const samples =
        (block[13] & 0x0f) * 2 ** 32 +
        block[14] * 2 ** 24 +
        block[15] * 2 ** 16 +
        block[16] * 2 ** 8 +
        block[17]
      if (sampleRate > 0 && samples > 0) into.duration = samples / sampleRate
    } else if (type === 4) parseVorbisComments(block, into, 0)
    else if (type === 6 && !into.art) {
      const art = readFlacPicture(block)
      if (art) into.art = art
    }
    offset = end
    if (last) break
  }
}

function parseOgg(bytes: Uint8Array, into: ParsedTags): void {
  if (ascii(bytes, 0, 4) !== 'OggS') return
  const packets: Uint8Array[] = []
  let pending: number[] = []
  let offset = 0
  while (offset + 27 <= bytes.length && ascii(bytes, offset, 4) === 'OggS') {
    const segments = bytes[offset + 26]
    const tableAt = offset + 27
    if (tableAt + segments > bytes.length) break
    let payload = tableAt + segments
    for (let i = 0; i < segments; i += 1) {
      const len = bytes[tableAt + i]
      if (payload + len > bytes.length) return
      for (let b = 0; b < len; b += 1) pending.push(bytes[payload + b])
      payload += len
      if (len < 255) {
        packets.push(Uint8Array.from(pending))
        pending = []
      }
    }
    offset = payload
    if (packets.length > 4) break
  }
  for (const packet of packets) {
    if (packet.length >= 7 && ascii(packet, 1, 6) === 'vorbis' && packet[0] === 3) {
      parseVorbisComments(packet, into, 7)
    } else if (packet.length >= 8 && ascii(packet, 0, 8) === 'OpusTags') {
      parseVorbisComments(packet, into, 8)
    }
  }
}

export function parseMetadata(head: Uint8Array, tail: Uint8Array, _fileName = ''): ParsedTags {
  const tags: ParsedTags = {}
  parseId3(head, tags)
  parseId3v1(tail, tags)
  if (!tags.title && !tags.artist && !tags.album) parseMp4(head, tags)
  if (!tags.title && !tags.artist && !tags.album && tail !== head) {
    const moov = indexOfType(tail, 'moov')
    if (moov >= 0) parseMp4(tail.subarray(moov), tags)
  }
  parseFlac(head, tags)
  parseOgg(head, tags)
  return tags
}

export async function readMetadataFile(file: Blob): Promise<ParsedTags> {
  const size = file.size
  const headLen = Math.min(size, size > 2 * 1024 * 1024 ? 1024 * 1024 : size)
  const head = new Uint8Array(await file.slice(0, headLen).arrayBuffer())
  const tail =
    headLen === size
      ? head
      : new Uint8Array(await file.slice(Math.max(0, size - 1024 * 1024)).arrayBuffer())
  return parseMetadata(head, tail)
}
