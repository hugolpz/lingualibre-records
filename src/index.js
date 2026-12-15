/* DESCRIPTION: Utils to get structured data from Lingua Libre recordings on Wikimedia Commons.
/* SOURCE : https://github.com/hugolpz/lingua-records/blob/main/src/index.js
/* *************************************************************** */
/* Extracted from lingualibre.org/src/js/lingualibre-data.js (2026.05.18)
/* See also : WikiTools/lingua-libre/front-end/src/utils/**.js
/* *************************************************************** */

/* *************************************************************** */
/* 1. Fetch core file information from Commons API *************** */
async function getFileInfo(filename) {
  const title = filename.startsWith('File:') ? filename : `File:${filename}`
  const apiUrl = `https://commons.wikimedia.org/w/api.php?action=query&prop=contributors|imageinfo|pageprops&titles=${encodeURIComponent(title)}&iiprop=user|size|mime|timestamp|metadata&formatversion=2&format=json&origin=*`

  const response = await fetch(apiUrl)
  const data = await response.json()
  const imageInfo = data.query.pages[0].imageinfo[0]

  return {
    filename: title,
    mediaId: 'M' + data.query.pages[0].pageid,
    uploader: imageInfo.user,
    uploadDate: imageInfo.timestamp,
    uploadDateFormatted: new Date(imageInfo.timestamp).toISOString().split('T')[0],
  }
}

/* *************************************************************** */
/* 2. Use filename for properties ******************************** */
let filenameToProperties = function (filename, uploader, date = '') {
  // Extract language code from filename
  // Example filename: "File:LL-Q150 (fra)-Merlin (Yug)-yellow_potato.wav"
  // Handle both spaces and underscores: "LL-Q150 (fra)" or "LL-Q150_(fra)"
  // Regex test : /LL-(Q\d+)\s*\(([^)]+)\)-([^-]+)-(.+)\.\w+$/i
  const langQid = filename.match(/LL-(Q\d+)[_\s]*\(\w+\)/)[1],
    langIso = filename.match(/LL-Q\d+[_\s]*\((\w+)\)/)[1],
    authorsAndWord = filename
      .replace(/File:LL-(Q\d+)[_\s]*\(\w+\)/g, '')
      .replace(/\.(wav|webm)$/, '')
      .split(uploader),
    // Sign language recordings are .webm videos, the others .wav audio
    media_type = /\.webm$/.test(filename) ? 'video/webm' : 'audio/wav'

  const speaker =
      authorsAndWord[1] === '-'
        ? uploader
        : authorsAndWord[0].replace(/^-/, '').replace(/[_\s]\($/, '') || uploader,
    word =
      authorsAndWord[1][0] === ')'
        ? authorsAndWord[1].replace(/^\)-/, '')
        : authorsAndWord[1].replace(/^-/, ''),
    qualifierMatch = filename.match(/\((.+)\)\.(wav|webm)$/),
    qualifier = qualifierMatch ? qualifierMatch[1].replace(/^.+\(/, '') : null

  // Map language code to Wikidata QID (this is a sample mapping, extend as needed)
  return {
    P31: media_type === 'video/webm' ? 'Q34508' : 'Q108167708', // instance of : video recording Q34508, pronunciation audio Q108167708
    P407: langQid, // language of work
    P9533: word, // transcription
    iso639_3: langIso, // iso639-3 code, to qualify the language if P9533
    P10893: uploader, // recordist
    P10894: speaker, // spoken by
    P10135: date, // recording date
    P1163: media_type,
    qualifier: qualifier,
  }
}

/* *************************************************************** */
/* 3. Use properties to filename ********************************* */
let propertiesToFilename = function (properties, languagesByQids) {
  // Get language ISO code from QID
  const langQid = properties.P407
  const language = languagesByQids[langQid]
  const langIso = language?.iso639_3 || language?.iso639_1 || 'mis'

  // Determine file extension based on media type
  const extension = properties.P1163 === 'audio/wav' ? '.wav' : '.webm'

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
  let wordPart = `-${properties.P9533}`
  if (properties.qualifier) {
    wordPart = wordPart + ` (${properties.qualifier})`
  }

  // Construct the full filename
  const filename = `LL-${langQid} (${langIso})${speakerPart}${wordPart}${extension}`.replace(
    /\s+/g,
    '_',
  )

  return filename
}

/* *************************************************************** */
/* 4. Fetch SDC data from Commons ******************************** */

const urlFileSDC = function (filename) {
  return `https://commons.wikimedia.org/w/api.php?action=wbgetentities&sites=commonswiki&titles=File:${filename.replace('File:', '').replace(/\s+/g, '_')}&format=json&origin=*`
}

const fetchFileSDC = function (url) {
  console.log('Fetching URL:', url)
  return fetch(url)
    .then((response) => response.json())
    .then((data) => {
      const entityKey = Object.keys(data.entities)[0]
      return data.entities[entityKey]
    })
    .catch((error) => {
      console.error('Error fetching data:', error)
      return null
    })
}

const flattenSDC = function (entity) {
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
      console.log({ statement, value })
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
        console.log(`Processing qualifier ${qualifierPid} for property ${prop}:`, qualifierValues)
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
  console.log('flattenSDC result:', result)
  return result
}

/* *************************************************************** */
/* 5. Given qid and iso, get label ******************************* */
const fetchEntityLabel = function (qid, iso) {
  const url = `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${qid}&props=labels&languages=${iso}&format=json&origin=*`
  return fetch(url)
    .then((response) => response.json())
    .then((data) => {
      if (data.entities?.[qid]?.labels?.[iso]) {
        console.log(`Label for ${qid} in ${iso}:`, data.entities[qid].labels[iso].value)
        return data.entities[qid].labels[iso].value
      } else {
        return qid // fallback to qid if no label found
      }
    })
    .catch((error) => {
      console.error('Error fetching label:', error)
      return qid // fallback to qid on error
    })
}

/* *************************************************************** */
/* 6. Build Recording Metadata Object **************************** */

const enhanceRecordingMetadata = async function (item, currentLanguageIso, languagesByQids) {
  const title = item.title

  // Extract uploader
  const uploaderStr = await getFileInfo(title).then((data) => data.uploader)

  // Using uploaderStr to securely split filename
  const fromFilenameProps = filenameToProperties(title, uploaderStr)
  let { P407, iso639_3, P9533, P10893, P10894 } = fromFilenameProps
  let languageLabelAutonym = ''
  let languageLabelUI = ''

  console.log('Initial values from filename:', { title, P407, iso639_3, P9533, P10893, P10894 })

  // Use SDC data
  try {
    const url = urlFileSDC(title)
    console.log('Fetching SDC data from:', url)
    const entity = await fetchFileSDC(url)

    if (entity && entity.statements) {
      const sdcData = flattenSDC(entity)
      console.log('SDC data for', title, ':', JSON.stringify(sdcData, null, 2))
      /*
      if (sdcData.P9533 && sdcData.P9533.text) {
        P9533 = sdcData.P9533.text
        console.log('Found P9533 from SDC:', P9533)
      }
      if (sdcData.P9533 && sdcData.P9533.language) {
        iso639_1 = sdcData.P9533.language
        console.log('Found iso639_1 from SDC:', iso639_1)
      }
      if (sdcData.P10893 && sdcData.P10893.P4174) {
        P10894 = sdcData.P10893.P4174
        console.log('Found speaker from SDC:', P10894)
      }
      if (sdcData.P10894 && sdcData.P10894.P2093) {
        P10893 = sdcData.P10894.P2093
        console.log('Found recordist from SDC:', P10893)
      } else {
        P10893 = P10894
      }
*/
      // Language property and derivatives
      P407 = P407 || 'Q1860' // fallback to english
      let nativeIso = languagesByQids[P407]?.iso639_1 || languagesByQids[P407]?.iso639_3 || 'en'
      console.log('Found language QID from SDC:', sdcData, P407)

      try {
        console.log(`Fetching autonym for ${P407} in UI selected language ${nativeIso}`)
        languageLabelAutonym =
          languagesByQids[P407]?.nativeLabel || (await fetchEntityLabel(P407, nativeIso))

        console.log(`Fetching UI label for ${P407} in ${currentLanguageIso}`)
        languageLabelUI =
          languagesByQids[P407]?.label || (await fetchEntityLabel(P407, currentLanguageIso || 'en'))

        console.log('Fetched language labels:', {
          autonym: languageLabelAutonym,
          ui: languageLabelUI,
        })
      } catch (e) {
        console.warn('Could not fetch language labels for', P407, e)
      }
    } else {
      console.warn('No valid entity or statements found for', title)
    }
  } catch (error) {
    console.error('Error processing SDC data for', title, ':', error)
  }

  if (!languageLabelAutonym) languageLabelAutonym = iso639_3
  if (!languageLabelUI) languageLabelUI = iso639_3
  if (!P10893) P10893 = P10894

  const result = {
    title: P9533 || title,
    speaker: P10894 || '',
    recordist: P10893 || '',
    audioUrl: `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(title)}`,
    timestamp: item.timestamp || 'n/a',
    language: {
      qid: P407 || '',
      iso: iso639_3 || '',
      autonym: languageLabelAutonym || 'no autonym',
      ui: languageLabelUI || 'no ui-label',
    },
  }

  console.log('Final recording data:', result)
  return result
}

// Export functions
export {
  getFileInfo,
  filenameToProperties,
  propertiesToFilename,
  urlFileSDC,
  fetchFileSDC,
  flattenSDC,
  fetchEntityLabel,
  enhanceRecordingMetadata,
}
