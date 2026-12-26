import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { HttpError, parseBatch, parseJob, Presets, readJson } from './input.js'
import { Queue, type Task } from './queue.js'
import { paths, UpstreamAdapter } from './upstreamAdapter.js'

interface Options {
  upstream?: string
  presetFile?: string
  tickMs?: number
}

function json(res: ServerResponse, status: number, value: unknown) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
  res.end(JSON.stringify(value))
}

function stream(req: IncomingMessage, res: ServerResponse, task: Task) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no',
  })
  res.flushHeaders()
  const send = ({ id, type, data }: Task['events'][number]) => {
    if (res.destroyed) return
    if (res.writableLength > 1024 * 1024) return res.destroy()
    res.write(`id: ${id}\nevent: ${type}\ndata: ${JSON.stringify(data)}\n\n`)
    if (type !== 'log' && type !== 'progress') res.end()
  }
  const lastId = Number(req.headers['last-event-id']) || 0
  for (const event of task.events) if (event.id > lastId) send(event)
  if (res.destroyed) return
  if (task.status.state !== 4) {
    if (!res.writableEnded) res.end()
    return
  }
  task.listeners.add(send)
  const heartbeat = setInterval(() => res.write(': keep-alive\n\n'), 15_000)
  res.once('close', () => {
    clearInterval(heartbeat)
    task.listeners.delete(send)
  })
}

// Keep large uploads/downloads out of the JSON parser and the task history.
async function forward(req: IncomingMessage, res: ServerResponse, url: string) {
  const ctrl = new AbortController()
  res.on('close', () => ctrl.abort())
  const init: RequestInit & { duplex?: 'half' } = { method: req.method, signal: ctrl.signal, redirect: 'error' }
  if (req.method === 'POST') {
    init.headers = { 'Content-Type': req.headers['content-type'] ?? '' }
    init.body = Readable.toWeb(req) as RequestInit['body']
    init.duplex = 'half'
  }
  const response = await fetch(url, init)
  if (!response.ok || !response.body) {
    await response.body?.cancel()
    throw new HttpError(502, 'Upstream unavailable')
  }
  for (const key of ['content-type', 'content-disposition']) {
    const value = response.headers.get(key)
    if (value) res.setHeader(key, value)
  }
  await pipeline(response.body, res)
}

export function createBridge(options: Options = {}) {
  const adapter = new UpstreamAdapter(options.upstream ?? process.env.UPSTREAM_BASE_URL, options.tickMs)
  const queue = new Queue(adapter)
  const presets = new Presets(options.presetFile ?? join(homedir(), '.superai-cinecritic', 'presets.json'))

  async function route(req: IncomingMessage, res: ServerResponse) {
    const origin = req.headers.origin
    if (origin) {
      if (!/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(origin))
        throw new HttpError(403, 'Origin not allowed')
      res.setHeader('Access-Control-Allow-Origin', origin)
      res.setHeader('Vary', 'Origin')
    }
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    const method = req.method
    if (method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Last-Event-ID',
      })
      return res.end()
    }
    const path = req.url?.split('?')[0].match(/^\/api(?:\/v1)?(\/.*)$/)?.[1] ?? ''
    if (method === 'GET' && path === '/health') return json(res, 200, queue.health())
    if (path === '/presets') {
      if (method === 'GET') return json(res, 200, presets.items)
      if (method === 'POST') {
        const body = await readJson(req)
        return json(res, body.id ? 200 : 201, presets.put(body))
      }
    }
    const preset = path.match(/^\/presets\/([^/]+)$/)
    if (method === 'DELETE' && preset) {
      presets.remove(preset[1])
      return res.writeHead(204).end()
    }
    if ((path === '/media/upload' && method === 'POST') || (path === '/media/list' && method === 'GET')) {
      if (!adapter.root) {
        req.resume()
        return json(res, 200, { upstream: 'mock', files: [] })
      }
      return forward(req, res, adapter.root + path)
    }
    if (path === '/jobs' && method === 'GET') return json(res, 200, Array.from(queue.tasks.values(), t => t.status))
    const legacy = Object.entries(paths).find(([, route]) => route === path)
    if (method === 'POST' && (path === '/jobs' || path === '/batch' || legacy)) {
      const body = await readJson(req)
      const batch = path === '/batch'
      const jobs = queue.enqueue(batch ? parseBatch(body) : [parseJob(legacy ? { kind: legacy[0], payload: body } : body)])
      if (!jobs) throw new HttpError(429, 'Queue full')
      return json(res, 202, batch ? { jobs } : jobs[0])
    }
    const match = path.match(/^\/(?:jobs|tasks)\/([^/]+)(?:\/(cancel|events|download))?$/)
    if (match) {
      const task = queue.tasks.get(match[1])
      if (!task) throw new HttpError(404, 'Unknown job')
      const action = match[2]
      if (!action && method === 'GET') return json(res, 200, task.status)
      if (action === 'cancel' && method === 'POST') {
        queue.cancel(task)
        return json(res, 200, task.status)
      }
      if (action === 'events' && method === 'GET') return stream(req, res, task)
      if (action === 'download' && method === 'GET' && task.download) return forward(req, res, task.download)
    }
    throw new HttpError(404, 'Not found')
  }

  const server = createServer((req, res) => {
    route(req, res).catch(error => {
      if (res.headersSent) return res.destroy()
      if (error instanceof HttpError) return json(res, error.status, { error: error.message })
      json(res, 500, { error: 'Bridge request failed' })
    })
  })
  server.on('close', () => queue.shutdown())
  return Object.assign(server, { shutdown() { queue.shutdown(); server.close() } })
}
