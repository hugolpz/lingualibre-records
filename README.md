# @hugolpz/lingualibre

Utilities for [Lingua Libre](https://lingualibre.org) audio recordings hosted on Wikimedia Commons:

- parse a recording filename into Wikidata/Commons properties, and build a filename back from them,
- fetch file info and Structured Data on Commons (SDC),
- fetch Wikidata labels,
- build a display-ready metadata object for a recording,
- stream upload logs and the recordings of users and categories, anonymously or, in Node.js, logged in with a bot password for 5,000 items per request.

Works in browsers and in Node.js 18+ (it uses the global `fetch`). No dependencies.

## Install

```bash
npm install @hugolpz/lingualibre
```

## Usage

```js
import { filenameToProperties, propertiesToFilename } from '@hugolpz/lingualibre'

filenameToProperties('File:LL-Q12473479 (tes)-Hariati (Heni say)-buyut.wav', 'Heni say')
// {
//   P31: 'Q108167708',  // instance of: pronunciation
//   P407: 'Q12473479',  // language of work
//   P9533: 'buyut',     // transcription
//   iso639_3: 'tes',
//   P10893: 'Heni say', // recordist (uploader)
//   P10894: 'Hariati',  // spoken by
//   P10135: '',         // recording date
//   P1163: 'audio/wav', // media type
//   qualifier: null,
//   warnings: [],
// }

// Dump titles (no `File:`, `_` for spaces) and no uploader also work.
// Problems are reported in `warnings` instead of throwing.
filenameToProperties('LL-Q427614-Jiròni_B.-Vidais.wav')
// { P407: 'Q427614', iso639_3: null, P10894: 'Jiròni B.', P10893: 'Jiròni B.', P9533: 'Vidais', warnings: ['no-iso'], ... }

propertiesToFilename(
  { P407: 'Q150', P9533: 'bonjour', P10893: 'Yug', P10894: 'Yug', P1163: 'audio/wav' },
  { Q150: { iso639_3: 'fra' } },
)
// 'LL-Q150_(fra)-Yug-bonjour.wav'
```

## API

| Function | Returns |
| --- | --- |
| `getFileInfo(filename)` | `Promise<{ filename, mediaId, uploader, uploadDate, uploadDateFormatted }>` from the Commons API. For a file uploaded again, the latest version's uploader and date. Throws when the file does not exist. |
| `filenameToProperties(filename, uploader?, date?)` | Properties parsed from a Lingua Libre filename, with or without `File:`, with spaces or `_`; strings come back with spaces. `null` for a title that is not a Lingua Libre recording. The uploader is optional: pass it when known, so a `-` inside a name or a word cannot move the speaker/word boundary. A `.webm` sign language video gets `P1163: 'video/webm'` and `P31: 'Q34508'` (video recording); a `.wav` or `.ogg` gets `audio/wav` or `audio/ogg` and `Q108167708`. `warnings` lists problems, see below. |
| `propertiesToFilename(properties, languagesByQids)` | A Lingua Libre filename. `languagesByQids` maps a QID to `{ iso639_3?, iso639_1? }`; an unknown language takes `properties.iso639_3`, or else becomes `mis`. |
| `urlFileSDC(filename)` | The Commons `wbgetentities` URL for the file |
| `fetchFileSDC(url)` | `Promise<entity \| null>`: `null` when the request fails |
| `flattenSDC(entity)` | A flat `{ Pxxx: value }` object from the entity's statements |
| `fetchEntityLabel(qid, iso)` | `Promise<string>`: the Wikidata label, or the QID if there is none |
| `enhanceRecordingMetadata(item, currentLanguageIso, languagesByQids)` | `Promise<{ title, speaker, recordist, audioUrl, timestamp, language: { qid, iso, autonym, ui } }>` for an item `{ title, timestamp }` |
| `login({ username, password, wiki? })` | Node.js only. `Promise<{ wiki, username, highLimits }>`: logs in with a bot password; see [Server-side login](#server-side-login) |
| `logout({ wiki? })` | `Promise<void>`: requests to the wiki are anonymous again |

### Filename warnings

`filenameToProperties` never throws on a Lingua Libre title. It lists what it had to guess or could not find:

| Warning | Meaning |
| --- | --- |
| `no-iso` | No language code after the QID, as in early recordings (`LL-Q427614-Jiròni B.-Vidais.wav`). `iso639_3` is `null`. |
| `ambiguous-split` | No uploader given (or not found in the title) and a `-` in a name or in the word makes the speaker/word boundary a guess. The first `-` is used. |
| `uploader-mismatch` | The uploader given is not in the title, e.g. the file was uploaded again by someone else. Speaker and recordist come from the title. |
| `no-word` | Nothing after the speaker. `P9533` is `''`. |
| `unknown-extension` | Not `.wav`, `.ogg` or `.webm`. `P1163` is `null`. |

### Streams of uploads and other log events

These functions read Commons' log (`list=logevents`) from most recent to oldest. They return async generators that follow API continuation until they have `total` items. By default `total` equals `limit`, so a stream makes a single request. They cover log actions (uploads, moves, deletions…), not plain page edits.

```js
import {
  streamOAuthContributions,
  streamUserContributions,
  takeFromStream,
} from '@hugolpz/lingualibre'

// The 500 newest uploads made through Lingua Libre (one request per OAuth consumer)
for await (const item of streamOAuthContributions()) {
  console.log(item) // { logid, title, type: 'upload', action: 'upload', user, timestamp }
}

// The 50 newest, by requests of 20, 20 and 10 items
const last50 = await takeFromStream(streamOAuthContributions({ limit: 20, total: 50 }))

// The whole log, until a date
for await (const item of streamUserContributions({ total: 'all' })) {
  if (item.timestamp < '2026-12-01') break
}
```

| Function | Options and defaults |
| --- | --- |
| `streamOAuthContributions(options?)` | `oauths = LINGUALIBRE_OAUTHS` (`'OAuth+CID%3A+14580\|OAuth+CID%3A+14996\|OAuth+CID%3A+15019'`; also accepts an array or bare consumer ids), optional `user`. Each tag gets its own request stream, and the streams are merged newest first. |
| `streamUserContributions(options?)` | `user = 'yug'` |
| `streamRecentChanges(options?)` | Everyone's log events on the wiki |
| `streamLogEvents(options?)` | The base function: `tag`, `user` |
| `takeFromStream(stream, count?)` | `Promise<item[]>`: the stream's items, or its first `count` items, after which the stream is stopped |

Shared options:

- `limit = 'max'`: items per API request, `'max'` (the most the API allows) or a positive integer. Anonymous requests get at most 500 items, so higher values become 500.
- `total = limit`: items in all, a positive integer or `'all'` for the whole log. Each request asks only for what is still needed. With several OAuth consumers, `total` caps the merged stream.
- `type = 'uploads'`: a log type such as `'move'` or `'delete'`, or `'all'`.
- `wiki = 'commons'`: `'commons'`, a `lang.project` name such as `'fr.wiktionary'` (`.org` is added), or a host name such as `'www.wikidata.org'`.

### A user's recordings

`streamUserRecordings({ user, limit, total, wiki })` streams a user's Lingua Libre recordings, newest first, under their current names. It needs no category and no OAuth consumer id: it reads every file the user uploaded (`list=allimages`) and keeps the titles that match `LINGUALIBRE_FILENAME` (`File:LL-Q…` ending in `.wav`, `.ogg` or `.webm`). Deleted files are left out.

```js
import { streamUserRecordings, takeFromStream } from '@hugolpz/lingualibre'

const recordings = await takeFromStream(streamUserRecordings({ user: 'Yug', total: 'all' }))
// [{ title: 'File:LL-Q150 (fra)-Yug-bonjour.wav', user: 'Yug', timestamp: '2026-…' }, …]
```

- `limit` is the number of files per request, and `total` the number of recordings in all (default: `limit`). A user with many other files may need several requests to reach `total`.
- A file belongs to whoever uploaded its latest version: if another user uploads a new version of a recording, it moves to that user.
- Unlike the user's upload log (`streamUserContributions`), this gives current names and skips deleted files. Unlike the user's contributions (`list=usercontribs`), it does not count the redirects left by renaming someone else's files.

### Recordings of categories

`streamCategoryRecordings({ categories, limit, total, since, wiki })` streams the Lingua Libre recordings of one or more categories with their file info (`generator=categorymembers` with `prop=imageinfo`). It suits language or recordist categories, such as `Lingua Libre pronunciation-fra` or `Lingua Libre pronunciation by Yug`.

```js
import { streamCategoryRecordings, takeFromStream } from '@hugolpz/lingualibre'

const recordings = await takeFromStream(
  streamCategoryRecordings({ categories: 'Lingua Libre pronunciation-fra', total: 'all' }),
)
const recent = await takeFromStream(
  streamCategoryRecordings({ categories: 'Lingua Libre pronunciation-fra', since: '2026-09-20', total: 'all' }),
)
// [{ title: 'File:LL-Q150 (fra)-Yug-bonjour.wav', pageid: 123, user: 'Yug', timestamp: '2026-…',
//    url: 'https://upload.wikimedia.org/…', size: 45678 }, …]
```

- `categories`: an array, or names joined by `|`; `Category:`, spaces and underscores are optional. Categories are read in turn, and a file in several of them is yielded once.
- Each category gives its files newest first, by the date they were added to it (for Lingua Libre, the upload date). `since` is optional, with no default: it stops at that date, for a 30 or 90 days delta. Without it, the whole category is read.
- `user`, `timestamp`, `url` and `size` describe the file's latest version. Titles that do not match `LINGUALIBRE_FILENAME` are skipped, and `total` counts recordings.
- A request reads up to 500 files of the category, the anonymous limit, or 5,000 after `login()` with a bot account.

### Requests to Wikimedia

The functions follow the [API etiquette](https://www.mediawiki.org/wiki/API:Etiquette):

- Every request identifies the package in an `Api-User-Agent` header, as the [User-Agent policy](https://foundation.wikimedia.org/wiki/Policy:Wikimedia_Foundation_User-Agent_Policy) asks. In Node.js it also sets `User-Agent`; browsers do not let scripts set it.
- Requests are anonymous (`origin=*`) unless you `login()` (Node.js only), and sent one at a time, never in parallel.
- On HTTP 429 or 503, a request waits as long as `Retry-After` says and retries up to 3 times.

### Server-side login

In Node.js, `login({ username, password, wiki })` logs in with a [bot password](https://www.mediawiki.org/wiki/Manual:Bot_passwords) (Special:BotPasswords). Later requests to that wiki send the session cookies, and `limit: 'max'` gives 5,000 items per request instead of 500 when the account has the `apihighlimits` right (the `bot` group; for a bot password, the "High-volume (bot) access" grant). Reads need no other grant.

```js
import { login, logout, streamCategoryRecordings, takeFromStream } from '@hugolpz/lingualibre'

// Credentials come from the environment, never from code
await login({ username: process.env.BOT_USERNAME, password: process.env.BOT_PASSWORD })
// { wiki: 'commons.wikimedia.org', username: 'Example Bot', highLimits: true }
const recordings = await takeFromStream(
  streamCategoryRecordings({ categories: 'Lingua Libre pronunciation-fra', total: 'all' }),
)
await logout()
```

- `username` is `Account@BotPasswordName`; `wiki` defaults to `'commons'` and takes the same values as the stream options. One session per wiki.
- Logged-in requests drop `origin=*` and add `assert=user`: if the session expires, the API fails instead of answering anonymously, and the request logs in again once.
- The password stays in memory to log in again; it is sent only in the login request body, never in a URL or an error message.
- `login()` throws in a browser: never ship credentials to one.
- `logout({ wiki })` makes requests anonymous again.

## Languages data

`data/languages-by-qids.json` maps 10,995 language QIDs to their label and codes, and fits the `languagesByQids` parameter of `propertiesToFilename` and `enhanceRecordingMetadata`.

```js
// Node.js 18.20+ / 20.10+, and bundlers such as Vite
import languagesByQids from '@hugolpz/lingualibre/data/languages-by-qids.json' with { type: 'json' }

languagesByQids.Q150
// { value: 'Q150', label: 'French', type: 'spoken', iso639_1: 'fr', iso639_3: 'fra', lingualibreId: 'Q21' }
```

- Always: `value` (the QID), `label` (English), `type` (`'spoken'` or `'signed'`).
- When known: `iso639_3` (7,934 languages), `iso639_1` (172), `lingualibreId` (the former Lingua Libre Wikibase item, 660), `nativeLabel` (3).
- About 1.2 MB: import it only where it is needed.

## Develop

```bash
npm install
npm test
```

## License

AGPL-3.0. See [LICENSE](LICENSE).
