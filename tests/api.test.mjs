import test from 'node:test'
import assert from 'node:assert/strict'
import { extractQueries, reconstructAbstract } from '../api/_http.mjs'
import aiDetectHandler from '../api/ai-detect.mjs'
import similarityHandler from '../api/similarity.mjs'
import verifyCitationsHandler from '../api/verify-citations.mjs'
import { sourceIndex, analyze } from '../src/engine.mjs'
import { extractReferences, paragraphHeatmap, readabilityMetrics, redactPII, scanForensics, scanPII, scanPolicyTerms } from '../src/integrity.mjs'
import { sample } from '../src/ui.mjs'

function mockRes() {
  return {
    statusCode: 200,
    headers: {},
    body: '',
    setHeader(k, v) { this.headers[k.toLowerCase()] = v },
    end(v) { this.body = v }
  }
}

test('extractQueries and reconstructAbstract handle academic text', () => {
  const inverted = { Attention: [0], is: [1], all: [2], you: [3], need: [4] }
  assert.equal(reconstructAbstract(inverted), 'Attention is all you need')
  const qs = extractQueries(sample, 3)
  assert.equal(qs.length, 3)
  assert.ok(qs.every(q => q.length >= 20))
})

test('ai-detect handler falls back cleanly without HF_TOKEN', async () => {
  const prev = process.env.HF_TOKEN
  delete process.env.HF_TOKEN
  try {
    const res = mockRes()
    await aiDetectHandler({ method: 'POST', body: { sections: [{ first: 1, last: 5, text: sample }] } }, res)
    assert.equal(res.statusCode, 200)
    const data = JSON.parse(res.body)
    assert.equal(data.available, false)
    assert.deepEqual(data.results, [])
  } finally {
    if (prev !== undefined) process.env.HF_TOKEN = prev
  }
})

test('similarity and verify-citations validate HTTP method and input', async () => {
  const res1 = mockRes()
  await similarityHandler({ method: 'GET' }, res1)
  assert.equal(res1.statusCode, 405)

  const res2 = mockRes()
  await similarityHandler({ method: 'POST', body: { text: 'too short' } }, res2)
  assert.equal(res2.statusCode, 400)

  const res3 = mockRes()
  await verifyCitationsHandler({ method: 'GET' }, res3)
  assert.equal(res3.statusCode, 405)

  const res4 = mockRes()
  await verifyCitationsHandler({ method: 'POST', body: { references: [] } }, res4)
  assert.equal(res4.statusCode, 200)
  assert.deepEqual(JSON.parse(res4.body).results, [])
})

test('engine detects near-match paraphrase and preserves source metadata', () => {
  const src = {
    name: 'OpenAlex · Campus Cycling',
    url: 'https://openalex.org/W123',
    kind: 'Academic',
    text: 'At eight on Monday morning I stood near the main library gate and counted passing bicycles.'
  }
  const idx = sourceIndex([src], { size: 8 })
  const report = analyze(sample, idx, { size: 8 })
  assert.equal(report.matches[0].url, 'https://openalex.org/W123')
  assert.equal(report.matches[0].kind, 'Academic')
  assert.ok(report.rows[0].near && report.rows[0].near.similarity >= 0.45)
  assert.ok(report.nearWords > 0)
  assert.ok(report.aiCoverage !== null)
  assert.ok(report.paragraphs.length >= 4)
  assert.ok(report.readability.gradeLevel >= 0)
  assert.equal(report.forensics.status, 'Clean')
})

test('forensics catches mixed-script homoglyphs and zero-width tampering', () => {
  const tampered = 'This еssay has a Cyrillic e and zero\u200Bwidth char.'
  const f = scanForensics(tampered)
  assert.equal(f.homoglyphCount, 1)
  assert.equal(f.zeroWidth, 1)
  assert.equal(f.status, 'Suspicious manipulation')
})

test('PII scanner detects and redacts emails, keys, and phones', () => {
  const raw = 'Contact alice@example.com or 415-555-0199 with key sk-abcdef1234567890abcd.'
  const p = scanPII(raw)
  assert.equal(p.total, 3)
  const cleaned = redactPII(raw)
  assert.ok(!cleaned.includes('alice@example.com'))
  assert.ok(!cleaned.includes('sk-abcdef1234567890abcd'))
  assert.ok(cleaned.includes('[REDACTED EMAIL]'))
})

test('extractReferences, readabilityMetrics, and scanPolicyTerms work accurately', () => {
  const doc = sample + '\n\nReferences\n[1] Vaswani, A. (2017). Attention Is All You Need. doi:10.48550/arXiv.1706.03762\n'
  const refs = extractReferences(doc)
  assert.equal(refs.hasSection, true)
  assert.equal(refs.references.length, 1)
  assert.equal(refs.references[0].doi, '10.48550/arXiv.1706.03762')
  assert.equal(refs.references[0].year, 2017)

  const rd = readabilityMetrics('The report was written by the student. It was reviewed carefully.', 2)
  assert.ok(rd.passiveCount >= 2)

  const hits = scanPolicyTerms('This internal draft contains confidential figures.', 'confidential, draft, urgent')
  assert.deepEqual(hits, [{ term: 'confidential', count: 1 }, { term: 'draft', count: 1 }])
})

test('paragraphHeatmap scores paragraphs cleanly', () => {
  const heatmap = paragraphHeatmap(sample, () => ({ score: null }))
  assert.ok(heatmap.length >= 4)
  assert.ok(heatmap.every(p => p.words >= 20 && (p.words < 200 ? p.score === null : p.score === null || (p.score >= 0 && p.score <= 1))))
})
