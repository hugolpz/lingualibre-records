import { describe, it, expect, vi, beforeEach } from 'vitest'
import { filenameToProperties, propertiesToFilename, getFileInfo } from '../src/index.js'

// ---------------------------------------------------------------------------
// Sample filenames (test data only)
// ---------------------------------------------------------------------------

const sampleFilenames = [
  {
    filename:
      'File:LL-Q150 (fra)-Yug-cimetière de Saint-Justin (a proximité du Château de Fondat).wav',
    uploader: 'Yug',
  },
  { filename: 'File:LL-Q150 (fra)-Yug-Elena Poniatowska.wav', uploader: 'Yug' },
  { filename: 'File:LL-Q12473479 (tes)-Hariati (Heni say)-buyut.wav', uploader: 'Heni say' },
  { filename: 'File:LL-Q12473479 (tes)-Hariati (Heni say)-wedok.wav', uploader: 'Heni say' },
  {
    filename: 'File:LL-Q12473479 (tes)-Hariati (Antya Anantari)-lek.wav',
    uploader: 'Antya Anantari',
  },
  {
    filename: 'File:LL-Q12473479 (tes)-Hariati (Akhmadraflii)-bebek.wav',
    uploader: 'Akhmadraflii',
  },
  { filename: 'File:LL-Q12473479 (tes)-Hariati (Nada Auliya)-randa.wav', uploader: 'Nada Auliya' },
  {
    filename: 'File:LL-Q12473479 (tes)-Erdin Pratama (Empat Tilda)-Sira kok ana kene pisan?.wav',
    uploader: 'Empat Tilda',
  },
  { filename: "File:LL-Q6388963 (knx)-Benediktus Ryan-tua'.wav", uploader: 'Benediktus Ryan' },
  { filename: 'File:LL-Q6388963 (knx)-Benediktus Ryan-buah.wav', uploader: 'Benediktus Ryan' },
  { filename: "File:LL-Q6388963 (knx)-Benediktus Ryan-tangke'.wav", uploader: 'Benediktus Ryan' },
  {
    filename: 'File:LL-Q12473479 (tes)-Eko Warnoto (Maulana Fardan Alhamdi)-oyoh.wav',
    uploader: 'Maulana Fardan Alhamdi',
  },
  {
    filename: 'File:LL-Q12473479 (tes)-Eko Warnoto (Maulana Fardan Alhamdi)-jantung.wav',
    uploader: 'Maulana Fardan Alhamdi',
  },
  {
    filename: 'File:LL-Q12473479 (tes)-Eko Warnoto (Intannx6424)-gulu.wav',
    uploader: 'Intannx6424',
  },
  {
    filename: 'File:LL-Q12473479 (tes)-Eko Warnoto (Sizzling Tea)-geger (bird).wav',
    uploader: 'Sizzling Tea',
  },
  {
    filename: 'File:LL-Q12473479 (tes)-Eko Warnoto (Sizzling Tea)-belung.wav',
    uploader: 'Sizzling Tea',
  },
  {
    filename: 'File:LL-Q12473479 (tes)-Eko Warnoto (Sizzling Tea)-Tikus takon nang manuk.wav',
    uploader: 'Sizzling Tea',
  },
  { filename: 'File:LL-Q9292_(aze)-Zexan2-Ağrı.wav', uploader: 'Zexan2' },
]

// ---------------------------------------------------------------------------
// Shared fixture
// ---------------------------------------------------------------------------

const languagesByQids = {
  Q150: { iso639_3: 'fra' },
  Q12473479: { iso639_3: 'tes' },
  Q6388963: { iso639_3: 'knx' },
  Q1860: { iso639_3: 'eng' },
}

// ---------------------------------------------------------------------------
// filenameToProperties — loop over all samples
// ---------------------------------------------------------------------------

describe('filenameToProperties', () => {
  it('parses all sampleFilenames and prints input → output', () => {
    sampleFilenames.forEach(({ filename, uploader }) => {
      const props = filenameToProperties(filename, uploader)
      console.log('\nIN ', JSON.stringify({ filename, uploader }), '\nOUT', JSON.stringify(props))
      expect(props['P31']).toBe('Q108167708')
      expect(props['P407']).toMatch(/^Q\d+$/)
      expect(props['P1163']).toBe('audio/wav')
    })
  })

  it('parses a simple file where speaker === uploader (Yug)', () => {
    const filename = 'File:LL-Q150 (fra)-Yug-Elena Poniatowska.wav'
    const props = filenameToProperties(filename, 'Yug')

    expect(props['P407']).toBe('Q150')
    expect(props['iso639_3']).toBe('fra')
    expect(props['P10893']).toBe('Yug')
    expect(props['P9533']).toBe('Elena Poniatowska')
  })

  it('parses a file where speaker differs from uploader (Heni say)', () => {
    const filename = 'File:LL-Q12473479 (tes)-Hariati (Heni say)-buyut.wav'
    const props = filenameToProperties(filename, 'Heni say')

    expect(props['P10894']).toBe('Hariati')
    expect(props['P10893']).toBe('Heni say')
    expect(props['P9533']).toBe('buyut')
  })

  it('parses a file with an apostrophe in the word (knx)', () => {
    const props = filenameToProperties(
      "File:LL-Q6388963 (knx)-Benediktus Ryan-tua'.wav",
      'Benediktus Ryan',
    )
    expect(props['P9533']).toBe("tua'")
  })

  it('parses a file with a qualifier in the word e.g. "geger (bird)"', () => {
    const props = filenameToProperties(
      'File:LL-Q12473479 (tes)-Eko Warnoto (Sizzling Tea)-geger (bird).wav',
      'Sizzling Tea',
    )
    expect(props['P9533']).toContain('geger')
    expect(props['qualifier']).toBe('bird')
  })

  it('marks a .wav file as pronunciation audio', () => {
    const props = filenameToProperties('File:LL-Q150 (fra)-Yug-Elena Poniatowska.wav', 'Yug')
    expect(props['P1163']).toBe('audio/wav')
    expect(props['P31']).toBe('Q108167708')
  })

  it('parses a sign language .webm file as pronunciation video', () => {
    const props = filenameToProperties('File:LL-Q33302 (fsl)-Yug-bonjour.webm', 'Yug')
    expect(props['P407']).toBe('Q33302')
    expect(props['iso639_3']).toBe('fsl')
    expect(props['P9533']).toBe('bonjour')
    expect(props['P10894']).toBe('Yug')
    expect(props['P1163']).toBe('video/webm')
    expect(props['P31']).toBe('Q34508')
    expect(props['qualifier']).toBeNull()
  })

  it('parses a .webm file with a speaker and a qualifier', () => {
    const props = filenameToProperties(
      'File:LL-Q33302 (fsl)-Merlin (Yug)-avocat (fruit).webm',
      'Yug',
    )
    expect(props['P10894']).toBe('Merlin')
    expect(props['P9533']).toBe('avocat (fruit)')
    expect(props['qualifier']).toBe('fruit')
  })

  it('round-trips a .webm file through propertiesToFilename', () => {
    const filename = 'LL-Q33302_(fsl)-Merlin_(Yug)-bonjour.webm'
    const props = filenameToProperties(`File:${filename}`, 'Yug')
    expect(propertiesToFilename(props, { Q33302: { iso639_3: 'fsl' } })).toBe(filename)
  })
})

// ---------------------------------------------------------------------------
// propertiesToFilename
// ---------------------------------------------------------------------------

describe('propertiesToFilename', () => {
  it('builds a filename when speaker === uploader', () => {
    const props = {
      P407: 'Q1860',
      P9533: 'penguins',
      P10893: 'Arlo_Barnes',
      P10894: 'Arlo_Barnes',
      P1163: 'audio/wav',
      qualifier: null,
    }
    expect(propertiesToFilename(props, languagesByQids)).toMatch(
      /^LL-Q1860_\(eng\)-Arlo_Barnes-penguins\.wav$/,
    )
  })

  it('builds a filename with speaker (uploader) when they differ', () => {
    const props = {
      P407: 'Q12473479',
      P9533: 'buyut',
      P10893: 'Heni_say',
      P10894: 'Hariati',
      P1163: 'audio/wav',
      qualifier: null,
    }
    const filename = propertiesToFilename(props, languagesByQids)
    expect(filename).toContain('Hariati')
    expect(filename).toContain('Heni_say')
  })

  it('appends qualifier in parentheses when present', () => {
    const props = {
      P407: 'Q12473479',
      P9533: 'geger',
      P10893: 'Sizzling_Tea',
      P10894: 'Eko_Warnoto',
      P1163: 'audio/wav',
      qualifier: 'bird',
    }
    expect(propertiesToFilename(props, languagesByQids)).toContain('(bird)')
  })

  it('falls back to "mis" when QID is not in languagesByQids', () => {
    const props = {
      P407: 'Q9999999',
      P9533: 'word',
      P10893: 'User',
      P10894: 'User',
      P1163: 'audio/wav',
      qualifier: null,
    }
    expect(propertiesToFilename(props, languagesByQids)).toMatch(/\(mis\)/)
  })

  it('uses .webm extension for video/webm', () => {
    const props = {
      P407: 'Q1860',
      P9533: 'hello',
      P10893: 'User',
      P10894: 'User',
      P1163: 'video/webm',
      qualifier: null,
    }
    expect(propertiesToFilename(props, languagesByQids)).toMatch(/\.webm$/)
  })
})

// ---------------------------------------------------------------------------
// getFileInfo  (fetch is mocked)
// ---------------------------------------------------------------------------

describe('getFileInfo', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn())
  })

  it('returns structured info for a valid API response', async () => {
    fetch.mockResolvedValue({
      json: async () => ({
        query: {
          pages: [
            { pageid: 123456, imageinfo: [{ user: 'Yug', timestamp: '2024-03-15T10:00:00Z' }] },
          ],
        },
      }),
    })
    const info = await getFileInfo('LL-Q150 (fra)-Yug-bonjour.wav')
    expect(info.mediaId).toBe('M123456')
    expect(info.uploader).toBe('Yug')
    expect(info.uploadDateFormatted).toBe('2024-03-15')
    expect(info.filename).toMatch(/^File:/)
  })

  it('does not double-prepend "File:" prefix', async () => {
    fetch.mockResolvedValue({
      json: async () => ({
        query: {
          pages: [{ pageid: 1, imageinfo: [{ user: 'X', timestamp: '2020-01-01T00:00:00Z' }] }],
        },
      }),
    })
    const info = await getFileInfo('File:LL-Q150 (fra)-Yug-bonjour.wav')
    expect(info.filename).toBe('File:LL-Q150 (fra)-Yug-bonjour.wav')
  })
})
