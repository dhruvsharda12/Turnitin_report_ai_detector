import { extractQueries, readJsonBody, reconstructAbstract, sendJson } from './_http.mjs'

const TIMEOUT_MS = 4500

async function fetchJson(url, headers = {}) {
  const res = await fetch(url, {
    headers: {
      'User-Agent': 'QuillscanAcademicReview/2.1 (https://github.com/dhruvsharda12/Turnitin_report_ai_detector)',
      ...headers
    },
    signal: AbortSignal.timeout(TIMEOUT_MS)
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return res.json()
}

async function queryOpenAlex(query) {
  const url = `https://api.openalex.org/works?search=${encodeURIComponent(query)}&per-page=4&select=id,doi,title,publication_year,authorships,abstract_inverted_index,primary_location`
  const data = await fetchJson(url)
  const out = []
  for (const w of data?.results || []) {
    const abstract = reconstructAbstract(w.abstract_inverted_index)
    const title = (w.title || '').trim()
    const body = [title, abstract].filter(Boolean).join('. ')
    if (!title || body.split(/\s+/).length < 8) continue
    const author = w.authorships?.[0]?.author?.display_name || ''
    const label = [title, author ? `${author}${w.publication_year ? ', ' + w.publication_year : ''}` : w.publication_year || '']
      .filter(Boolean)
      .join(' · ')
    const link = w.doi || w.primary_location?.landing_page_url || w.id || ''
    out.push({
      key: w.id || title.toLowerCase(),
      name: `OpenAlex · ${label}`,
      url: link,
      kind: 'Academic',
      text: body
    })
  }
  return out
}

async function queryWikipedia(queries) {
  const titles = new Set()
  const searchRuns = await Promise.allSettled(
    queries.slice(0, 3).map(q =>
      fetchJson(`https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(q)}&srlimit=2&format=json`)
    )
  )
  for (const r of searchRuns) {
    if (r.status !== 'fulfilled') continue
    for (const item of r.value?.query?.search || []) {
      if (item.title) titles.add(item.title)
    }
  }
  const picked = [...titles].slice(0, 4)
  if (!picked.length) return []
  const data = await fetchJson(
    `https://en.wikipedia.org/w/api.php?action=query&prop=extracts&exintro=1&explaintext=1&titles=${encodeURIComponent(picked.join('|'))}&format=json`
  )
  const out = []
  for (const page of Object.values(data?.query?.pages || {})) {
    const extract = (page.extract || '').trim()
    if (!page.title || extract.split(/\s+/).length < 10) continue
    out.push({
      key: `wiki:${page.pageid || page.title}`,
      name: `Wikipedia · ${page.title}`,
      url: `https://en.wikipedia.org/wiki/${encodeURIComponent(page.title.replaceAll(' ', '_'))}`,
      kind: 'Wikipedia',
      text: `${page.title}. ${extract}`
    })
  }
  return out
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed' })
  try {
    const body = await readJsonBody(req)
    const text = String(body.text || '').trim()
    if (text.length < 40) return sendJson(res, 400, { error: 'Provide at least 40 characters for web check.' })
    const maxQueries = Math.min(6, Math.max(2, Number(body.maxQueries) || 4))
    const queries = extractQueries(text, maxQueries)
    if (!queries.length) return sendJson(res, 200, { sources: [], queried: 0, warnings: [] })

    const warnings = []
    const [oaResults, wikiResult] = await Promise.all([
      Promise.allSettled(queries.map(queryOpenAlex)),
      queryWikipedia(queries).catch(err => {
        warnings.push(`Wikipedia check unavailable (${err.message}).`)
        return []
      })
    ])

    const byKey = new Map()
    let oaFailures = 0
    for (const r of oaResults) {
      if (r.status === 'fulfilled') {
        for (const item of r.value) if (!byKey.has(item.key)) byKey.set(item.key, item)
      } else {
        oaFailures++
      }
    }
    if (oaFailures === oaResults.length && oaResults.length > 0) {
      warnings.push('OpenAlex academic check unavailable right now.')
    }
    for (const item of wikiResult) {
      if (!byKey.has(item.key)) byKey.set(item.key, item)
    }

    const sources = [...byKey.values()].slice(0, 14).map(({ key: _key, ...rest }) => rest)
    return sendJson(res, 200, { sources, queried: queries.length, warnings })
  } catch (err) {
    return sendJson(res, 500, { error: err.message || 'Similarity check failed.' })
  }
}
