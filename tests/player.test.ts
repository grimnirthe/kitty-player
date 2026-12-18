import { describe, expect, it } from 'vitest'
import { titleFromFileName } from '../src/lib/audioKind'
import { applyBorrow, baseTitle, planBorrow } from '../src/lib/borrow'
import { matchLinkedTrack } from '../src/lib/relink'
import { groupAlbums } from '../src/lib/group'
import { albumsFromLibrary, groupByFolder, sortPlaylistTracks, uniquePlaylistName } from '../src/lib/playlistFolders'
import { parseMetadata } from '../src/lib/metadata'
import {
  applyShuffle,
  aheadIndexes,
  autoAdvance,
  moveQueueItem,
  trackStuckAtEnd,
  skipNext,
  skipPrev,
} from '../src/player/queue'
import { skinFromGenre } from '../src/skins'
import type { Track } from '../src/types'

function textFrame(id: string, text: string): Buffer {
  const body = Buffer.concat([Buffer.from([3]), Buffer.from(text, 'utf8')])
  const header = Buffer.alloc(10)
  header.write(id, 0, 'ascii')
  header.writeUInt32BE(body.length, 4)
  return Buffer.concat([header, body])
}

function id3(frames: Buffer): Buffer {
  const header = Buffer.alloc(10)
  header.write('ID3', 0, 'ascii')
  header[3] = 3
  const size = frames.length
  header[6] = (size >> 21) & 0x7f
  header[7] = (size >> 14) & 0x7f
  header[8] = (size >> 7) & 0x7f
  header[9] = size & 0x7f
  return Buffer.concat([header, frames])
}

function atom(type: Buffer, payload: Buffer): Buffer {
  const header = Buffer.alloc(8)
  header.writeUInt32BE(8 + payload.length, 0)
  type.copy(header, 4)
  return Buffer.concat([header, payload])
}

describe('skins', () => {
  it('maps genre words to the nearest preset and ignores unknown tags', () => {
    expect(skinFromGenre('Phonk')).toBe('phonk')
    expect(skinFromGenre('retrowave / outrun')).toBe('synthwave')
    expect(skinFromGenre('Hyperpop')).toBe('hyperpop')
    expect(skinFromGenre('Dance Pop')).toBe('hyperpop')
    expect(skinFromGenre('Black Metal')).toBe('metal')
    expect(skinFromGenre('lo-fi chill')).toBe('lofi')
    expect(skinFromGenre('EDM')).toBe('glitch')
    expect(skinFromGenre('')).toBeNull()
    expect(skinFromGenre('Jazz')).toBeNull()
  })
})

describe('queue', () => {
  const base = { ids: ['a', 'b', 'c'], index: 1, shuffle: false, repeat: 'off' as const }

  it('advances, wraps, and replays', () => {
    expect(autoAdvance(base)).toEqual({ index: 2 })
    expect(autoAdvance({ ...base, index: 2 })).toBe('stop')
    expect(autoAdvance({ ...base, index: 2, repeat: 'all' })).toEqual({ index: 0 })
    expect(autoAdvance({ ...base, repeat: 'one' })).toBe('replay')
    expect(skipNext({ ...base, index: 2, repeat: 'one' })).toBe(0)
    expect(skipPrev(base, 10)).toEqual({ index: 1, restart: true })
    expect(skipPrev({ ...base, index: 0 }, 1)).toEqual({ index: 0, restart: true })
    expect(skipPrev({ ...base, index: 0, repeat: 'all' }, 1)).toEqual({ index: 2, restart: false })
  })

  it('keeps the current song in place while shuffling the rest', () => {
    let n = 0
    const random = () => {
      n += 1
      return (n % 3) / 3
    }
    const shuffled = applyShuffle(['a', 'b', 'c', 'd'], 1, true, null, random)
    expect(shuffled.ids[1]).toBe('b')
    expect(shuffled.ids.slice(0, 2)).toEqual(['a', 'b'])
    expect(new Set(shuffled.ids)).toEqual(new Set(['a', 'b', 'c', 'd']))
    const restored = applyShuffle(shuffled.ids, shuffled.index, false, shuffled.snapshot, random)
    expect(restored.ids).toEqual(['a', 'b', 'c', 'd'])
    expect(restored.index).toBe(1)
  })

  it('moves the playhead with the current song', () => {
    expect(moveQueueItem(['a', 'b', 'c'], 0, 0, 2)).toEqual({ ids: ['b', 'c', 'a'], index: 2 })
  })

  it('prefetches the following songs without reading storage at the boundary', () => {
    const queue = { ids: ['a', 'b', 'c', 'd'], index: 0, shuffle: false, repeat: 'off' as const }
    expect(aheadIndexes(queue, 2)).toEqual([1, 2])
    expect(aheadIndexes({ ...queue, index: 3 }, 2)).toEqual([])
    expect(aheadIndexes({ ...queue, index: 3, repeat: 'all' }, 2)).toEqual([0, 1])
  })

  it('notices a song that reached the end without an ended event', () => {
    expect(trackStuckAtEnd(10, 0, true)).toBe(true)
    expect(trackStuckAtEnd(179.7, 180, false)).toBe(true)
    expect(trackStuckAtEnd(20, 180, false)).toBe(false)
    expect(trackStuckAtEnd(0, 0, false)).toBe(false)
  })
})

describe('metadata', () => {
  it('reads an ID3v2.3 title, artist, and track number', () => {
    const bytes = id3(
      Buffer.concat([
        textFrame('TIT2', 'Night Bus'),
        textFrame('TPE1', 'Chaos Kitty'),
        textFrame('TRCK', '3/10'),
        textFrame('TYER', '2024'),
      ]),
    )
    const tags = parseMetadata(new Uint8Array(bytes), new Uint8Array(bytes))
    expect(tags.title).toBe('Night Bus')
    expect(tags.artist).toBe('Chaos Kitty')
    expect(tags.trackNo).toBe(3)
    expect(tags.year).toBe('2024')
  })

  it('reads an MP4 name atom', () => {
    const data = Buffer.concat([
      Buffer.from([0, 0, 0, 1, 0, 0, 0, 0]),
      Buffer.from('Night Bus', 'utf8'),
    ])
    const nam = atom(Buffer.from([0xa9, 0x6e, 0x61, 0x6d]), atom(Buffer.from('data'), data))
    const ilst = atom(Buffer.from('ilst'), nam)
    const meta = atom(Buffer.from('meta'), Buffer.concat([Buffer.alloc(4), ilst]))
    const moov = atom(Buffer.from('moov'), atom(Buffer.from('udta'), meta))
    const tags = parseMetadata(new Uint8Array(moov), new Uint8Array(moov))
    expect(tags.title).toBe('Night Bus')
  })

  it('reads a FLAC vorbis comment', () => {
    const vendor = Buffer.from('x')
    const comment = Buffer.from('TITLE=Alley')
    const body = Buffer.concat([
      Buffer.from([1, 0, 0, 0]),
      vendor,
      Buffer.from([1, 0, 0, 0]),
      Buffer.from([comment.length, 0, 0, 0]),
      comment,
    ])
    const header = Buffer.from([0x84, (body.length >> 16) & 0xff, (body.length >> 8) & 0xff, body.length & 0xff])
    const bytes = Buffer.concat([Buffer.from('fLaC'), header, body])
    expect(parseMetadata(new Uint8Array(bytes), new Uint8Array(bytes)).title).toBe('Alley')
  })

  it('falls back to a cleaned file name', () => {
    expect(titleFromFileName('04 - Alley Light.mp3')).toEqual({ title: 'Alley Light', trackNo: 4 })
  })
})

describe('albums', () => {
  it('groups by album and orders by track number', () => {
    const track = (partial: Partial<Track> & Pick<Track, 'id' | 'title'>): Track => ({
      artist: 'Kat',
      album: 'Bus',
      albumArtist: '',
      trackNo: null,
      year: '',
      duration: null,
      fileName: partial.title,
      mime: 'audio/mpeg',
      size: 1,
      dedupeKey: partial.id,
      storage: 'copy',
      hasArt: false,
      artMime: null,
      addedAt: 1,
      ...partial,
    })
    const albums = groupAlbums([
      track({ id: '2', title: 'Second', trackNo: 2 }),
      track({ id: '1', title: 'First', trackNo: 1 }),
    ])
    expect(albums).toHaveLength(1)
    expect(albums[0].trackIds).toEqual(['1', '2'])
  })
})

describe('borrowed tags', () => {
  const track = (partial: Partial<Track> & Pick<Track, 'id' | 'title'>): Track => ({
    artist: '',
    album: '',
    albumArtist: '',
    trackNo: null,
    year: '',
    duration: null,
    fileName: `${partial.title}.wav`,
    mime: 'audio/wav',
    size: 1,
    dedupeKey: partial.id,
    storage: 'copy',
    hasArt: false,
    artMime: null,
    addedAt: 1,
    ...partial,
  })

  it('strips mastered copies, extensions, and symbols', () => {
    expect(baseTitle('404 (mastered) (1)')).toBe('404')
    expect(baseTitle('404 (MASTERED).wav')).toBe('404')
    expect(baseTitle('  Hello   World  ')).toBe('helloworld')
    expect(baseTitle('deflock:')).toBe('deflock')
    expect(baseTitle('deflock')).toBe('deflock')
    expect(baseTitle('00****')).toBe('00')
    expect(baseTitle('00')).toBe('00')
    expect(baseTitle('Café!')).toBe('café')
    expect(baseTitle('^.$ (mastered) (1)')).toBe('')
    expect(baseTitle('^.$')).toBe('')
  })

  it('copies artist, album, and art from the tagged match', () => {
    const wav = track({ id: 'wav', title: '404 (mastered) (1)' })
    const plain = track({ id: 'plain', title: '404', artist: 'grimnirthe' })
    const tagged = track({
      id: 'mp3',
      title: '404',
      artist: 'grimnirthe',
      album: 'Night',
      hasArt: true,
      artMime: 'image/jpeg',
    })
    const orphan = track({ id: 'solo', title: 'Only Me (mastered)' })
    const plans = planBorrow([wav, plain, tagged, orphan])
    expect(plans).toEqual([{ id: 'wav', donorId: 'mp3' }])
    expect(applyBorrow(wav, tagged)).toMatchObject({
      title: '404 (mastered) (1)',
      artist: 'grimnirthe',
      album: 'Night',
      hasArt: true,
    })
  })

  it('matches through punctuation and skips a title that becomes empty', () => {
    const deflockWav = track({ id: 'deflock-wav', title: 'deflock' })
    const deflockMp3 = track({
      id: 'deflock-mp3',
      title: 'deflock:',
      artist: 'grimnirthe',
      album: 'Night',
      hasArt: true,
      artMime: 'image/jpeg',
    })
    const zeros = track({ id: 'zeros', title: '00' })
    const stars = track({ id: 'stars', title: '00****', artist: 'grimnirthe', album: 'Night' })
    const marks = track({ id: 'marks', title: '^.$' })
    const otherMarks = track({ id: 'other-marks', title: '***', artist: 'grimnirthe' })
    const plans = planBorrow([deflockWav, deflockMp3, zeros, stars, marks, otherMarks])
    expect(plans).toEqual([
      { id: 'deflock-wav', donorId: 'deflock-mp3' },
      { id: 'zeros', donorId: 'stars' },
    ])
  })

  it('prefers an exact title, then cover art', () => {
    const wav = track({ id: 'wav', title: 'deflock' })
    const exact = track({ id: 'exact', title: 'deflock', artist: 'grimnirthe' })
    const punctuated = track({
      id: 'punct',
      title: 'deflock:',
      artist: 'other',
      hasArt: true,
      artMime: 'image/jpeg',
    })
    expect(planBorrow([wav, exact, punctuated])).toEqual([{ id: 'wav', donorId: 'exact' }])

    const loose = track({ id: 'loose', title: '00' })
    const plain = track({ id: 'plain', title: '00****', artist: 'a' })
    const art = track({
      id: 'art',
      title: '00!!',
      artist: 'b',
      hasArt: true,
      artMime: 'image/png',
    })
    expect(planBorrow([loose, plain, art])).toEqual([{ id: 'loose', donorId: 'art' }])
  })
})

describe('relink', () => {
  const linked = [
    { id: 'a', fileName: 'Song.mp3', size: 10 },
    { id: 'b', fileName: 'Folder/Song.mp3', size: 20 },
    { id: 'c', fileName: 'Only.wav', size: 5 },
  ]

  it('matches name and size when several files share a name', () => {
    const claimed = new Set<string>()
    expect(matchLinkedTrack({ name: 'Song.mp3', size: 20 }, linked, claimed)?.id).toBe('b')
    claimed.add('b')
    expect(matchLinkedTrack({ name: 'song.mp3', size: 10 }, linked, claimed)?.id).toBe('a')
  })

  it('matches a unique name even when the size changed', () => {
    expect(matchLinkedTrack({ name: 'only.wav', size: 99 }, linked, new Set())?.id).toBe('c')
  })

  it('does not guess when the name is shared and the size matches none', () => {
    expect(matchLinkedTrack({ name: 'Song.mp3', size: 99 }, linked, new Set())).toBeUndefined()
  })
})

describe('playlist folders', () => {
  it('orders by track number, then file name', () => {
    const songs = [
      { trackNo: null, fileName: 'b.mp3' },
      { trackNo: 2, fileName: '02.mp3' },
      { trackNo: 1, fileName: '10-late.mp3' },
      { trackNo: 1, fileName: '01-early.mp3' },
    ]
    expect(sortPlaylistTracks(songs).map((song) => song.fileName)).toEqual(['01-early.mp3', '10-late.mp3', '02.mp3', 'b.mp3'])
  })

  it('groups files by their folder and avoids a taken playlist name', () => {
    expect(groupByFolder([{ folder: 'Zed' }, { folder: 'Ames' }, { folder: 'Ames' }]).map((group) => group.name)).toEqual(['Ames', 'Zed'])
    expect(uniquePlaylistName('Ames', ['Ames', 'Ames 2'])).toBe('Ames 3')
  })

  it('lists albums from the album tag, track number then file name', () => {
    const albums = albumsFromLibrary([
      { id: 'b', album: 'Night', trackNo: 2, fileName: '02.mp3' },
      { id: 'a', album: 'Night', trackNo: 1, fileName: '01.mp3' },
      { id: 'c', album: '  ', trackNo: 1, fileName: 'loose.mp3' },
      { id: 'd', album: 'Day', trackNo: 1, fileName: 'a.mp3' },
    ])
    expect(albums.map((album) => album.name)).toEqual(['Day', 'Night'])
    expect(albums[1].trackIds).toEqual(['a', 'b'])
  })
})
