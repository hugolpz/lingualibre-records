import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  filenameToProperties,
  propertiesToFilename,
  getFileInfo,
  urlFileSDC,
  fetchEntityLabel,
  streamOAuthContributions,
  streamUserContributions,
  streamRecentChanges,
  streamUserRecordings,
  streamCategoryRecordings,
  LINGUALIBRE_FILENAME,
  takeFromStream,
  login,
  logout,
} from '../src/index.js'
import languagesByQids from '../data/languages-by-qids.json' with { type: 'json' }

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
// filenameToProperties — real Commons titles, as dumps and the API list them
// ---------------------------------------------------------------------------

// [title, uploader, expected]. Titles come without `File:` and with `_` in dumps,
// with `File:` and spaces in the API. Output strings always use spaces.
const realTitles = [
  [
    'LL-Q1307730_(quh)-Nicaela_Phuyu-Ana_kanki.wav',
    undefined,
    {
      P407: 'Q1307730',
      iso639_3: 'quh',
      P10894: 'Nicaela Phuyu',
      P10893: 'Nicaela Phuyu',
      P9533: 'Ana kanki',
      warnings: [],
    },
  ],
  [
    'LL-Q1307730_(quh)-Nicaela_Phuyu-Ana_kanki.wav',
    'Nicaela Phuyu',
    { P10894: 'Nicaela Phuyu', P10893: 'Nicaela Phuyu', P9533: 'Ana kanki', warnings: [] },
  ],
  [
    'LL-Q1307730_(quh)-Nicaela_Phuyu-Ana_kanki.wav',
    'Nicaela_Phuyu',
    { P10894: 'Nicaela Phuyu', P10893: 'Nicaela Phuyu', P9533: 'Ana kanki', warnings: [] },
  ],
  [
    'LL-Q188_(deu)-Amre-Marie_(MichaelSchoenitzer)-Aichach.wav',
    'MichaelSchoenitzer',
    { P10894: 'Amre-Marie', P10893: 'MichaelSchoenitzer', P9533: 'Aichach', warnings: [] },
  ],
  [
    'LL-Q188_(deu)-Amre-Marie_(MichaelSchoenitzer)-Aichach.wav',
    undefined,
    {
      P10894: 'Amre-Marie',
      P10893: 'MichaelSchoenitzer',
      P9533: 'Aichach',
      warnings: ['ambiguous-split'],
    },
  ],
  [
    'LL-Q150_(fra)-Merlin_(Yug)-yellow_potato.wav',
    undefined,
    { P10894: 'Merlin', P10893: 'Yug', P9533: 'yellow potato', warnings: [] },
  ],
  [
    'LL-Q150_(fra)-Lepticed7--ance.wav',
    'Lepticed7',
    { P10894: 'Lepticed7', P10893: 'Lepticed7', P9533: '-ance', warnings: [] },
  ],
  [
    'LL-Q150_(fra)-Lepticed7--ance.wav',
    undefined,
    { P10894: 'Lepticed7', P10893: 'Lepticed7', P9533: '-ance', warnings: ['ambiguous-split'] },
  ],
  ['LL-Q150_(fra)-Lepticed7-+.wav', undefined, { P10894: 'Lepticed7', P9533: '+', warnings: [] }],
  [
    'LL-Q427614-Jiròni_B.-Chabanés.wav',
    'Jiròni B.',
    {
      P407: 'Q427614',
      iso639_3: null,
      P10894: 'Jiròni B.',
      P10893: 'Jiròni B.',
      P9533: 'Chabanés',
      warnings: ['no-iso'],
    },
  ],
  [
    "LL-Q427614-Jiròni_B.-'chabar.wav",
    undefined,
    { iso639_3: null, P10894: 'Jiròni B.', P9533: "'chabar", warnings: ['no-iso'] },
  ],
  [
    'LL-Q100271134-Intobesa_(咽頭べさ)-ကလန္ဒက.wav',
    '咽頭べさ',
    {
      P407: 'Q100271134',
      iso639_3: null,
      P10894: 'Intobesa',
      P10893: '咽頭べさ',
      P9533: 'ကလန္ဒက',
      warnings: ['no-iso'],
    },
  ],
  [
    'LL-Q200(bkc)-Mndetatsin-bíde(deux).wav',
    undefined,
    {
      P407: 'Q200',
      iso639_3: 'bkc',
      P10894: 'Mndetatsin',
      P9533: 'bíde(deux)',
      qualifier: 'deux',
      warnings: [],
    },
  ],
  [
    'LL-Q117707514_(oci-test)-Univòc64-nueit.wav',
    undefined,
    { iso639_3: 'oci-test', P10894: 'Univòc64', P9533: 'nueit', warnings: [] },
  ],
  [
    'LL-Q1321_(spa)-Rodelar-Benín.ogg',
    'Rodelar',
    { P9533: 'Benín', P1163: 'audio/ogg', P31: 'Q108167708', warnings: [] },
  ],
  [
    'LL-Q7026_(cat)-19Tarrestnom65-De_fora_vindrà,_qui_de_casa_us_traurà.wav',
    undefined,
    { P10894: '19Tarrestnom65', P9533: 'De fora vindrà, qui de casa us traurà', warnings: [] },
  ],
  [
    'File:LL-Q150 (fra)-Merlin (Lyokoï)-bonjour.wav',
    'Yug', // uploaded again by another user: the filename wins
    { P10894: 'Merlin', P10893: 'Lyokoï', P9533: 'bonjour', warnings: ['uploader-mismatch'] },
  ],
  [
    'File:LL-Q150 (fra)-Yug-cimetière de Saint-Justin (a proximité du Château de Fondat).wav',
    'Yug',
    {
      P10894: 'Yug',
      P9533: 'cimetière de Saint-Justin (a proximité du Château de Fondat)',
      qualifier: 'a proximité du Château de Fondat',
      warnings: [],
    },
  ],
  [
    'File:LL-Q150 (fra)-Yug-cimetière de Saint-Justin (a proximité du Château de Fondat).wav',
    undefined,
    {
      P10894: 'Yug',
      P9533: 'cimetière de Saint-Justin (a proximité du Château de Fondat)',
      warnings: ['ambiguous-split'],
    },
  ],
  [
    'LL-Q150_(fra)-Yug.wav',
    'Yug',
    { P10894: 'Yug', P10893: 'Yug', P9533: '', warnings: ['no-word'] },
  ],
  [
    'LL-Q150_(fra)-Yug-bonjour.aiff',
    'Yug',
    { P9533: 'bonjour', P1163: null, warnings: ['unknown-extension'] },
  ],
]

describe('filenameToProperties — real Commons titles', () => {
  it.each(realTitles)('%s (uploader: %s)', (title, uploader, expected) => {
    expect(filenameToProperties(title, uploader)).toMatchObject(expected)
  })

  it('returns null for a title that is not a Lingua Libre recording', () => {
    expect(filenameToProperties('File:Some photo.jpg')).toBeNull()
    expect(filenameToProperties('LL-Q150_(fra).wav')).toBeNull()
    expect(filenameToProperties('')).toBeNull()
    expect(filenameToProperties(undefined)).toBeNull()
  })

  it('never throws and always returns a warnings array', () => {
    const titles = [
      ...realTitles.map(([title]) => title),
      ...sampleFilenames.map((s) => s.filename),
    ]
    for (const title of titles) {
      const props = filenameToProperties(title)
      expect(Array.isArray(props.warnings)).toBe(true)
    }
  })

  it('gives the same result with or without `File:`, with `_` or spaces', () => {
    const a = filenameToProperties(
      'File:LL-Q188 (deu)-Amre-Marie (MichaelSchoenitzer)-Bad Griesbach im Rottal.wav',
    )
    const b = filenameToProperties(
      'LL-Q188_(deu)-Amre-Marie_(MichaelSchoenitzer)-Bad_Griesbach_im_Rottal.wav',
    )
    expect(a).toEqual(b)
  })

  it('round-trips a title with a qualifier without doubling it', () => {
    const title = 'LL-Q33302_(fsl)-Merlin_(Yug)-avocat_(fruit).webm'
    const props = filenameToProperties(title, 'Yug')
    expect(propertiesToFilename(props, { Q33302: { iso639_3: 'fsl' } })).toBe(title)
  })

  it('round-trips a dump title through propertiesToFilename', () => {
    const title = 'LL-Q188_(deu)-Amre-Marie_(MichaelSchoenitzer)-Aichach.wav'
    const props = filenameToProperties(title, 'MichaelSchoenitzer')
    expect(propertiesToFilename(props, { Q188: { iso639_3: 'deu' } })).toBe(title)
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

  it('uses the extension of the media type, such as .ogg for audio/ogg', () => {
    const props = {
      P407: 'Q1860',
      P9533: 'hello',
      P10893: 'User',
      P10894: 'User',
      P1163: 'audio/ogg',
    }
    expect(propertiesToFilename(props, languagesByQids)).toMatch(/\.ogg$/)
  })

  it('falls back to the parsed iso639_3 when the QID is not in languagesByQids', () => {
    const props = filenameToProperties('LL-Q117707514_(oci-test)-Univòc64-nueit.wav')
    expect(propertiesToFilename(props, {})).toBe('LL-Q117707514_(oci-test)-Univòc64-nueit.wav')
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
      ok: true,
      status: 200,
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
      ok: true,
      status: 200,
      json: async () => ({
        query: {
          pages: [{ pageid: 1, imageinfo: [{ user: 'X', timestamp: '2020-01-01T00:00:00Z' }] }],
        },
      }),
    })
    const info = await getFileInfo('File:LL-Q150 (fra)-Yug-bonjour.wav')
    expect(info.filename).toBe('File:LL-Q150 (fra)-Yug-bonjour.wav')
  })

  it('throws a clear error for a missing file', async () => {
    fetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ query: { pages: [{ title: 'File:Nope.wav', missing: true }] } }),
    })
    await expect(getFileInfo('Nope.wav')).rejects.toThrow('File not found on Commons')
  })
})

// ---------------------------------------------------------------------------
// Wikimedia API requests  (fetch is mocked)
// ---------------------------------------------------------------------------

describe('Wikimedia API requests', () => {
  const okResponse = (data) => ({ ok: true, status: 200, json: async () => data })

  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn())
  })

  it('identifies the client with Api-User-Agent', async () => {
    fetch.mockResolvedValue(okResponse({ entities: {} }))
    await fetchEntityLabel('Q150', 'fr')
    const { headers } = fetch.mock.calls[0][1]
    expect(headers['Api-User-Agent']).toMatch(/^lingualibre /)
  })

  it('encodes the file title in the SDC URL', () => {
    const url = new URL(urlFileSDC('File:LL-Q150 (fra)-Yug-salt & pepper.wav'))
    expect(url.searchParams.get('titles')).toBe('File:LL-Q150_(fra)-Yug-salt_&_pepper.wav')
    expect(url.searchParams.get('origin')).toBe('*')
  })

  it('retries after HTTP 429, waiting for Retry-After', async () => {
    fetch
      .mockResolvedValueOnce({
        ok: false,
        status: 429,
        headers: new Headers({ 'retry-after': '0' }),
      })
      .mockResolvedValueOnce(
        okResponse({ entities: { Q150: { labels: { fr: { value: 'français' } } } } }),
      )
    expect(await fetchEntityLabel('Q150', 'fr')).toBe('français')
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('falls back to the QID on an API error', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    fetch.mockResolvedValue(okResponse({ error: { code: 'no-such-entity', info: 'Not found' } }))
    expect(await fetchEntityLabel('Q0', 'fr')).toBe('Q0')
  })
})

describe('log event streams', () => {
  // Fake logevents API: each tag owns some events; pages of `lelimit` items follow `lecontinue`
  const events = {
    'OAuth CID: 1': [
      { logid: 9, timestamp: '2026-12-16T10:00:09Z' },
      { logid: 5, timestamp: '2026-12-16T10:00:05Z' },
      { logid: 2, timestamp: '2026-12-16T10:00:02Z' },
    ],
    'OAuth CID: 2': [
      { logid: 8, timestamp: '2026-12-16T10:00:08Z' },
      { logid: 3, timestamp: '2026-12-16T10:00:03Z' },
    ],
    all: [{ logid: 7, timestamp: '2026-12-16T10:00:07Z' }],
  }

  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url) => {
        const params = new URL(url).searchParams
        const list = (events[params.get('letag')] || events.all).map((e) => ({
          ...e,
          title: `File:${e.logid}.wav`,
          type: 'upload',
          action: 'upload',
          user: params.get('leuser') || 'Someone',
        }))
        const start = Number(params.get('lecontinue') || 0)
        const size = params.get('lelimit') === 'max' ? 500 : Number(params.get('lelimit'))
        const page = list.slice(start, start + size)
        const more = start + size < list.length
        return {
          ok: true,
          status: 200,
          json: async () => ({
            query: { logevents: page },
            ...(more ? { continue: { lecontinue: String(start + size), continue: '-||' } } : {}),
          }),
        }
      }),
    )
  })

  it('merges several OAuth tags newest first across pages', async () => {
    const items = await takeFromStream(
      streamOAuthContributions({ oauths: 'OAuth+CID%3A+1|OAuth+CID%3A+2', limit: 2, total: 'all' }),
    )
    expect(items.map((i) => i.logid)).toEqual([9, 8, 5, 3, 2])
    expect(items[0]).toEqual({
      logid: 9,
      title: 'File:9.wav',
      type: 'upload',
      action: 'upload',
      user: 'Someone',
      timestamp: '2026-12-16T10:00:09Z',
    })
  })

  it('accepts bare consumer ids and stops after `count` items', async () => {
    const items = await takeFromStream(streamOAuthContributions({ oauths: [1, 2] }), 2)
    expect(items.map((i) => i.logid)).toEqual([9, 8])
  })

  it('makes a single request by default (total = limit)', async () => {
    const items = await takeFromStream(streamRecentChanges({ limit: 1 }))
    expect(items).toHaveLength(1)
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('stops after `total` items and asks only for what is left', async () => {
    const items = await takeFromStream(
      streamOAuthContributions({ oauths: [1], limit: 2, total: 3 }),
    )
    expect(items.map((i) => i.logid)).toEqual([9, 5, 2])
    const lelimits = fetch.mock.calls.map(([url]) => new URL(url).searchParams.get('lelimit'))
    expect(lelimits).toEqual(['2', '1'])
  })

  it('sends the requests of several tags one at a time', async () => {
    let inFlight = 0
    let maxInFlight = 0
    const mocked = fetch.getMockImplementation()
    fetch.mockImplementation(async (...args) => {
      maxInFlight = Math.max(maxInFlight, ++inFlight)
      await new Promise((resolve) => setTimeout(resolve, 1))
      inFlight--
      return mocked(...args)
    })
    await takeFromStream(streamOAuthContributions({ oauths: [1, 2], limit: 1, total: 'all' }))
    expect(maxInFlight).toBe(1)
  })

  it('caps the merge of several tags at `total`', async () => {
    const items = await takeFromStream(
      streamOAuthContributions({ oauths: [1, 2], limit: 1, total: 3 }),
    )
    expect(items.map((i) => i.logid)).toEqual([9, 8, 5])
    // tag 1: 2 requests (9, 5). tag 2: 2 requests (8, then 3, needed to know 5 is newer).
    // Nothing is fetched after the 3rd item.
    expect(fetch).toHaveBeenCalledTimes(4)
  })

  it('builds the request from the defaults', async () => {
    await takeFromStream(streamUserContributions(), 1)
    const params = new URL(fetch.mock.calls[0][0]).searchParams
    expect(new URL(fetch.mock.calls[0][0]).host).toBe('commons.wikimedia.org')
    expect(params.get('leuser')).toBe('yug')
    expect(params.get('letype')).toBe('upload')
    expect(params.get('lelimit')).toBe('500')
    expect(params.get('ledir')).toBe('older')
  })

  it('maps wiki names, "max" and type "all"', async () => {
    await takeFromStream(streamRecentChanges({ wiki: 'fr.wiktionary', limit: 'max', type: 'all' }))
    const url = new URL(fetch.mock.calls[0][0])
    expect(url.host).toBe('fr.wiktionary.org')
    expect(url.searchParams.get('lelimit')).toBe('500')
    expect(url.searchParams.has('letype')).toBe(false)
  })

  it('caps limit at 500, the API maximum for anonymous requests', async () => {
    await takeFromStream(streamRecentChanges({ limit: 1000 }))
    expect(new URL(fetch.mock.calls[0][0]).searchParams.get('lelimit')).toBe('500')
  })

  it('rejects an invalid limit or total', async () => {
    await expect(takeFromStream(streamRecentChanges({ limit: 'lots' }))).rejects.toThrow(
      'Invalid limit',
    )
    await expect(takeFromStream(streamRecentChanges({ total: 0 }))).rejects.toThrow('Invalid total')
  })
})

describe('streamUserRecordings', () => {
  // Fake allimages API, newest first: recordings mixed with other files
  const files = [
    'File:LL-Q150 (fra)-Yug-bonjour.wav',
    'File:Holiday photo.jpg',
    'File:LL-Q1860 (eng)-Yug-hello.ogg',
    'File:LL-Q150 (fra)-Yug-logo.png',
    'File:LL-Q99628 (fsl)-Yug-merci.webm',
    'File:LL-Q150 (fra)-Yug-merci.wav',
  ].map((title, i) => ({ title, user: 'Yug', timestamp: `2026-12-16T10:00:${String(59 - i)}Z` }))

  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url) => {
        const params = new URL(url).searchParams
        const start = Number(params.get('aicontinue') || 0)
        const size = Number(params.get('ailimit'))
        const more = start + size < files.length
        return {
          ok: true,
          status: 200,
          json: async () => ({
            query: { allimages: files.slice(start, start + size) },
            ...(more ? { continue: { aicontinue: String(start + size), continue: '-||' } } : {}),
          }),
        }
      }),
    )
  })

  it('keeps only Lingua Libre recordings, across pages', async () => {
    const items = await takeFromStream(streamUserRecordings({ limit: 2, total: 'all' }))
    expect(items.map((i) => i.title)).toEqual([
      'File:LL-Q150 (fra)-Yug-bonjour.wav',
      'File:LL-Q1860 (eng)-Yug-hello.ogg',
      'File:LL-Q99628 (fsl)-Yug-merci.webm',
      'File:LL-Q150 (fra)-Yug-merci.wav',
    ])
    expect(items[0]).toEqual({
      title: 'File:LL-Q150 (fra)-Yug-bonjour.wav',
      user: 'Yug',
      timestamp: '2026-12-16T10:00:59Z',
    })
  })

  it('counts `total` in recordings and keeps the page size', async () => {
    const items = await takeFromStream(streamUserRecordings({ limit: 2, total: 3 }))
    expect(items).toHaveLength(3)
    const ailimits = fetch.mock.calls.map(([url]) => new URL(url).searchParams.get('ailimit'))
    expect(ailimits).toEqual(['2', '2', '2'])
  })

  it('asks for the user’s files, newest first', async () => {
    await takeFromStream(streamUserRecordings({ user: 'Milhy98', limit: 1 }))
    const params = new URL(fetch.mock.calls[0][0]).searchParams
    expect(params.get('list')).toBe('allimages')
    expect(params.get('aiuser')).toBe('Milhy98')
    expect(params.get('aisort')).toBe('timestamp')
    expect(params.get('aidir')).toBe('descending')
  })

  it('matches recording titles only', () => {
    expect(LINGUALIBRE_FILENAME.test('File:LL-Q150 (fra)-Yug-bonjour.WAV')).toBe(true)
    expect(LINGUALIBRE_FILENAME.test('File:LL-Q150 (fra)-Yug-bonjour.mp3')).toBe(false)
    expect(LINGUALIBRE_FILENAME.test('File:LL-Lingua Libre logo.wav')).toBe(false)
  })
})

describe('streamCategoryRecordings', () => {
  // Fake categories, newest first. "bonjour" is in both; the PNG is not a recording.
  const file = (pageid, title) => ({ pageid, title })
  const members = {
    'Category:Lingua Libre pronunciation-fra': [
      file(50, 'File:LL-Q150 (fra)-Yug-merci.wav'),
      file(40, 'File:LL-Q150 (fra)-Yug-logo.png'),
      file(30, 'File:LL-Q150 (fra)-Yug-bonjour.wav'),
      file(20, 'File:LL-Q150 (fra)-Penegal-chat.wav'),
      file(10, 'File:LL-Q150 (fra)-Penegal-chien.wav'),
    ],
    'Category:Lingua Libre pronunciation by Yug': [
      file(60, 'File:LL-Q1860 (eng)-Yug-hello.ogg'),
      file(30, 'File:LL-Q150 (fra)-Yug-bonjour.wav'),
    ],
  }
  const info = ({ pageid, title }) => ({
    user: 'Yug',
    timestamp: `2026-12-16T10:00:${pageid}Z`,
    url: `https://upload.wikimedia.org/${encodeURIComponent(title)}?utm_source=commons.wikimedia.org&utm_campaign=imageinfo`,
    size: pageid * 1000,
  })

  // The first response of each page of 2+ files lacks the last file's imageinfo, as the
  // API does when a response gets too big: `iicontinue` and no `batchcomplete`.
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url) => {
        const params = new URL(url).searchParams
        const list = members[params.get('gcmtitle')] || []
        const start = Number(params.get('gcmcontinue') || 0)
        const size = Number(params.get('gcmlimit'))
        const slice = list.slice(start, start + size)
        const second = params.has('iicontinue')
        const partial = !second && slice.length > 1
        const pages = slice
          .map((member, i) => {
            const last = i === slice.length - 1
            const withInfo = partial ? !last : second ? last : true
            return { ns: 6, ...member, ...(withInfo ? { imageinfo: [info(member)] } : {}) }
          })
          .sort((a, b) => a.pageid - b.pageid) // the API orders pages by id, not by date
        let next = null
        if (partial) {
          next = {
            ...(start ? { gcmcontinue: String(start) } : {}),
            iicontinue: 'x',
            continue: 'gcmcontinue||',
          }
        } else if (start + size < list.length) {
          next = { gcmcontinue: String(start + size), continue: 'gcmcontinue||' }
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({
            ...(partial ? {} : { batchcomplete: true }),
            query: { pages },
            ...(next ? { continue: next } : {}),
          }),
        }
      }),
    )
  })

  it('streams recordings with their file info, across pages and imageinfo continuations', async () => {
    const items = await takeFromStream(
      streamCategoryRecordings({
        categories: 'Lingua Libre pronunciation-fra',
        limit: 2,
        total: 'all',
      }),
    )
    expect(items.map((i) => i.title)).toEqual([
      'File:LL-Q150 (fra)-Yug-merci.wav',
      'File:LL-Q150 (fra)-Yug-bonjour.wav',
      'File:LL-Q150 (fra)-Penegal-chat.wav',
      'File:LL-Q150 (fra)-Penegal-chien.wav',
    ])
    expect(items[1]).toEqual({
      title: 'File:LL-Q150 (fra)-Yug-bonjour.wav',
      pageid: 30,
      user: 'Yug',
      timestamp: '2026-12-16T10:00:30Z',
      url: 'https://upload.wikimedia.org/File%3ALL-Q150%20(fra)-Yug-bonjour.wav',
      size: 30000,
    })
  })

  it('reads several categories in turn and yields each file once', async () => {
    const items = await takeFromStream(
      streamCategoryRecordings({
        categories: [
          'Category:Lingua_Libre_pronunciation_by_Yug',
          'Lingua Libre pronunciation-fra',
        ],
        total: 'all',
      }),
    )
    expect(items.map((i) => i.pageid)).toEqual([60, 30, 50, 20, 10])
    const titles = fetch.mock.calls.map(([url]) => new URL(url).searchParams.get('gcmtitle'))
    expect([...new Set(titles)]).toEqual([
      'Category:Lingua Libre pronunciation by Yug',
      'Category:Lingua Libre pronunciation-fra',
    ])
  })

  it('accepts categories joined by |', async () => {
    const items = await takeFromStream(
      streamCategoryRecordings({
        categories: 'Lingua Libre pronunciation by Yug|Lingua Libre pronunciation-fra',
        total: 'all',
      }),
    )
    expect(items).toHaveLength(5)
  })

  it('counts `total` in recordings and stops requesting', async () => {
    const items = await takeFromStream(
      streamCategoryRecordings({
        categories: 'Lingua Libre pronunciation-fra',
        limit: 2,
        total: 1,
      }),
    )
    expect(items.map((i) => i.pageid)).toEqual([50])
    // The first page, completed by its imageinfo continuation, is enough
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('asks for files newest first, with their latest version info', async () => {
    await takeFromStream(streamCategoryRecordings({ categories: 'Lingua Libre pronunciation-fra' }))
    const params = new URL(fetch.mock.calls[0][0]).searchParams
    expect(params.get('generator')).toBe('categorymembers')
    expect(params.get('gcmtype')).toBe('file')
    expect(params.get('gcmsort')).toBe('timestamp')
    expect(params.get('gcmdir')).toBe('older')
    expect(params.get('gcmlimit')).toBe('500')
    expect(params.get('gcmend')).toBeNull() // no `since`: the whole category
    expect(params.get('prop')).toBe('imageinfo')
    expect(params.get('iiprop')).toBe('user|timestamp|url|size')
  })

  it('stops at `since`, the date files were added to the category', async () => {
    await takeFromStream(
      streamCategoryRecordings({
        categories: 'Lingua Libre pronunciation-fra',
        since: '2026-09-20',
      }),
    )
    expect(new URL(fetch.mock.calls[0][0]).searchParams.get('gcmend')).toBe('2026-09-20T00:00:00Z')
  })

  it('rejects a missing category or an invalid date before any request', async () => {
    await expect(takeFromStream(streamCategoryRecordings())).rejects.toThrow(/category/i)
    await expect(
      takeFromStream(streamCategoryRecordings({ categories: ' Category: ' })),
    ).rejects.toThrow(/category/i)
    await expect(
      takeFromStream(streamCategoryRecordings({ categories: 'X', since: 'last month' })),
    ).rejects.toThrow(/since/)
    expect(fetch).not.toHaveBeenCalled()
  })
})

// ---------------------------------------------------------------------------
// login / logout  (fetch is mocked; fake credentials only)
// ---------------------------------------------------------------------------

describe('login', () => {
  const USERNAME = 'Example Bot@test'
  const PASSWORD = 'fake-password-0123'
  let rights, loginResult, expireOnce

  const respond = (data, cookies = []) => {
    const headers = new Headers()
    for (const cookie of cookies) headers.append('set-cookie', cookie)
    return { ok: true, status: 200, headers, json: async () => data }
  }

  beforeEach(() => {
    rights = ['read', 'apihighlimits']
    loginResult = { result: 'Success', lgusername: 'Example Bot' }
    expireOnce = false
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url, init = {}) => {
        const params = new URL(url).searchParams
        const form = new URLSearchParams(init.body ? String(init.body) : '')
        if (form.get('action') === 'login') {
          return respond({ login: loginResult }, ['commonswikiSession=logged; path=/; HttpOnly'])
        }
        if (form.get('action') === 'logout') return respond({})
        if (params.get('meta') === 'tokens') {
          return respond({ query: { tokens: { logintoken: 'LT+\\', csrftoken: 'CT+\\' } } }, [
            'commonswikiSession=anon; path=/; HttpOnly',
          ])
        }
        if (params.get('meta') === 'userinfo') {
          return respond({ query: { userinfo: { name: 'Example Bot', rights } } })
        }
        if (expireOnce && params.get('assert') === 'user') {
          expireOnce = false
          return respond({
            error: { code: 'assertuserfailed', info: 'You are no longer logged in.' },
          })
        }
        return respond({ query: { logevents: [] } })
      }),
    )
  })

  afterEach(async () => {
    await logout()
  })

  const lastStreamUrl = () => new URL(fetch.mock.calls.at(-1)[0])

  it('logs in with a bot password and uses high limits', async () => {
    const session = await login({ username: USERNAME, password: PASSWORD })
    expect(session).toEqual({
      wiki: 'commons.wikimedia.org',
      username: 'Example Bot',
      highLimits: true,
    })

    // The password goes in the POST body only, with the login token
    const [loginUrl, loginInit] = fetch.mock.calls[1]
    expect(loginInit.method).toBe('POST')
    expect(loginUrl).not.toContain(PASSWORD)
    expect(new URLSearchParams(String(loginInit.body)).get('lgtoken')).toBe('LT+\\')
    expect(loginInit.headers.Cookie).toBe('commonswikiSession=anon')

    await takeFromStream(streamRecentChanges())
    const url = lastStreamUrl()
    expect(url.searchParams.get('lelimit')).toBe('5000')
    expect(url.searchParams.get('assert')).toBe('user')
    expect(url.searchParams.has('origin')).toBe(false)
    expect(fetch.mock.calls.at(-1)[1].headers.Cookie).toBe('commonswikiSession=logged')
  })

  it('keeps the 500 cap for an account without apihighlimits', async () => {
    rights = ['read']
    expect((await login({ username: USERNAME, password: PASSWORD })).highLimits).toBe(false)
    await takeFromStream(streamRecentChanges({ limit: 1000 }))
    expect(lastStreamUrl().searchParams.get('lelimit')).toBe('500')
  })

  it('throws on a failed login, without the password, and stays anonymous', async () => {
    loginResult = { result: 'Failed', reason: 'Incorrect username or password entered.' }
    const error = await login({ username: USERNAME, password: PASSWORD }).catch((e) => e)
    expect(error.message).toMatch(/Login failed for Example Bot@test .*Incorrect username/)
    expect(error.message).not.toContain(PASSWORD)
    await takeFromStream(streamRecentChanges())
    expect(lastStreamUrl().searchParams.get('origin')).toBe('*')
    expect(lastStreamUrl().searchParams.get('lelimit')).toBe('500')
  })

  it('logs in again once when the session has expired', async () => {
    await login({ username: USERNAME, password: PASSWORD })
    expireOnce = true
    await takeFromStream(streamRecentChanges())
    const logins = fetch.mock.calls.filter(
      ([, init]) => new URLSearchParams(String(init?.body ?? '')).get('action') === 'login',
    )
    expect(logins).toHaveLength(2)
    expect(lastStreamUrl().searchParams.get('assert')).toBe('user')
  })

  it('is anonymous again after logout', async () => {
    await login({ username: USERNAME, password: PASSWORD })
    await logout()
    await takeFromStream(streamRecentChanges())
    expect(lastStreamUrl().searchParams.get('origin')).toBe('*')
    expect(lastStreamUrl().searchParams.has('assert')).toBe(false)
    expect(fetch.mock.calls.at(-1)[1].headers.Cookie).toBeUndefined()
  })

  it('needs a username and a password', async () => {
    await expect(login({ username: USERNAME })).rejects.toThrow('needs a username and a password')
  })
})

// ---------------------------------------------------------------------------
// data/languages-by-qids.json
// ---------------------------------------------------------------------------

describe('languages data', () => {
  it('maps QIDs to labels and codes', () => {
    expect(Object.keys(languagesByQids).length).toBeGreaterThan(10000)
    expect(languagesByQids.Q150).toMatchObject({ value: 'Q150', label: 'French', iso639_3: 'fra' })
    for (const [qid, language] of Object.entries(languagesByQids)) {
      expect(language.value).toBe(qid)
      expect(['spoken', 'signed']).toContain(language.type)
    }
  })

  it('works as languagesByQids for propertiesToFilename', () => {
    const properties = filenameToProperties('File:LL-Q150 (fra)-Yug-bonjour.wav', 'Yug')
    expect(propertiesToFilename(properties, languagesByQids)).toBe('LL-Q150_(fra)-Yug-bonjour.wav')
  })
})
