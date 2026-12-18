const MAX_BODY_BYTES = 512 * 1024

export async function readJsonBody(req, maxBytes = MAX_BODY_BYTES) {
  if (req.body && typeof req.body === 'object') return req.body
  if (typeof req.body === 'string') return JSON.parse(req.body || '{}')
  const chunks = []
  let total = 0
  for await (const chunk of req) {
    total += chunk.length
    if (total > maxBytes) throw new Error('Request payload too large.')
    chunks.push(chunk)
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim()
  return raw ? JSON.parse(raw) : {}
}

export function sendJson(res, status, payload) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.end(JSON.stringify(payload))
}

export function extractQueries(text, maxQueries = 5) {
  const cleaned = String(text || '').replace(/\s+/g, ' ').trim()
  if (!cleaned) return []
  const sentences = cleaned
    .split(/(?<=[.!?])\s+/)
    .map(s => s.trim())
    .filter(s => {
      const words = s.split(/\s+/).filter(Boolean)
      return words.length >= 7 && !/^(references|bibliography|works cited|table \d|figure \d)/i.test(s)
    })

  const pool = sentences.length
    ? sentences
    : [cleaned.split(/\s+/).slice(0, 18).join(' ')]

  const limit = Math.min(maxQueries, pool.length)
  const picked = []
  const seen = new Set()
  for (let i = 0; i < limit; i++) {
    const idx = limit === 1 ? 0 : Math.round((i * (pool.length - 1)) / (limit - 1))
    const query = pool[idx].split(/\s+/).slice(0, 14).join(' ').replace(/[^\p{L}\p{N}\s'-]/gu, ' ').replace(/\s+/g, ' ').trim()
    if (query.length >= 20 && !seen.has(query.toLowerCase())) {
      seen.add(query.toLowerCase())
      picked.push(query)
    }
  }
  if (!picked.length && cleaned.length >= 20) {
    picked.push(cleaned.split(/\s+/).slice(0, 14).join(' '))
  }
  return picked
}

export function reconstructAbstract(invertedIndex) {
  if (!invertedIndex || typeof invertedIndex !== 'object') return ''
  const entries = []
  for (const [word, positions] of Object.entries(invertedIndex)) {
    if (!Array.isArray(positions)) continue
    for (const pos of positions) entries[pos] = word
  }
  return entries.filter(Boolean).join(' ').trim()
}
