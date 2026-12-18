import { readJsonBody, sendJson } from './_http.mjs'

const TIMEOUT_MS = 4000
const UA = 'QuillscanCitationVerify/2.2 (https://github.com/dhruvsharda12/Turnitin_report_ai_detector)'

async function fetchJson(url) {
  const res = await fetch(url, {
    headers: { 'User-Agent': UA },
    signal: AbortSignal.timeout(TIMEOUT_MS)
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return res.json()
}

function titleWords(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .split(/\s+/)
    .filter(w => w.length > 2)
}

function overlapScore(raw, candidateTitle) {
  const cand = titleWords(candidateTitle)
  if (cand.length < 3) return 0
  const rawSet = new Set(titleWords(raw))
  let hits = 0
  for (const w of cand) if (rawSet.has(w)) hits++
  return hits / cand.length
}

async function verifyOne(ref) {
  const raw = String(ref?.raw || '').trim()
  const doi = String(ref?.doi || '').trim()
  if (doi) {
    try {
      const cr = await fetchJson(`https://api.crossref.org/works/${encodeURIComponent(doi)}`)
      const item = cr?.message
      const title = Array.isArray(item?.title) ? item.title[0] : item?.title || ''
      const year = item?.published?.['date-parts']?.[0]?.[0] || null
      if (title) {
        return {
          raw,
          doi,
          status: 'Verified',
          matchedTitle: title,
          matchedYear: year,
          matchedUrl: `https://doi.org/${doi}`,
          provider: 'CrossRef DOI'
        }
      }
    } catch {
      // Fall through to title/bibliographic lookup
    }
  }

  const query = raw.slice(0, 220)
  const [crRes, oaRes] = await Promise.allSettled([
    fetchJson(`https://api.crossref.org/works?query.bibliographic=${encodeURIComponent(query)}&rows=2&select=DOI,title,published`),
    fetchJson(`https://api.openalex.org/works?search=${encodeURIComponent(query)}&per-page=2&select=id,doi,title,publication_year`)
  ])

  let best = null
  if (crRes.status === 'fulfilled') {
    for (const item of crRes.value?.message?.items || []) {
      const title = Array.isArray(item.title) ? item.title[0] : item.title || ''
      const score = overlapScore(raw, title)
      if (!best || score > best.score) {
        best = {
          score,
          matchedTitle: title,
          matchedYear: item.published?.['date-parts']?.[0]?.[0] || null,
          matchedUrl: item.DOI ? `https://doi.org/${item.DOI}` : '',
          provider: 'CrossRef'
        }
      }
    }
  }
  if (oaRes.status === 'fulfilled') {
    for (const item of oaRes.value?.results || []) {
      const title = item.title || ''
      const score = overlapScore(raw, title)
      if (!best || score > best.score) {
        best = {
          score,
          matchedTitle: title,
          matchedYear: item.publication_year || null,
          matchedUrl: item.doi || item.id || '',
          provider: 'OpenAlex'
        }
      }
    }
  }

  if (best && best.score >= 0.65) {
    return { raw, doi, status: 'Verified', ...best }
  }
  if (best && best.score >= 0.4) {
    return { raw, doi, status: 'Partial match', ...best }
  }
  return {
    raw,
    doi,
    status: 'Unverified',
    matchedTitle: best?.matchedTitle || '',
    matchedYear: best?.matchedYear || null,
    matchedUrl: best?.matchedUrl || '',
    provider: best?.provider || ''
  }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed' })
  try {
    const body = await readJsonBody(req)
    const refs = Array.isArray(body.references) ? body.references.slice(0, 12) : []
    if (!refs.length) return sendJson(res, 200, { results: [] })
    const settled = await Promise.allSettled(refs.map(verifyOne))
    const results = settled.map((r, i) =>
      r.status === 'fulfilled'
        ? r.value
        : { raw: String(refs[i]?.raw || ''), doi: String(refs[i]?.doi || ''), status: 'Lookup unavailable', matchedTitle: '', matchedYear: null, matchedUrl: '', provider: '' }
    )
    return sendJson(res, 200, { results })
  } catch (err) {
    return sendJson(res, 500, { error: err.message || 'Citation verification failed.' })
  }
}
