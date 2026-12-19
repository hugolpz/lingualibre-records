/**
 * @file Utilities for Lingua Libre recordings on Wikimedia Commons: parse and build
 * recording filenames, read their structured data, and stream upload logs.
 *
 * Source: https://github.com/hugolpz/lingualibre-records/blob/main/src/index.js
 * Extracted from lingualibre.org/src/js/lingualibre-data.js (2026.05.18).
 * See also: WikiTools/lingua-libre/front-end/src/utils/
 */

/* *************************************************************** */
/* 0. Wikimedia API requests ************************************* */
// Etiquette: https://www.mediawiki.org/wiki/API:Etiquette

const COMMONS_API = 'https://commons.wikimedia.org/w/api.php'
const WIKIDATA_API = 'https://www.wikidata.org/w/api.php'

// Wikimedia asks every client to identify itself:
// https://foundation.wikimedia.org/wiki/Policy:Wikimedia_Foundation_User-Agent_Policy
const USER_AGENT = 'lingualibre (https://github.com/hugolpz/lingualibre-records)'

// Browsers do not let scripts set User-Agent, so Wikimedia also reads Api-User-Agent,
// which its CORS rules allow. User-Agent is only set outside browsers: a browser that
// accepted it would fail the CORS check, as Wikimedia does not allow that header.
const IS_SERVER = typeof process !== 'undefined' && Boolean(process.versions?.node)
const REQUEST_HEADERS = IS_SERVER
  ? { 'Api-User-Agent': USER_AGENT, 'User-Agent': USER_AGENT }
  : { 'Api-User-Agent': USER_AGENT }

// Logged-in sessions, by API endpoint: { cookies, username, highLimits, credentials }.
// Only `login()` adds one, and only in Node.js. Without one, requests are anonymous.
const SESSIONS = new Map()

// Builds an API URL. Anonymous: `origin=*` makes a cross-origin (CORS) request without
// cookies. Logged in: no `origin`, and `assert=user` makes the API fail instead of
// answering anonymously once the session has expired.
function apiUrl(endpoint, params) {
  const base = SESSIONS.has(endpoint)
    ? { format: 'json', assert: 'user' }
    : { format: 'json', origin: '*' }
  return `${endpoint}?${new URLSearchParams({ ...base, ...params })}`
}

// Keeps the cookies a response sets, and drops those it deletes.
function storeCookies(cookies, response) {
  const headers = response.headers
  const lines =
    headers?.getSetCookie?.() ??
    (headers?.get?.('set-cookie') || '').split(/,(?=\s*[^;,\s]+=)/).filter(Boolean)
  for (const line of lines) {
    const [pair] = line.split(';')
    const eq = pair.indexOf('=')
    if (eq < 1) continue
    const name = pair.slice(0, eq).trim()
    const value = pair.slice(eq + 1).trim()
    const expired = /;\s*max-age=0/i.test(line) || /;\s*expires=[^;]*1970/i.test(line)
    if (!value || value === 'deleted' || expired) cookies.delete(name)
    else cookies.set(name, value)
  }
}

// Sends an API request and returns its JSON. On HTTP 429 or 503 (rate limited or busy)
// it waits as long as Retry-After says (else 5, 10, then 20 s) and tries again.
// API errors come with HTTP 200 in `data.error`: they are thrown too.
// With a session (the endpoint's, or `options.session`), cookies are sent and kept; if
// the session has expired, it logs in again once and repeats the request.
async function fetchJson(url, { retries = 3, method = 'GET', body, session } = {}) {
  const endpoint = url.split('?')[0]
  let current = session ?? SESSIONS.get(endpoint)
  let loggedInAgain = false
  for (let attempt = 0; ; attempt++) {
    const headers = { ...REQUEST_HEADERS }
    if (current?.cookies.size) {
      headers.Cookie = [...current.cookies].map(([name, value]) => `${name}=${value}`).join('; ')
    }
    if (body) headers['Content-Type'] = 'application/x-www-form-urlencoded'
    const response = await fetch(url, body ? { method, headers, body } : { headers })
    if (current) storeCookies(current.cookies, response)
    if ((response.status === 429 || response.status === 503) && attempt < retries) {
      const retryAfter = response.headers?.get('retry-after')
      const seconds =
        retryAfter !== null && retryAfter !== undefined && !Number.isNaN(Number(retryAfter))
          ? Number(retryAfter)
          : 5 * 2 ** attempt
      await new Promise((resolve) => setTimeout(resolve, seconds * 1000))
      continue
    }
    if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`)
    const data = await response.json()
    if (data.error?.code === 'assertuserfailed' && current?.credentials && !loggedInAgain) {
      loggedInAgain = true
      await login({ ...current.credentials, wiki: new URL(endpoint).host })
      current = SESSIONS.get(endpoint)
      continue
    }
    if (data.error) throw new Error(`API error ${data.error.code}: ${data.error.info}`)
    return data
  }
}

// An API URL without `origin`, for the login requests: they must set cookies.
function sessionUrl(endpoint, params) {
  return `${endpoint}?${new URLSearchParams({ format: 'json', formatversion: '2', ...params })}`
}

/**
 * Logs in to a wiki, for server-side runs (Node.js) only. Later requests to that wiki
 * send the session cookies, and `limit: 'max'` gives 5,000 items per request when the
 * account has the `apihighlimits` right (bots; for a bot password, the "High-volume
 * (bot) access" grant). If the session expires, the next request logs in again.
 *
 * Use a bot password (Special:BotPasswords) and read it from the environment: never
 * write it in code, and never call this in a browser. The password stays in memory, to
 * log in again; it is never logged or sent elsewhere.
 *
 * @example
 * await login({ username: process.env.BOT_USERNAME, password: process.env.BOT_PASSWORD })
 * // { wiki: 'commons.wikimedia.org', username: 'Example Bot', highLimits: true }
 *
 * @param {object} options
 * @param {string} options.username Such as `Example Bot@lingua-records` (account@bot password name).
 * @param {string} options.password The bot password.
 * @param {string} [options.wiki='commons'] As in `StreamOptions`.
 * @returns {Promise<{ wiki: string, username: string, highLimits: boolean }>}
 * @throws {Error} In a browser, without a username or password, or when the login fails.
 */
async function login({ username, password, wiki = 'commons' } = {}) {
  if (!IS_SERVER) {
    throw new Error('login() runs in Node.js only: never put credentials in a browser')
  }
  if (!username || !password) throw new Error('login() needs a username and a password')
  const endpoint = wikiToApiUrl(wiki)
  const session = { cookies: new Map(), username: null, highLimits: false, credentials: null }

  const tokens = await fetchJson(
    sessionUrl(endpoint, { action: 'query', meta: 'tokens', type: 'login' }),
    {
      session,
    },
  )
  const lgtoken = tokens.query?.tokens?.logintoken
  if (!lgtoken) throw new Error(`Login failed on ${new URL(endpoint).host}: no login token`)
  const body = new URLSearchParams({
    action: 'login',
    lgname: username,
    lgpassword: password,
    lgtoken,
  })
  const data = await fetchJson(sessionUrl(endpoint, {}), { method: 'POST', body, session })
  if (data.login?.result !== 'Success') {
    const reason = data.login?.reason?.text ?? data.login?.reason ?? data.login?.result
    throw new Error(`Login failed for ${username} on ${new URL(endpoint).host}: ${reason}`)
  }

  const info = await fetchJson(
    sessionUrl(endpoint, { action: 'query', meta: 'userinfo', uiprop: 'rights' }),
    { session },
  )
  session.username = data.login.lgusername ?? info.query?.userinfo?.name ?? username
  session.highLimits = Boolean(info.query?.userinfo?.rights?.includes('apihighlimits'))
  session.credentials = { username, password }
  SESSIONS.set(endpoint, session)
  return {
    wiki: new URL(endpoint).host,
    username: session.username,
    highLimits: session.highLimits,
  }
}

/**
 * Logs out of a wiki: requests to it are anonymous again. The session is forgotten even
 * if the API logout request fails.
 *
 * @param {object} [options]
 * @param {string} [options.wiki='commons'] As in `StreamOptions`.
 * @returns {Promise<void>}
 */
async function logout({ wiki = 'commons' } = {}) {
  const endpoint = wikiToApiUrl(wiki)
  const session = SESSIONS.get(endpoint)
  if (!session) return
  SESSIONS.delete(endpoint)
  try {
    const tokens = await fetchJson(sessionUrl(endpoint, { action: 'query', meta: 'tokens' }), {
      session,
    })
    const token = tokens.query?.tokens?.csrftoken
    if (token) {
      const body = new URLSearchParams({ action: 'logout', token })
      await fetchJson(sessionUrl(endpoint, {}), { method: 'POST', body, session })
    }
  } catch {
    // The session is forgotten here; the wiki expires it on its own
  }
}

/* *************************************************************** */
/* 1. Fetch core file information from Commons API *************** */

/**
 * Fetches who uploaded a file and when, from the Commons API.
 * For a file uploaded again, this is the latest version's uploader and date.
 *
 * @param {string} filename File name, with or without the `File:` prefix.
 * @returns {Promise<{ filename: string, mediaId: string, uploader: string, uploadDate: string, uploadDateFormatted: string }>}
 * @throws {Error} When the file does not exist on Commons or the request fails.
 */
async function getFileInfo(filename) {
  const title = filename.startsWith('File:') ? filename : `File:${filename}`
  const data = await fetchJson(
    apiUrl(COMMONS_API, {
      action: 'query',
      prop: 'imageinfo',
      iiprop: 'user|timestamp',
      titles: title,
      formatversion: '2',
    }),
  )
  const page = data.query?.pages?.[0]
  if (!page || page.missing || !page.imageinfo?.length) {
    throw new Error(`File not found on Commons: ${title}`)
  }
  const imageInfo = page.imageinfo[0]

  return {
    filename: title,
    mediaId: 'M' + page.pageid,
    uploader: imageInfo.user,
    uploadDate: imageInfo.timestamp,
    uploadDateFormatted: new Date(imageInfo.timestamp).toISOString().split('T')[0],
  }
}

/* *************************************************************** */
/* 2. Use filename for properties ******************************** */

/**
 * Media type of a Lingua Libre file, by extension, as `LINGUALIBRE_FILENAME` accepts them.
 * Recordings are .wav (older ones .ogg); sign language recordings are .webm videos.
 */
const MEDIA_TYPES = {
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  webm: 'video/webm',
}

/** File extension of a media type, the reverse of `MEDIA_TYPES`. */
const EXTENSIONS = {
  'audio/wav': '.wav',
  'audio/ogg': '.ogg',
  'video/webm': '.webm',
}

// "LL-<language QID>[ (<code>)]-<speaker and word>.<extension>", once `_` became spaces.
// The code is missing from early recordings ("LL-Q427614-Jiròni B.-Vidais.wav") and can
// follow the QID without a space ("LL-Q200(bkc)-...").
const LL_TITLE = /^LL-(Q\d+) ?(?:\(([^()]+)\))?-(.+)\.([A-Za-z0-9]{2,5})$/

/** MediaWiki form of a title or a username: `_` and repeated spaces become one space. */
function normalizeName(name) {
  return String(name ?? '')
    .replace(/[_\s]+/g, ' ')
    .trim()
}

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * Splits "<speaker>-<word>" or "<speaker> (<recordist>)-<word>".
 * The uploader, when given and found in the title, tells exactly where the speaker ends.
 * Otherwise the structure decides, with an `ambiguous-split` warning when a `-` in a name
 * or in the word could move the boundary.
 */
function splitSpeakerAndWord(rest, uploader) {
  if (uploader) {
    if (rest === uploader) {
      return { speaker: uploader, recordist: uploader, word: '', warnings: ['no-word'] }
    }
    if (rest.startsWith(`${uploader}-`)) {
      return {
        speaker: uploader,
        recordist: uploader,
        word: rest.slice(uploader.length + 1),
        warnings: [],
      }
    }
    const withUploader = rest.match(new RegExp(`^(.+?) ?\\(${escapeRegExp(uploader)}\\)-(.*)$`))
    if (withUploader) {
      return { speaker: withUploader[1], recordist: uploader, word: withUploader[2], warnings: [] }
    }
  }

  // The uploader is unknown, or did not record this file (it was uploaded again)
  const parsed = splitByStructure(rest)
  if (uploader) parsed.warnings.push('uploader-mismatch')
  return parsed
}

function splitByStructure(rest) {
  const withRecordist = rest.match(/^(.+?) ?\(([^()]+)\)-(.*)$/)
  if (withRecordist) {
    const [, speaker, recordist, word] = withRecordist
    return { speaker, recordist, word, warnings: speaker.includes('-') ? ['ambiguous-split'] : [] }
  }

  const dash = rest.indexOf('-')
  if (dash === -1) {
    return { speaker: rest, recordist: rest, word: '', warnings: ['no-word'] }
  }
  const speaker = rest.slice(0, dash),
    word = rest.slice(dash + 1)
  return {
    speaker,
    recordist: speaker,
    word,
    warnings: word.includes('-') ? ['ambiguous-split'] : [],
  }
}

/**
 * Parses a Lingua Libre filename into Wikidata and Commons properties.
 *
 * Accepts titles as the API gives them (`File:`, spaces) and as dumps give them (no prefix,
 * `_`); output strings always use spaces. Never throws on a Lingua Libre title: problems are
 * listed in `warnings`:
 * - `no-iso`: no language code after the QID, as in early recordings; `iso639_3` is `null`.
 * - `ambiguous-split`: no uploader given (or not found) and a `-` makes the speaker/word
 *   boundary a guess. The first `-` is used; pass the uploader to be sure.
 * - `uploader-mismatch`: the uploader is not in the title (someone else uploaded it again);
 *   speaker and recordist come from the title.
 * - `no-word`: nothing after the speaker; `P9533` is `''`.
 * - `unknown-extension`: an extension not in `MEDIA_TYPES`; `P1163` is `null`.
 *
 * @example
 * filenameToProperties('File:LL-Q150 (fra)-Merlin (Yug)-yellow potato.wav', 'Yug')
 * // { P407: 'Q150', iso639_3: 'fra', P10894: 'Merlin', P10893: 'Yug', P9533: 'yellow potato', warnings: [], ... }
 * filenameToProperties('LL-Q427614-Jiròni_B.-Vidais.wav')
 * // { P407: 'Q427614', iso639_3: null, P10894: 'Jiròni B.', P10893: 'Jiròni B.', P9533: 'Vidais', warnings: ['no-iso'], ... }
 *
 * @param {string} filename A Lingua Libre filename, such as `File:LL-Q150 (fra)-Yug-bonjour.wav`
 *   or `LL-Q150_(fra)-Yug-bonjour.wav`.
 * @param {string} [uploader] The recordist's username, when known. It removes the guess when a
 *   name or the word contains `-`.
 * @param {string} [date=''] Recording date, returned as `P10135`.
 * @returns {{ P31: string, P407: string, P9533: string, iso639_3: string|null, P10893: string, P10894: string, P10135: string, P1163: string|null, qualifier: string|null, warnings: string[] }|null}
 *   `null` when the title is not a Lingua Libre recording.
 */
function filenameToProperties(filename, uploader, date = '') {
  const title = normalizeName(filename).replace(/^(File|Image):/i, '')
  const match = title.match(LL_TITLE)
  if (!match) return null

  const [, langQid, langIso, rest, extension] = match
  const mediaType = MEDIA_TYPES[extension.toLowerCase()] ?? null
  const { speaker, recordist, word, warnings } = splitSpeakerAndWord(rest, normalizeName(uploader))
  if (!langIso) warnings.unshift('no-iso')
  if (!mediaType) warnings.push('unknown-extension')

  const qualifierMatch = word.match(/\(([^()]+)\)$/)

  return {
    P31: mediaType === 'video/webm' ? 'Q34508' : 'Q108167708', // instance of : video recording Q34508, pronunciation audio Q108167708
    P407: langQid, // language of work
    P9533: word, // transcription
    iso639_3: langIso ?? null, // iso639-3 code, to qualify the language if P9533
    P10893: recordist, // recordist
    P10894: speaker, // spoken by
    P10135: date, // recording date
    P1163: mediaType,
    qualifier: qualifierMatch ? qualifierMatch[1] : null,
    warnings,
  }
}

/* *************************************************************** */
/* 3. Use properties to filename ********************************* */

/**
 * Builds a Lingua Libre filename from properties, the reverse of `filenameToProperties`.
 *
 * @param {{ P407: string, P9533: string, P10893: string, P10894: string, P1163: string, qualifier?: string|null }} properties
 * @param {Object<string, { iso639_3?: string, iso639_1?: string }>} languagesByQids
 *   Maps a language QID to its ISO codes. An unknown language takes `properties.iso639_3`,
 *   or else becomes `mis`.
 * @returns {string} A filename such as `LL-Q150_(fra)-Yug-bonjour.wav`, without `File:`.
 */
function propertiesToFilename(properties, languagesByQids) {
  // Get language ISO code from QID
  const langQid = properties.P407
  const language = languagesByQids[langQid]
  const langIso = language?.iso639_3 || language?.iso639_1 || properties.iso639_3 || 'mis'

  // Determine file extension based on media type
  const extension = EXTENSIONS[properties.P1163] ?? '.webm'

  // Build the speaker part
  // If speaker is same as uploader, use just uploader name with dash
  // Otherwise, use "speaker (uploader)" format
  let speakerPart
  if (properties.P10894 === properties.P10893) {
    speakerPart = `-${properties.P10893}`
  } else {
    speakerPart = `-${properties.P10894} (${properties.P10893})`
  }

  // Build the word part
  // filenameToProperties keeps the qualifier in P9533: do not add it twice
  let wordPart = `-${properties.P9533}`
  if (properties.qualifier && !wordPart.endsWith(`(${properties.qualifier})`)) {
    wordPart = wordPart + ` (${properties.qualifier})`
  }

  // Construct the full filename
  return `LL-${langQid} (${langIso})${speakerPart}${wordPart}${extension}`.replace(/\s+/g, '_')
}

/* *************************************************************** */
/* 4. Fetch SDC data from Commons ******************************** */
// Structured Data on Commons: https://www.mediawiki.org/wiki/Wikibase/API

/**
 * Builds the Commons API URL that returns a file's structured data (MediaInfo entity).
 *
 * @param {string} filename File name, with or without the `File:` prefix.
 * @returns {string}
 */
function urlFileSDC(filename) {
  const title = `File:${filename.replace('File:', '').replace(/\s+/g, '_')}`
  return apiUrl(COMMONS_API, { action: 'wbgetentities', sites: 'commonswiki', titles: title })
}

/**
 * Fetches a file's MediaInfo entity from a `urlFileSDC` URL.
 *
 * @param {string} url
 * @returns {Promise<object|null>} The entity, or `null` when the request fails.
 *   A file that does not exist gives an entity with a `missing` key.
 */
async function fetchFileSDC(url) {
  try {
    const data = await fetchJson(url)
    return Object.values(data.entities)[0] ?? null
  } catch (error) {
    console.error('lingualibre: could not fetch structured data:', error)
    return null
  }
}

/**
 * Flattens a MediaInfo entity into `{ title, pageid, modified, Pxxx: value }`.
 * Only the first statement of each property is read. When that statement has
 * qualifiers, its value is replaced by `{ hash, Pyyy: qualifierValue }`.
 *
 * @param {object} entity A MediaInfo entity, as `fetchFileSDC` returns it.
 * @returns {Object<string, *>}
 */
function flattenSDC(entity) {
  const claims = entity.statements || {}
  const result = {}
  if (entity.title) {
    result['title'] = entity.title.replace('File:', '')
  }
  if (entity.pageid) {
    result['pageid'] = entity.pageid
  }
  if (entity.modified) {
    result['modified'] = entity.modified
  }

  for (const [prop, statements] of Object.entries(claims)) {
    if (!statements || !statements.length) continue
    const statement = statements[0]
    const snak = statement.mainsnak
    const qualifiers = statement.qualifiers || null
    if (!snak || (snak.snaktype !== 'value' && snak.snaktype !== 'somevalue')) continue

    // Handle different datatypes
    if (snak.datavalue && snak.snaktype === 'value') {
      const value = snak.datavalue.value
      if (snak.datavalue.type === 'wikibase-entityid') {
        result[prop] = value.id
      } else if (snak.datavalue.type === 'string') {
        result[prop] = value
      } else if (snak.datavalue.type === 'monolingualtext') {
        result[prop] = value
      } else if (snak.datavalue.type === 'quantity') {
        result[prop] = value.amount
      } else if (snak.datavalue.type === 'time') {
        result[prop] = value.time
      } else {
        result[prop] = value
      }
    }
    // Process qualifiers
    if (qualifiers) {
      result[prop] = { hash: snak.hash }
      for (const [qualifierPid, qualifierValues] of Object.entries(qualifiers)) {
        if (!qualifierValues || !qualifierValues.length) continue
        const qualSnak = qualifierValues[0]
        if (qualSnak.snaktype !== 'value') continue
        const qualValue = qualSnak.datavalue.value
        if (qualSnak.datavalue.type === 'wikibase-entityid') {
          result[prop][qualifierPid] = qualValue.id
        } else if (qualSnak.datavalue.type === 'string') {
          result[prop][qualifierPid] = qualValue
        } else if (qualSnak.datavalue.type === 'monolingualtext') {
          result[prop][qualifierPid] = qualValue
        }
      }
    }
  }
  return result
}

/* *************************************************************** */
/* 5. Given qid and iso, get label ******************************* */

/**
 * Fetches a Wikidata entity's label in one language.
 *
 * @param {string} qid Such as `Q150`.
 * @param {string} iso Language code of the label, such as `fr`.
 * @returns {Promise<string>} The label, or the QID when there is none or the request fails.
 */
async function fetchEntityLabel(qid, iso) {
  try {
    const data = await fetchJson(
      apiUrl(WIKIDATA_API, { action: 'wbgetentities', ids: qid, props: 'labels', languages: iso }),
    )
    return data.entities?.[qid]?.labels?.[iso]?.value ?? qid
  } catch (error) {
    console.error(`lingualibre: could not fetch the label of ${qid}:`, error)
    return qid
  }
}

/* *************************************************************** */
/* 6. Build Recording Metadata Object **************************** */

/**
 * Builds a display-ready object for a recording, from its filename, its uploader
 * and, when the file has structured data, its language labels.
 *
 * @param {{ title: string, timestamp?: string }} item The file title and its date.
 * @param {string} currentLanguageIso Interface language, for the `language.ui` label.
 * @param {Object<string, { iso639_1?: string, iso639_3?: string, nativeLabel?: string, label?: string }>} [languagesByQids={}]
 *   Known languages; their labels save a Wikidata request.
 * @returns {Promise<{ title: string, speaker: string, recordist: string, audioUrl: string, timestamp: string, language: { qid: string, iso: string, autonym: string, ui: string } }>}
 * @throws {Error} When the file does not exist on Commons.
 */
async function enhanceRecordingMetadata(item, currentLanguageIso, languagesByQids = {}) {
  const title = item.title

  // The uploader's name tells where the speaker ends and the word begins in the filename
  const { uploader } = await getFileInfo(title)
  const {
    P407: langQid,
    iso639_3,
    P9533,
    P10893,
    P10894,
  } = filenameToProperties(title, uploader) ?? {}
  let P407 = langQid
  let languageLabelAutonym = ''
  let languageLabelUI = ''

  // Language labels are only looked up for files that have structured data
  const entity = await fetchFileSDC(urlFileSDC(title))
  if (entity?.statements) {
    P407 = P407 || 'Q1860' // fall back to English
    const language = languagesByQids?.[P407]
    const nativeIso = language?.iso639_1 || language?.iso639_3 || 'en'
    languageLabelAutonym = language?.nativeLabel || (await fetchEntityLabel(P407, nativeIso))
    languageLabelUI = language?.label || (await fetchEntityLabel(P407, currentLanguageIso || 'en'))
  }

  return {
    title: P9533 || title,
    speaker: P10894 || '',
    recordist: P10893 || P10894 || '',
    audioUrl: `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(title)}`,
    timestamp: item.timestamp || 'n/a',
    language: {
      qid: P407 || '',
      iso: iso639_3 || '',
      autonym: languageLabelAutonym || iso639_3 || 'no autonym',
      ui: languageLabelUI || iso639_3 || 'no ui-label',
    },
  }
}

/* *************************************************************** */
/* 7. Stream log events (uploads...), most recent first ********** */
// Uses list=logevents: log actions (uploads, moves, deletions...), not plain page edits.
// https://www.mediawiki.org/wiki/API:Logevents

/**
 * A log event, as the stream functions yield it.
 *
 * @typedef {object} LogEvent
 * @property {number} logid
 * @property {string} [title] Page title, such as `File:LL-Q150 (fra)-Yug-bonjour.wav`.
 *   Missing when an administrator hid it.
 * @property {string} type Log type, such as `upload`.
 * @property {string} action Log action, such as `upload` or `overwrite`.
 * @property {string} [user] Missing when an administrator hid it.
 * @property {string} timestamp ISO 8601 date, such as `2026-12-16T19:26:22Z`.
 */

/**
 * Options shared by the stream functions.
 *
 * @typedef {object} StreamOptions
 * @property {number|string} [limit='max'] Items per API request: a positive integer or
 *   `'max'`. Anonymous requests get at most 500, so higher values become 500; after
 *   `login()` with an account that has `apihighlimits`, at most 5,000.
 * @property {number|'all'} [total] Items in all: a positive integer, or `'all'` for the
 *   whole log. Defaults to `limit`, so a single request.
 * @property {string} [type='uploads'] A log type such as `'move'` or `'delete'`, or `'all'`.
 * @property {string} [wiki='commons'] `'commons'`, a `lang.project` name such as
 *   `'fr.wiktionary'` (`.org` is added), or a host name such as `'www.wikidata.org'`.
 */

/** Lingua Libre's OAuth consumers, as the change tags Wikimedia gives their actions. */
const LINGUALIBRE_OAUTHS = 'OAuth+CID%3A+14580|OAuth+CID%3A+14996|OAuth+CID%3A+15019'

const WIKI_HOSTS = {
  commons: 'commons.wikimedia.org',
}

// Items per request the API allows: 500 anonymously, 5,000 to an account with the
// `apihighlimits` right, once logged in with `login()`.
const API_MAX_LIMIT = 500
const API_HIGH_LIMIT = 5000

// 'commons' → commons.wikimedia.org, 'fr.wiktionary' → fr.wiktionary.org, hosts pass through
function wikiToApiUrl(wiki = 'commons') {
  const host = WIKI_HOSTS[wiki] || (/\.org$/.test(wiki) ? wiki : `${wiki}.org`)
  return `https://${host}/w/api.php`
}

// Items per request: 'max', 20 or '20' → 500, 20, 20. Values above 500 become 500, or
// above 5,000 when the endpoint's session has `apihighlimits`.
function normalizeLimit(limit = 'max', endpoint = COMMONS_API) {
  const max = SESSIONS.get(endpoint)?.highLimits ? API_HIGH_LIMIT : API_MAX_LIMIT
  if (limit === 'max') return max
  const n = Number(limit)
  if (!Number.isInteger(n) || n < 1) {
    throw new Error(`Invalid limit "${limit}": use "max" or a positive integer`)
  }
  return Math.min(n, max)
}

// Items in all: none → one request's worth (`limit`); 'all' or Infinity → the whole log
function normalizeTotal(total, limit) {
  if (total === undefined || total === null) return limit
  if (total === 'all' || total === Infinity) return Infinity
  const n = Number(total)
  if (!Number.isInteger(n) || n < 1) {
    throw new Error(`Invalid total "${total}": use "all" or a positive integer`)
  }
  return n
}

// 'uploads' → 'upload' (the log type); 'all' → no type filter
function normalizeLogType(type = 'uploads') {
  if (!type || type === 'all') return null
  return type === 'uploads' ? 'upload' : type
}

// 'OAuth+CID%3A+14580|OAuth CID: 14996', [15019] → ['OAuth CID: 14580', 'OAuth CID: 14996', 'OAuth CID: 15019']
function normalizeOAuthTags(oauths = LINGUALIBRE_OAUTHS) {
  const list = Array.isArray(oauths) ? oauths : String(oauths).split('|')
  return list
    .map((tag) => decodeURIComponent(String(tag).replace(/\+/g, ' ')).trim())
    .filter(Boolean)
    .map((tag) => (/^\d+$/.test(tag) ? `OAuth CID: ${tag}` : tag))
}

/**
 * Streams log events, newest first, with an optional tag or user filter.
 * Pages follow the API's `continue` values until `total` items are read or the log ends.
 *
 * @param {StreamOptions & { tag?: string|null, user?: string|null }} [options]
 *   `tag`: a change tag such as `'OAuth CID: 15019'`. `user`: a username.
 * @returns {AsyncGenerator<LogEvent>}
 * @throws {Error} On an invalid option, an HTTP error or an API error.
 */
async function* streamLogEvents({
  wiki = 'commons',
  type = 'uploads',
  limit = 'max',
  total,
  tag = null,
  user = null,
} = {}) {
  const endpoint = wikiToApiUrl(wiki)
  const pageSize = normalizeLimit(limit, endpoint)
  let remaining = normalizeTotal(total, pageSize)
  const params = {
    action: 'query',
    list: 'logevents',
    leprop: 'ids|title|type|user|timestamp',
    ledir: 'older',
    formatversion: '2',
  }
  const logType = normalizeLogType(type)
  if (logType) params.letype = logType
  if (tag) params.letag = tag
  if (user) params.leuser = user

  // The API returns `continue` while there is more: it is sent back unchanged.
  let next = {}
  while (next && remaining > 0) {
    // Ask only for what is still needed: total 50 by 20 → 20, 20, 10
    const lelimit = String(Math.min(pageSize, remaining))
    const data = await fetchJson(apiUrl(endpoint, { ...params, lelimit, ...next }))

    for (const event of data.query?.logevents || []) {
      if (remaining <= 0) break
      remaining--
      yield {
        logid: event.logid,
        title: event.title,
        type: event.type,
        action: event.action,
        user: event.user,
        timestamp: event.timestamp,
      }
    }
    next = data.continue || null
  }
}

// Merges streams that are each sorted newest first into one stream sorted newest first,
// stopping after `total` items. Streams are read one at a time: Wikimedia asks clients
// to send requests in series, not in parallel.
async function* mergeNewestFirst(streams, total = Infinity) {
  try {
    const heads = []
    for (const stream of streams) heads.push(await stream.next())
    for (let count = 0; count < total;) {
      let newest = -1
      heads.forEach((head, i) => {
        if (head.done) return
        const best = heads[newest]?.value
        const { timestamp, logid } = head.value
        if (
          newest === -1 ||
          timestamp > best.timestamp ||
          (timestamp === best.timestamp && logid > best.logid)
        ) {
          newest = i
        }
      })
      if (newest === -1) return
      yield heads[newest].value
      // Advance only if more items are wanted, to avoid fetching a page for nothing
      if (++count < total) heads[newest] = await streams[newest].next()
    }
  } finally {
    // Close the inner streams when the caller stops early
    await Promise.all(streams.map((stream) => stream.return()))
  }
}

/**
 * Streams log events made through OAuth apps, newest first.
 * The API filters on one tag per request, so each tag gets its own stream and the
 * streams are merged. Each reads at most `total` items, all the merge can need.
 *
 * @param {StreamOptions & { oauths?: string|Array<string|number>, user?: string|null }} [options]
 *   `oauths`: tags joined by `|`, URL-encoded or not, or an array of tags or consumer ids.
 *   Defaults to `LINGUALIBRE_OAUTHS`. `user`: only this user's actions.
 * @returns {AsyncGenerator<LogEvent>}
 */
function streamOAuthContributions({
  oauths = LINGUALIBRE_OAUTHS,
  limit = 'max',
  total,
  type = 'uploads',
  wiki = 'commons',
  user = null,
} = {}) {
  const tags = normalizeOAuthTags(oauths)
  const streams = tags.map((tag) => streamLogEvents({ wiki, type, limit, total, tag, user }))
  return mergeNewestFirst(streams, normalizeTotal(total, normalizeLimit(limit, wikiToApiUrl(wiki))))
}

/**
 * Streams one user's log events, newest first.
 *
 * @param {StreamOptions & { user?: string }} [options] `user` defaults to `'yug'`.
 * @returns {AsyncGenerator<LogEvent>}
 */
function streamUserContributions({
  user = 'yug',
  limit = 'max',
  total,
  type = 'uploads',
  wiki = 'commons',
} = {}) {
  return streamLogEvents({ wiki, type, limit, total, user })
}

/**
 * Streams everyone's log events on the wiki, newest first.
 *
 * @param {StreamOptions} [options]
 * @returns {AsyncGenerator<LogEvent>}
 */
function streamRecentChanges({ limit = 'max', total, type = 'uploads', wiki = 'commons' } = {}) {
  return streamLogEvents({ wiki, type, limit, total })
}

/* *************************************************************** */
/* 8. Stream a user's current recordings, most recent first ******* */
// Uses list=allimages: current file names, deleted files left out.
// https://www.mediawiki.org/wiki/API:Allimages

/** Matches a Lingua Libre recording's file title, such as `File:LL-Q150 (fra)-Yug-bonjour.wav`. */
const LINGUALIBRE_FILENAME = /^File:LL-Q\d+.*\.(wav|ogg|webm)$/i

/**
 * A file, as `streamUserRecordings` yields it.
 *
 * @typedef {object} Recording
 * @property {string} title Current file title, such as `File:LL-Q150 (fra)-Yug-bonjour.wav`.
 * @property {string} user Uploader of the file's latest version.
 * @property {string} timestamp ISO 8601 date of the latest version, such as `2026-12-16T19:26:22Z`.
 */

/**
 * Streams a user's Lingua Libre recordings, newest first, under their current names.
 * Needs no category and no OAuth consumer id: it reads all the files the user uploaded
 * and keeps those whose title matches `LINGUALIBRE_FILENAME`.
 *
 * The API cannot filter by user and by name prefix in the same request (`aiuser` needs
 * `aisort=timestamp`, `aiprefix` needs `aisort=name`), so the title is checked here.
 * A file belongs to whoever uploaded its latest version: a recording that another user
 * uploaded again moves to that user.
 *
 * @param {object} [options]
 * @param {string} [options.user='yug'] Username.
 * @param {number|string} [options.limit='max'] Files per API request: a positive integer
 *   or `'max'`. Every request uses this size, as other files are skipped.
 * @param {number|'all'} [options.total] Recordings in all: a positive integer, or `'all'`.
 *   Defaults to `limit`. A user with many other files may need several requests.
 * @param {string} [options.wiki='commons'] As in `StreamOptions`.
 * @returns {AsyncGenerator<Recording>}
 * @throws {Error} On an invalid option, an HTTP error or an API error.
 */
async function* streamUserRecordings({
  user = 'yug',
  limit = 'max',
  total,
  wiki = 'commons',
} = {}) {
  const endpoint = wikiToApiUrl(wiki)
  const pageSize = normalizeLimit(limit, endpoint)
  let remaining = normalizeTotal(total, pageSize)
  const params = {
    action: 'query',
    list: 'allimages',
    aiuser: user,
    aisort: 'timestamp',
    aidir: 'descending',
    aiprop: 'timestamp|user',
    // Not reduced to what is left: most of a page can be other files
    ailimit: String(pageSize),
    formatversion: '2',
  }

  // The API returns `continue` while there is more: it is sent back unchanged.
  let next = {}
  while (next && remaining > 0) {
    const data = await fetchJson(apiUrl(endpoint, { ...params, ...next }))

    for (const file of data.query?.allimages || []) {
      if (remaining <= 0) break
      if (!LINGUALIBRE_FILENAME.test(file.title)) continue
      remaining--
      yield { title: file.title, user: file.user, timestamp: file.timestamp }
    }
    next = data.continue || null
  }
}

/* *************************************************************** */
/* 9. Stream the recordings of categories, newest first *********** */
// Uses generator=categorymembers with prop=imageinfo: current file names and file info.
// https://www.mediawiki.org/wiki/API:Categorymembers
// https://www.mediawiki.org/wiki/API:Imageinfo

/**
 * A file, as `streamCategoryRecordings` yields it.
 *
 * @typedef {object} CategoryRecording
 * @property {string} title Current file title, such as `File:LL-Q150 (fra)-Yug-bonjour.wav`.
 * @property {number} pageid Commons page id.
 * @property {string|null} user Uploader of the file's latest version.
 * @property {string|null} timestamp ISO 8601 date of the latest version.
 * @property {string|null} url URL of the file on upload.wikimedia.org, without tracking
 *   parameters.
 * @property {number|null} size File size in bytes.
 */

// 'Lingua_Libre_pronunciation-fra' → 'Category:Lingua Libre pronunciation-fra'
function normalizeCategory(name) {
  const bare = normalizeName(name)
    .replace(/^Category ?:/i, '')
    .trim()
  if (!bare) throw new Error(`Invalid category "${name}"`)
  return `Category:${bare}`
}

// Commons adds tracking parameters to file URLs: '….wav?utm_source=commons…' → '….wav'
function stripTrackingParams(url) {
  if (!url) return null
  const clean = new URL(url)
  for (const key of [...clean.searchParams.keys()]) {
    if (key.startsWith('utm_')) clean.searchParams.delete(key)
  }
  return clean.href
}

// '2026-09-20' → '2026-09-20T00:00:00Z'
function normalizeSince(since) {
  const date = new Date(since)
  if (since === '' || Number.isNaN(date.getTime())) {
    throw new Error(`Invalid since "${since}": use a date such as "2026-09-20"`)
  }
  return date.toISOString().replace(/\.\d{3}Z$/, 'Z')
}

/**
 * Streams the Lingua Libre recordings of one or more categories, with their file info.
 * Each category gives its files newest first, by the date they were added to it (for
 * Lingua Libre, the upload date). Categories are read in turn, and a file in several of
 * them is yielded once. Titles that do not match `LINGUALIBRE_FILENAME` are skipped.
 *
 * A response can lack the file info of some pages: the API then sends `iicontinue`, and
 * the pages are yielded once their info is complete (`batchcomplete`). Within a page of
 * results, files come by decreasing page id.
 *
 * @param {object} options
 * @param {string|string[]} options.categories Category names, with or without
 *   `Category:`, spaces or underscores: an array, or names joined by `|`.
 * @param {number|string} [options.limit='max'] Files per API request: a positive integer
 *   or `'max'`. Every request uses this size, as other files are skipped.
 * @param {number|'all'} [options.total] Recordings in all: a positive integer, or `'all'`.
 *   Defaults to `limit`.
 * @param {string|Date} [options.since] Optional, no default: only files added to the
 *   category since this date, such as `'2026-09-20'`. Without it, the whole category.
 * @param {string} [options.wiki='commons'] As in `StreamOptions`.
 * @returns {AsyncGenerator<CategoryRecording>}
 * @throws {Error} On an invalid option, an HTTP error or an API error.
 */
async function* streamCategoryRecordings({
  categories,
  limit = 'max',
  total,
  since,
  wiki = 'commons',
} = {}) {
  const names = Array.isArray(categories) ? categories : String(categories ?? '').split('|')
  const titles = names.map(normalizeCategory)
  if (!titles.length) throw new Error('No category given')
  const endpoint = wikiToApiUrl(wiki)
  const pageSize = normalizeLimit(limit, endpoint)
  let remaining = normalizeTotal(total, pageSize)
  const params = {
    action: 'query',
    generator: 'categorymembers',
    gcmtype: 'file',
    gcmsort: 'timestamp',
    gcmdir: 'older',
    // Not reduced to what is left: some files may not be recordings
    gcmlimit: String(pageSize),
    prop: 'imageinfo',
    iiprop: 'user|timestamp|url|size',
    formatversion: '2',
  }
  if (since !== undefined && since !== null) params.gcmend = normalizeSince(since)

  const seen = new Set()
  for (const gcmtitle of titles) {
    // The API returns `continue` while there is more: it is sent back unchanged.
    let next = {}
    let batch = new Map()
    while (next && remaining > 0) {
      const data = await fetchJson(apiUrl(endpoint, { ...params, gcmtitle, ...next }))
      for (const page of data.query?.pages || []) {
        const known = batch.get(page.pageid)
        if (!known) batch.set(page.pageid, page)
        else if (page.imageinfo && !known.imageinfo) known.imageinfo = page.imageinfo
      }
      next = data.continue || null
      if (!data.batchcomplete && next) continue

      const pages = [...batch.values()].sort((a, b) => b.pageid - a.pageid)
      batch = new Map()
      for (const page of pages) {
        if (remaining <= 0) break
        if (!LINGUALIBRE_FILENAME.test(page.title) || seen.has(page.title)) continue
        seen.add(page.title)
        remaining--
        const info = page.imageinfo?.[0] || {}
        yield {
          title: page.title,
          pageid: page.pageid,
          user: info.user ?? null,
          timestamp: info.timestamp ?? null,
          url: stripTrackingParams(info.url),
          size: info.size ?? null,
        }
      }
    }
    if (remaining <= 0) break
  }
}

/**
 * Collects a stream's items into an array, then stops the stream.
 *
 * @template T
 * @param {AsyncIterable<T>} stream
 * @param {number} [count=Infinity] Stop after this many items.
 * @returns {Promise<T[]>}
 */
async function takeFromStream(stream, count = Infinity) {
  const items = []
  if (count <= 0) return items
  for await (const item of stream) {
    items.push(item)
    if (items.length >= count) break
  }
  return items
}

export {
  getFileInfo,
  filenameToProperties,
  propertiesToFilename,
  urlFileSDC,
  fetchFileSDC,
  flattenSDC,
  fetchEntityLabel,
  enhanceRecordingMetadata,
  login,
  logout,
  LINGUALIBRE_OAUTHS,
  streamLogEvents,
  streamOAuthContributions,
  streamUserContributions,
  streamRecentChanges,
  LINGUALIBRE_FILENAME,
  streamUserRecordings,
  streamCategoryRecordings,
  takeFromStream,
}
