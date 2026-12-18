import { extractQueries, readJsonBody, reconstructAbstract, sendJson } from './_http.mjs'

const TIMEOUT_MS = 4200
const UA = 'QuillscanAcademicReview/2.2 (https://github.com/dhruvsharda12/Turnitin_report_ai_detector)'

async function fetchText(url, headers = {}) {
  const res = await fetch(url, {
    headers: { 'User-Agent': UA, ...headers },
    signal: AbortSignal.timeout(TIMEOUT_MS)
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return res.text()
}

async function fetchJson(url, headers = {}) {
  return JSON.parse(await fetchText(url, headers))
}

function cleanXmlText(s) {
  return String(s || '')
    .replace(/<[^>]+>/g, ' ')
    .replaceAll('&amp;', '&')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replace(/\s+/g, ' ')
    .trim()
}

function normTitle(t) {
  return String(t || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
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
      key: normTitle(title),
      name: `OpenAlex · ${label}`,
      url: link,
      kind: 'Academic',
      text: body
    })
  }
  return out
}

async function queryCrossRef(query) {
  const url = `https://api.crossref.org/works?query.bibliographic=${encodeURIComponent(query)}&rows=3&select=DOI,title,author,published,abstract`
  const data = await fetchJson(url)
  const out = []
  for (const w of data?.message?.items || []) {
    const title = cleanXmlText(Array.isArray(w.title) ? w.title[0] : w.title)
    const abstract = cleanXmlText(w.abstract)
    const body = [title, abstract].filter(Boolean).join('. ')
    if (!title || body.split(/\s+/).length < 8) continue
    const firstAuthor = w.author?.[0]?.family || w.author?.[0]?.name || ''
    const year = w.published?.['date-parts']?.[0]?.[0] || ''
    const label = [title, firstAuthor ? `${firstAuthor}${year ? ', ' + year : ''}` : year].filter(Boolean).join(' · ')
    out.push({
      key: normTitle(title),
      name: `CrossRef · ${label}`,
      url: w.DOI ? `https://doi.org/${w.DOI}` : '',
      kind: 'CrossRef',
      text: body
    })
  }
  return out
}

async function queryArxiv(query) {
  const q = query.split(/\s+/).slice(0, 8).join(' ')
  const url = `https://export.arxiv.org/api/query?search_query=all:${encodeURIComponent(q)}&start=0&max_results=3`
  const xml = await fetchText(url)
  const out = []
  const entries = xml.match(/<entry>[\s\S]*?<\/entry>/g) || []
  for (const entry of entries) {
    const title = cleanXmlText((entry.match(/<title[^>]*>([\s\S]*?)<\/title>/) || [])[1])
    const summary = cleanXmlText((entry.match(/<summary[^>]*>([\s\S]*?)<\/summary>/) || [])[1])
    const id = cleanXmlText((entry.match(/<id[^>]*>([\s\S]*?)<\/id>/) || [])[1])
    const author = cleanXmlText((entry.match(/<author>\s*<name>([\s\S]*?)<\/name>/) || [])[1])
    const published = cleanXmlText((entry.match(/<published>(\d{4})/) || [])[1])
    const body = [title, summary].filter(Boolean).join('. ')
    if (!title || body.split(/\s+/).length < 10) continue
    const label = [title, author ? `${author}${published ? ', ' + published : ''}` : published].filter(Boolean).join(' · ')
    out.push({
      key: normTitle(title),
      name: `arXiv · ${label}`,
      url: id,
      kind: 'arXiv',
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
    const providers = new Set(Array.isArray(body.providers) && body.providers.length ? body.providers : ['openalex', 'crossref', 'arxiv', 'wikipedia'])
    const queries = extractQueries(text, maxQueries)
    if (!queries.length) return sendJson(res, 200, { sources: [], queried: 0, warnings: [] })

    const warnings = []
    const tasks = []
    if (providers.has('openalex')) {
      tasks.push(Promise.allSettled(queries.map(queryOpenAlex)).then(rs => ({ name: 'OpenAlex', rs })))
    }
    if (providers.has('crossref')) {
      tasks.push(Promise.allSettled(queries.slice(0, 3).map(queryCrossRef)).then(rs => ({ name: 'CrossRef', rs })))
    }
    if (providers.has('arxiv')) {
      tasks.push(Promise.allSettled(queries.slice(0, 2).map(queryArxiv)).then(rs => ({ name: 'arXiv', rs })))
    }

    const [settledGroups, wikiResult] = await Promise.all([
      Promise.all(tasks),
      providers.has('wikipedia')
        ? queryWikipedia(queries).catch(err => {
            warnings.push(`Wikipedia check unavailable (${err.message}).`)
            return []
          })
        : Promise.resolve([])
    ])

    const byKey = new Map()
    for (const group of settledGroups) {
      let failures = 0
      for (const r of group.rs) {
        if (r.status === 'fulfilled') {
          for (const item of r.value) if (!byKey.has(item.key)) byKey.set(item.key, item)
        } else {
          failures++
        }
      }
      if (failures === group.rs.length && group.rs.length > 0) {
        warnings.push(`${group.name} academic check unavailable right now.`)
      }
    }
    for (const item of wikiResult) {
      if (!byKey.has(item.key)) byKey.set(item.key, item)
    }

    const sources = [...byKey.values()].slice(0, 20).map(({ key: _key, ...rest }) => rest)
    return sendJson(res, 200, { sources, queried: queries.length, warnings })
  } catch (err) {
    return sendJson(res, 500, { error: err.message || 'Similarity check failed.' })
  }
}
