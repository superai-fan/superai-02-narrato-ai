// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest'
import { initialAnalysis, initialParams, type Job } from '../model'
import { defaultBridge, runLive } from './index'

const job: Job = {
  kind: 'analysis', base: '', id: 1, progress: 0, step: 1, mode: 0,
  payload: { ...initialParams, video_clip_json: [] }, request: initialAnalysis,
}
const created = { ok: true, json: async () => ({ id: 'one', upstream: 'mock' }) }
const clip = { _id: 1, timestamp: '00:00:00,000-00:00:03,000', picture: 'A', narration: '', OST: 1 }
const result = { state: 1, step_current: 3, video_clip_json: [clip] }

afterEach(() => { vi.unstubAllGlobals() })

it('uses localhost by default and closes the event source after simulated analysis', async () => {
  const fetch = vi.fn().mockResolvedValue(created)
  const close = vi.fn(), update = vi.fn()
  let url = ''
  vi.stubGlobal('fetch', fetch)
  vi.stubGlobal('EventSource', class extends EventTarget {
    close = close
    constructor(path: string) {
      super()
      url = path
      queueMicrotask(() => {
        this.dispatchEvent(new MessageEvent('progress', { data: JSON.stringify({ state: 4, progress: 42, step_current: 2 }) }))
        this.dispatchEvent(new MessageEvent('complete', { data: JSON.stringify(result) }))
      })
    }
  })
  await runLive(job, new AbortController().signal, update)
  expect(fetch.mock.calls[0][0]).toBe(defaultBridge + '/api/jobs')
  expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ kind: 'analysis', payload: job.request })
  expect(url).toBe(defaultBridge + '/api/jobs/one/events')
  expect(update).toHaveBeenCalledWith(expect.objectContaining({ progress: 42, step: 2 }))
  expect(update).toHaveBeenLastCalledWith(expect.objectContaining({ progress: 100, result: [clip], simulated: true, link: undefined }))
  expect(close).toHaveBeenCalledOnce()
})

it('polls the same job when the event stream disconnects', async () => {
  const fetch = vi.fn().mockResolvedValueOnce(created).mockResolvedValueOnce({ ok: true, json: async () => result })
  vi.stubGlobal('fetch', fetch)
  vi.stubGlobal('EventSource', class extends EventTarget {
    onerror?: () => void
    close() {}
    constructor() { super(); queueMicrotask(() => this.onerror?.()) }
  })
  await runLive(job, new AbortController().signal, vi.fn())
  expect(fetch).toHaveBeenCalledTimes(2)
  expect(fetch.mock.calls[1][0]).toBe(defaultBridge + '/api/jobs/one')
})
