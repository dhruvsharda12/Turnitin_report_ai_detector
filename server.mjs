import { createServer } from 'node:http'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { extname, join, normalize, resolve } from 'node:path'
import similarityHandler from './api/similarity.mjs'
import aiDetectHandler from './api/ai-detect.mjs'
import verifyCitationsHandler from './api/verify-citations.mjs'

function loadDotEnv() {
  const envPath = resolve('.env')
  if (!existsSync(envPath)) return
  for (const line of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const eq = trimmed.indexOf('=')
    if (eq <= 0) continue
    const key = trimmed.slice(0, eq).trim()
    const val = trimmed.slice(eq + 1).trim().replace(/^['"]|['"]$/g, '')
    if (!(key in process.env)) process.env[key] = val
  }
}

loadDotEnv()

const DIST_DIR = resolve('dist')
const PORT = Number(process.env.PORT) || 8080
const HOST = process.env.HOST || (process.env.PORT ? '0.0.0.0' : '127.0.0.1')

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.txt': 'text/plain; charset=utf-8'
}

const routes = {
  '/api/similarity': similarityHandler,
  '/api/ai-detect': aiDetectHandler,
  '/api/verify-citations': verifyCitationsHandler
}

const server = createServer(async (req, res) => {
  const urlPath = (req.url || '/').split('?')[0]
  if (urlPath === '/healthz') {
    res.statusCode = 200
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.end(JSON.stringify({ ok: true }))
    return
  }
  if (routes[urlPath]) {
    try {
      await routes[urlPath](req, res)
    } catch (err) {
      res.statusCode = 500
      res.setHeader('Content-Type', 'application/json; charset=utf-8')
      res.end(JSON.stringify({ error: err.message || 'Internal error' }))
    }
    return
  }

  const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '')
  const candidate = normalize(join(DIST_DIR, rel))
  if (!candidate.startsWith(DIST_DIR) || !existsSync(candidate) || statSync(candidate).isDirectory()) {
    res.statusCode = 404
    res.setHeader('Content-Type', 'text/plain; charset=utf-8')
    res.end('Not found')
    return
  }

  const ext = extname(candidate).toLowerCase()
  res.statusCode = 200
  res.setHeader('Content-Type', MIME[ext] || 'application/octet-stream')
  res.end(readFileSync(candidate))
})

server.listen(PORT, HOST, () => {
  console.log(`Quillscan running at http://${HOST}:${PORT}`)
})
