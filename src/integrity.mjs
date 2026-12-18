import { split, tokens, mean, sd } from './features.mjs'

const round = x => Math.round(x * 100) / 100

function countSyllables(word) {
  const w = word.toLowerCase().replace(/[^a-z]/g, '')
  if (!w) return 0
  if (w.length <= 3) return 1
  const trimmed = w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').replace(/^y/, '')
  const groups = trimmed.match(/[aeiouy]{1,2}/g)
  return Math.max(1, groups ? groups.length : 1)
}

export function readabilityMetrics(text, sentenceCount, wordList) {
  const words = wordList?.length ? wordList : tokens(text)
  const n = words.length || 1
  const s = Math.max(1, sentenceCount || split(text).filter(x => tokens(x).length > 0).length)
  let syllables = 0
  for (const w of words) syllables += countSyllables(w)
  const asl = n / s
  const asw = syllables / n
  const ease = Math.max(0, Math.min(100, round(206.835 - 1.015 * asl - 84.6 * asw)))
  const grade = Math.max(0, Math.min(20, round(0.39 * asl + 11.8 * asw - 15.59)))
  const sents = split(text).filter(x => tokens(x).length > 0)
  const passive = sents.filter(x => /\b(?:is|are|was|were|be|been|being)\s+[a-z]+(?:ed|en)\b/i.test(x)).length
  return {
    fleschEase: ease,
    gradeLevel: grade,
    passiveCount: passive,
    passivePercent: round((100 * passive) / (sents.length || 1)),
    readingMinutes: Math.max(1, Math.round(n / 225))
  }
}

export function scanForensics(rawText) {
  const text = String(rawText || '')
  const zeroWidth = (text.match(/[\u200b-\u200f\u2060\ufeff\u00ad]/g) || []).length
  const bidiOverrides = (text.match(/[\u202a-\u202e\u2066-\u2069]/g) || []).length
  const mixedTokens = []
  for (const m of text.matchAll(/\S+/g)) {
    const tok = m[0]
    if (/[A-Za-z]/.test(tok) && /[\u0400-\u04FF\u0370-\u03FF]/.test(tok)) {
      if (mixedTokens.length < 8) mixedTokens.push(tok)
    }
  }
  const weirdSpaces = (text.match(/ {3,}|\t{2,}/g) || []).length
  const totalFlags = zeroWidth + bidiOverrides + mixedTokens.length + weirdSpaces
  return {
    zeroWidth,
    bidiOverrides,
    homoglyphCount: mixedTokens.length,
    homoglyphs: mixedTokens,
    weirdSpaces,
    status: totalFlags === 0 ? 'Clean' : mixedTokens.length || bidiOverrides ? 'Suspicious manipulation' : 'Minor anomalies'
  }
}

const PII_PATTERNS = [
  { kind: 'Email', re: /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, mask: '[REDACTED EMAIL]' },
  { kind: 'API Key / Token', re: /\b(?:sk-[A-Za-z0-9_-]{16,}|ghp_[A-Za-z0-9]{20,}|AIza[0-9A-Za-z_-]{20,}|AKIA[0-9A-Z]{16})\b/g, mask: '[REDACTED KEY]' },
  { kind: 'Phone', re: /(?:\+?\d{1,3}[\s.-])?(?:\(\d{3}\)|\d{3})[\s.-]\d{3}[\s.-]\d{4}\b/g, mask: '[REDACTED PHONE]' },
  { kind: 'ID / SSN-like', re: /\b\d{3}-\d{2}-\d{4}\b/g, mask: '[REDACTED ID]' }
]

export function scanPII(text) {
  const s = String(text || '')
  const findings = []
  let total = 0
  for (const p of PII_PATTERNS) {
    const matches = s.match(p.re) || []
    if (matches.length) {
      total += matches.length
      findings.push({ kind: p.kind, count: matches.length, sample: matches[0].slice(0, 24) })
    }
  }
  return { total, findings }
}

export function redactPII(text) {
  let out = String(text || '')
  for (const p of PII_PATTERNS) out = out.replace(p.re, p.mask)
  return out
}

export function extractReferences(rawText) {
  const text = String(rawText || '').normalize('NFKC')
  const match = text.match(/^[ \t]*(?:references|bibliography|works cited)[ \t]*:?[ \t]*\r?$/im)
  if (!match) return { hasSection: false, references: [] }
  const tail = text.slice(match.index + match[0].length).trim()
  const lines = tail
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(l => l.length >= 16)
    .slice(0, 12)
  const references = lines.map(raw => {
    const doiMatch = raw.match(/\b(10\.\d{4,9}\/[-._;()/:A-Za-z0-9]+)\b/)
    const yearMatch = raw.match(/\b((?:19|20)\d{2})\b/)
    return {
      raw: raw.replace(/^\[\d+\]\s*|^\d+\.\s*/, '').trim(),
      doi: doiMatch ? doiMatch[1].replace(/[.,;)]+$/, '') : '',
      year: yearMatch ? Number(yearMatch[1]) : null
    }
  })
  return { hasSection: true, references }
}

export function scanPolicyTerms(text, rawTerms) {
  const terms = String(rawTerms || '')
    .split(/[\n,]+/)
    .map(t => t.trim())
    .filter(t => t.length >= 2)
    .slice(0, 25)
  if (!terms.length) return []
  const lower = String(text || '').toLowerCase()
  const hits = []
  for (const term of terms) {
    const escaped = term.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const count = (lower.match(new RegExp(`\\b${escaped}\\b`, 'g')) || []).length
    if (count > 0) hits.push({ term, count })
  }
  return hits
}

const AI_PHRASES = /\b(in today[’']s (?:rapidly evolving|fast.paced|digital|modern) (?:world|landscape)|it is (?:important|essential|crucial|worth) to (?:note|noting|recognize|understand)|plays? (?:a|an) (?:pivotal|crucial|vital|essential) role|delve into|ever.evolving landscape|a testament to|pave[s]? the way for|cannot be overstated|in the realm of|multifaceted approach|holistic approach|foster(?:ing)? a sense of|in conclusion|furthermore|moreover)\b/gi

export function paragraphHeatmap(body, classifyFn) {
  const paras = String(body || '')
    .split(/\n\s*\n+/)
    .map(p => p.trim())
    .filter(Boolean)
  const out = []
  for (const [idx, p] of paras.entries()) {
    const w = tokens(p)
    if (w.length < 20) continue
    const lens = split(p).map(x => tokens(x).length).filter(Boolean)
    const cv = lens.length > 1 ? sd(lens) / (mean(lens) || 1) : 0.3
    const aiHits = (p.match(AI_PHRASES) || []).length
    const classified = w.length >= 200 ? classifyFn(p) : null
    let score
    if (classified?.score !== null && classified?.score !== undefined) {
      score = classified.score
    } else {
      // Heuristic stylometric signal for shorter paragraphs: low burstiness + stock AI phrases
      const burstPenalty = Math.max(0, Math.min(1, (0.45 - cv) / 0.35))
      const phraseBoost = Math.min(1, aiHits * 0.28)
      score = Math.max(0.05, Math.min(0.95, 0.35 * burstPenalty + 0.65 * phraseBoost + 0.15))
    }
    out.push({
      index: idx + 1,
      words: w.length,
      preview: p.slice(0, 120) + (p.length > 120 ? '…' : ''),
      score: round(score),
      band: score >= 0.72 ? 'High AI signal' : score >= 0.45 ? 'Moderate signal' : 'Low / Human-like',
      aiMarkers: aiHits
    })
  }
  return out
}

export function riskSummary({ result, matched, words, forensics, pii, nearWords }) {
  const simPct = matched === null ? 0 : (100 * matched) / (words || 1)
  const nearPct = nearWords === null ? 0 : (100 * nearWords) / (words || 1)
  const aiScore = result?.score ?? 0
  let points = 0
  if (simPct >= 25) points += 3
  else if (simPct >= 10) points += 2
  else if (simPct + nearPct >= 15) points += 1
  if (aiScore >= 0.8) points += 2
  else if (aiScore >= 0.5) points += 1
  if (forensics?.homoglyphCount > 0 || forensics?.bidiOverrides > 0) points += 3
  else if (forensics?.zeroWidth > 0) points += 1
  if (pii?.total > 0) points += 1

  const level = points >= 5 ? 'High' : points >= 3 ? 'Elevated' : points >= 1 ? 'Moderate' : 'Low'
  return { level, points, simPct: round(simPct), nearPct: round(nearPct) }
}
