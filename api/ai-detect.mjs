import { readJsonBody, sendJson } from './_http.mjs'

const DEFAULT_MODEL = 'openai-community/roberta-base-openai-detector'
const TIMEOUT_MS = 6000

export function parseHfResult(raw) {
  const list = Array.isArray(raw?.[0]) ? raw[0] : Array.isArray(raw) ? raw : []
  if (!list.length) return null
  let ai = null
  let human = null
  for (const item of list) {
    const label = String(item?.label || '').toLowerCase()
    const score = Number(item?.score)
    if (typeof item.score !== 'number' || !Number.isFinite(score) || score<0 || score>1) return null
    if (/^(fake|ai|generated|machine|chatgpt|ai.generated)$/.test(label)) ai = score
    else if (/^(real|human|organic|human.written)$/.test(label)) human = score
  }
  if(ai!==null && human!==null && Math.abs(ai+human-1)>.01)return null
  if (ai === null && human !== null) ai = 1 - human
  if (ai === null) return null
  return Math.max(0, Math.min(1, ai))
}

async function scoreSection(text, model, token) {
  const snippet = String(text || '').trim().slice(0, 1600)
  const res = await fetch(`https://router.huggingface.co/hf-inference/models/${model}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ inputs: snippet, options: { wait_for_model: false } }),
    signal: AbortSignal.timeout(TIMEOUT_MS)
  })
  if (!res.ok) {

    throw new Error(`HF ${res.status}`)
  }
  const data = await res.json()
  const aiScore = parseHfResult(data)
  if (aiScore === null) throw new Error('Unexpected model response format.')
  return aiScore
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed' })
  const token = (process.env.HF_TOKEN || '').trim()
  const model = (process.env.HF_MODEL || DEFAULT_MODEL).trim()
  if (!token) {
    return sendJson(res, 200, {
      available: false,
      model: null,
      results: [],
      reason: 'HF_TOKEN is not configured on the server; using local QS-EN-2.0 classifier and stylometry.'
    })
  }
  try {
    const body = await readJsonBody(req)
    const sections = Array.isArray(body.sections) ? body.sections.slice(0, 10) : []
    if (!sections.length) return sendJson(res, 400, { error: 'No sections provided.' })

    const settled = await Promise.allSettled(
      sections.map(async sec => {
        const aiScore = await scoreSection(sec.text, model, token)
        return {
          first: sec.first,
          last: sec.last,
          aiScore: Math.round(aiScore * 1000) / 1000,
          band: aiScore >= 0.8 ? 'AI-like' : aiScore <= 0.2 ? 'Human-like' : 'Inconclusive'
        }
      })
    )

    const results = []
    let firstError = ''
    for (const item of settled) {
      if (item.status === 'fulfilled') results.push(item.value)
      else if (!firstError) firstError = item.reason?.message || 'Inference unavailable.'
    }

    if (!results.length) {
      return sendJson(res, 200, {
        available: false,
        model,
        results: [],
        reason: `Neural model unavailable (${firstError}). Using local QS-EN-2.0 classifier.`
      })
    }

    const overall = results.reduce((sum, r) => sum + r.aiScore, 0) / results.length
    return sendJson(res, 200, {
      available: true,
      model,
      overall: Math.round(overall * 1000) / 1000,
      requested: sections.length,
      results
    })
  } catch (err) {
    return sendJson(res, 200, {
      available: false,
      model,
      results: [],
      reason: err.message || 'Neural inference fallback.'
    })
  }
}
