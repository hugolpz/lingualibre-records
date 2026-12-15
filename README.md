# @hugolpz/lingua-records

Utilities for [Lingua Libre](https://lingualibre.org) audio recordings hosted on Wikimedia Commons:

- parse a recording filename into Wikidata/Commons properties, and build a filename back from them,
- fetch file info and Structured Data on Commons (SDC),
- fetch Wikidata labels,
- build a display-ready metadata object for a recording.

Works in browsers and in Node.js 18+ (it uses the global `fetch`). No dependencies.

## Install

```bash
npm install @hugolpz/lingua-records
```

## Usage

```js
import { filenameToProperties, propertiesToFilename } from '@hugolpz/lingua-records'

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
// }

propertiesToFilename(
  { P407: 'Q150', P9533: 'bonjour', P10893: 'Yug', P10894: 'Yug', P1163: 'audio/wav' },
  { Q150: { iso639_3: 'fra' } },
)
// 'LL-Q150_(fra)-Yug-bonjour.wav'
```

## API

| Function | Returns |
| --- | --- |
| `getFileInfo(filename)` | `Promise<{ filename, mediaId, uploader, uploadDate, uploadDateFormatted }>` from the Commons API |
| `filenameToProperties(filename, uploader, date?)` | Properties parsed from a Lingua Libre filename. Pass the uploader so names with spaces split correctly. A `.webm` sign language video gets `P1163: 'video/webm'` and `P31: 'Q34508'` (video recording); a `.wav` gets `audio/wav` and `Q108167708`. |
| `propertiesToFilename(properties, languagesByQids)` | A Lingua Libre filename. `languagesByQids` maps a QID to `{ iso639_3?, iso639_1? }`; an unknown language becomes `mis`. |
| `urlFileSDC(filename)` | The Commons `wbgetentities` URL for the file |
| `fetchFileSDC(url)` | `Promise<entity \| null>` |
| `flattenSDC(entity)` | A flat `{ Pxxx: value }` object from the entity's statements |
| `fetchEntityLabel(qid, iso)` | `Promise<string>`: the Wikidata label, or the QID if there is none |
| `enhanceRecordingMetadata(item, currentLanguageIso, languagesByQids)` | `Promise<{ title, speaker, recordist, audioUrl, timestamp, language: { qid, iso, autonym, ui } }>` for an item `{ title, timestamp }` |

## Develop

```bash
npm install
npm test
```

## License

AGPL-3.0. See [LICENSE](LICENSE).
