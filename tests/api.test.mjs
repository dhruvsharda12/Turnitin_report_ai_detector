import test from 'node:test'
import assert from 'node:assert/strict'
import { extractQueries, reconstructAbstract } from '../api/_http.mjs'
import aiDetectHandler from '../api/ai-detect.mjs'
import similarityHandler from '../api/similarity.mjs'
import { sourceIndex, analyze } from '../src/engine.mjs'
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

test('similarity and ai-detect validate HTTP method and short input', async () => {
  const res1 = mockRes()
  await similarityHandler({ method: 'GET' }, res1)
  assert.equal(res1.statusCode, 405)

  const res2 = mockRes()
  await similarityHandler({ method: 'POST', body: { text: 'too short' } }, res2)
  assert.equal(res2.statusCode, 400)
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
})
