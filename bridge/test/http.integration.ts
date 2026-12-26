import { mkdtempSync, rmSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createBridge } from '../src/server.js'
import type { JobStatus, Preset } from '../../src/api/types.js'

let dir: string, base: string
const servers: Server[] = []
async function listen(server: Server) {
  servers.push(server)
  server.listen({ host: '127.0.0.1', port: 0 })
  await once(server, 'listening')
  const address = server.address()
  if (!address || typeof address === 'string') throw Error('Missing address')
  return `http://127.0.0.1:${address.port}`
}
function start(upstream = '') {
  return listen(createBridge({ upstream, tickMs: 8, presetFile: join(dir, 'presets.json') }))
}
beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'bridge-'))
  base = await start() + '/api'
})
afterEach(async () => {
  await Promise.all(servers.splice(0).map(server => new Promise<void>(resolve => {
    server.close(() => resolve())
    server.closeAllConnections()
  })))
  rmSync(dir, { recursive: true, force: true })
})

const post = (path: string, data: unknown) => fetch(base + path, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
})
const get = async (path: string) => (await fetch(base + path)).json()
const clip = { _id: 1, timestamp: '00:00:00,000-00:00:08,000', picture: 'Shot', narration: '', OST: 1 }
const render = { kind: 'render', payload: { video_origin_path: 'film.mp4', video_clip_json: [clip] } }
async function enqueue(job: unknown = render) {
  const response = await post('/jobs', job)
  expect(response.status).toBe(202)
  const status = await response.json() as JobStatus
  expect(status.status).toBe('queued')
  return `/jobs/${status.id}`
}

async function events(path: string) {
  const r = await fetch(base + path + '/events', { signal: AbortSignal.timeout(4000) })
  expect(r.headers.get('content-type')).toContain('text/event-stream')
  const stream = r.body!.getReader()
  const decoder = new TextDecoder()
  let text = ''
  const frames: { event: string; data: JobStatus }[] = []
  while (true) {
    const { done, value } = await stream.read()
    if (done) break
    text += decoder.decode(value, { stream: true })
    const parts = text.split('\n\n')
    text = parts.pop()!
    for (const part of parts) {
      const [, event, data] = part.split('\n')
      if (data) frames.push({ event: event.slice(7), data: JSON.parse(data.slice(6)) })
    }
  }
  return frames
}

describe('bridge over localhost', () => {
  it('reports idle metrics and accepts a loopback browser preflight', async () => {
    expect(await get('/health')).toMatchObject({ status: 'ok', upstream: 'mock', queue: { queued: 0, running: 0 } })
    const r = await fetch(base + '/jobs', { method: 'OPTIONS', headers: { Origin: 'http://localhost:5173' } })
    expect(r.headers.get('access-control-allow-origin')).toBe('http://localhost:5173')
    expect((await fetch(base + '/jobs/missing/events')).status).toBe(404)
    expect((await post('/jobs', { kind: 'bad', payload: {} })).status).toBe(400)
  })

  it('rejects malformed JSON and invalid bodies without enqueueing or storing anything', async () => {
    for (const path of ['/jobs', '/presets']) {
      const response = await fetch(base + path, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{',
      })
      expect(response.status).toBe(400)
      expect(await response.json()).toMatchObject({ error: expect.any(String) })
      expect((await post(path, [])).status).toBe(400)
    }
    for (const invalid of [
      {}, { kind: 'analysis', payload: { video_path: '  ' } },
      { kind: 'analysis', payload: { video_path: 'film.mp4', vision_batch_size: -1 } },
      { ...render, payload: { ...render.payload, bgm_volume: 3 } },
      { ...render, payload: { ...render.payload, video_clip_json: [] } },
      { ...render, payload: { ...render.payload, video_clip_json: [{ ...clip, timestamp: '00:00:03,000-00:00:02,000' }] } },
    ]) expect((await post('/jobs', invalid)).status).toBe(400)
    expect((await post('/presets', { name: '  ' })).status).toBe(400)
    expect(await get('/jobs')).toEqual([])
    expect(await get('/presets')).toEqual([])
  })

  it('validates the entire batch before enqueueing and returns trackable IDs in order', async () => {
    for (const jobs of [undefined, 'bad', [], [render, null], [render, { kind: 'draft', payload: {} }],
      [render, { ...render, payload: { ...render.payload, token: '' } }], Array(33).fill(render)]) {
      expect((await post('/batch', { jobs })).status).toBe(400)
    }
    expect(await get('/jobs')).toEqual([])
    const response = await post('/batch', { jobs: [render, { kind: 'analysis', payload: { video_path: 'two.mp4' } }] })
    expect(response.status).toBe(202)
    const { jobs } = await response.json() as { jobs: JobStatus[] }
    expect(jobs.map(j => j.kind)).toEqual(['render', 'analysis'])
    expect(jobs[0].id).not.toBe(jobs[1].id)
    expect(await get('/jobs')).toMatchObject(jobs.map(({ id }) => ({ id })))
    expect((await events('/jobs/' + jobs[1].id)).at(-1)?.data.video_clip_json?.[0].video_source).toBe('two.mp4')
    expect(await get('/jobs/' + jobs[0].id)).toMatchObject({ status: 'completed' })
  })

  it('rejects an over-capacity batch without admitting a prefix', async () => {
    base = await listen(createBridge({ upstream: '', tickMs: 1000, presetFile: join(dir, 'slow.json') })) + '/api'
    await enqueue()
    await enqueue()
    expect((await post('/batch', { jobs: Array(32).fill(render) })).status).toBe(429)
    expect(await get('/jobs')).toHaveLength(2)
  })

  it('returns 404 for unknown job and preset IDs', async () => {
    expect((await fetch(base + '/jobs/missing')).status).toBe(404)
    expect((await post('/jobs/missing/cancel', {})).status).toBe(404)
    expect((await post('/presets', { id: 'missing', name: 'Cut' })).status).toBe(404)
    expect((await fetch(base + '/presets/missing', { method: 'DELETE' })).status).toBe(404)
  })

  it('sets CORS on loopback errors but rejects other browser origins', async () => {
    const origin = 'http://127.0.0.1:5173'
    const local = await fetch(base + '/jobs/missing', { headers: { origin } })
    expect(local.headers.get('access-control-allow-origin')).toBe(origin)
    expect(local.headers.get('vary')).toBe('Origin')
    const denied = await fetch(base + '/health', { headers: { origin: 'https://localhost.invalid' } })
    expect(denied.status).toBe(403)
    expect(denied.headers.has('access-control-allow-origin')).toBe(false)
  })

  it('closes disconnected SSE responses and emits only one terminal event on repeated cancel', async () => {
    const url = await enqueue()
    const closed = new Promise<void>(resolve => {
      servers[0].once('request', (_, response) => response.once('close', () => resolve()))
    })
    const response = await fetch(base + url + '/events')
    const reader = response.body!.getReader()
    expect((await reader.read()).done).toBe(false)
    await reader.cancel()
    await closed
    expect(await get(url)).toMatchObject({ state: 4 })
    const cancelled = await (await post(url + '/cancel', {})).json()
    expect(cancelled).toMatchObject({ state: -1, status: 'cancelled' })
    expect(await (await post(url + '/cancel', {})).json()).toEqual(cancelled)
    expect((await events(url)).filter(f => f.event === 'cancelled')).toHaveLength(1)
  })

  it('creates, updates, persists and deletes presets; rejects credential fields', async () => {
    expect((await post('/presets', { name: 'test', params: { apiKey: '' } })).status).toBe(400)
    const preset = await (await post('/presets', { name: 'Cut', params: { voice_rate: 1 } })).json() as Preset
    expect(await get('/presets')).toEqual([preset])
    await post('/presets', { ...preset, name: 'New' })
    base = await start() + '/api'
    expect(await get('/presets')).toEqual([{ ...preset, name: 'New' }])
    expect((await fetch(base + '/presets/' + preset.id, { method: 'DELETE' })).status).toBe(204)
    expect(await get('/presets')).toEqual([])
  })

  it('queues in FIFO order, cancels queued and active tasks and advances to analysis', async () => {
    const first = await enqueue(), second = await enqueue()
    const third = await enqueue({ kind: 'analysis', payload: { video_path: 'source.mp4' } })
    expect(await get('/jobs')).toHaveLength(3)
    expect(await get('/health')).toMatchObject({ queue: { running: 1, queued: 2 } })
    for (const url of [second, first]) {
      expect(await (await post(url + '/cancel', {})).json()).toMatchObject({ state: -1, status: 'cancelled' })
      expect((await events(url)).at(-1)?.event).toBe('cancelled')
    }
    expect((await events(third)).at(-1)?.data.video_clip_json?.[0].video_source).toBe('source.mp4')
    expect(await get(first)).toMatchObject({ status: 'cancelled' })
  })

  it('streams live logs, six steps and FFmpeg to completion, then closes and supports replay', async () => {
    const url = await enqueue()
    const reader = (await fetch(base + url + '/events')).body!.getReader()
    expect((await reader.read()).done).toBe(false)
    await reader.cancel()
    expect(await get(url)).toMatchObject({ state: 4 })
    const frames = await events(url)
    expect(frames.some(f => f.event === 'log')).toBe(true)
    const progress = frames.filter(f => f.event === 'progress')
    expect([...new Set(progress.map(f => f.data.step_current))]).toEqual([1, 2, 3, 4, 5, 6])
    expect(progress.some(f => f.data.ffmpeg_progress === 50)).toBe(true)
    expect(frames.at(-1)).toMatchObject({ event: 'complete', data: { state: 1, progress: 100 } })
    expect(await get(url)).toEqual(frames.at(-1)?.data)
    expect(await (await post(url + '/cancel', {})).json()).toEqual(frames.at(-1)?.data)
    expect((await events(url)).at(-1)).toEqual(frames.at(-1))
    expect((await fetch(base + url + '/download')).status).toBe(404)
  })

  it('maps draft requests to the v1 wrapper and streams the real upstream response', async () => {
    let input: unknown
    const upstream = await listen(createServer(async (req, res) => {
      if (req.url === '/api/v1/tasks/export-jianying' && req.method === 'POST') {
        let body = ''
        for await (const chunk of req) body += chunk
        input = JSON.parse(body)
        return res.end(JSON.stringify({ task_id: 'upstream-id' }))
      }
      if (req.url === '/api/v1/tasks/upstream-id') return res.end(JSON.stringify({ state: 1 }))
      if (req.url === '/api/v1/tasks/upstream-id/download') return res.end('fixture')
      res.writeHead(503).end()
    }))
    base = await start(upstream) + '/api'
    expect(await get('/health')).toMatchObject({ upstream: 'proxy' })
    const url = await enqueue({ ...render, kind: 'draft' })
    expect((await events(url)).at(-1)?.event).toBe('complete')
    expect(input).toEqual(render.payload)
    expect(await (await fetch(base + url + '/download')).text()).toBe('fixture')
    const failed = await enqueue()
    expect((await events(failed)).at(-1)?.event).toBe('failed')
  })
})
