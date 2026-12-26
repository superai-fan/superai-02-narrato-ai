import type { NarratoTaskStatus, VideoClipItem } from '../contract'
import type { Job } from '../model'
import { parseClips } from './clips'
import type { BatchRequest, BatchResponse, BridgeHealth, JobRequest, JobStatus } from './types'

export const defaultBridge = 'http://127.0.0.1:8787'

// Custom Session A service URLs still speak the v1 service contract.
export function endpoint(base: string) {
  const url = new URL(base.trim() || defaultBridge)
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash)
    throw Error('URL')
  const root = url.href.replace(/\/+$/, '')
  if (/\/api(?:\/v1)?$/.test(root)) return root
  return root + (url.port === '8787' ? '/api' : '/api/v1')
}

export async function checkBridge(base: string, signal: AbortSignal) {
  const response = await fetch(endpoint(base) + '/health', {
    signal: AbortSignal.any([signal, AbortSignal.timeout(3000)]),
  })
  if (!response.ok) throw Error('health')
  const health: Partial<BridgeHealth> = await response.json()
  if (health.status && health.status !== 'ok') throw Error('health')
  return health.upstream ?? 'proxy'
}

type Status = NarratoTaskStatus & { video_clip_json?: VideoClipItem[]; upstream?: JobStatus['upstream'] }

// A dropped or unsupported stream switches to polling the same task, never re-submits it.
function watch(url: string, signal: AbortSignal, apply: (status: Status) => boolean) {
  return new Promise<boolean>((resolve, reject) => {
    if (signal.aborted || typeof EventSource === 'undefined') return resolve(false)
    let source: EventSource
    try {
      source = new EventSource(url + '/events')
    } catch {
      return resolve(false)
    }
    function stop() {
      source.close()
      signal.removeEventListener('abort', fallback)
    }
    function fallback() {
      stop()
      resolve(false)
    }
    function receive(event: MessageEvent) {
      try {
        if (apply(JSON.parse(event.data))) {
          stop()
          resolve(true)
        }
      } catch (error) {
        stop()
        reject(error)
      }
    }
    signal.addEventListener('abort', fallback, { once: true })
    source.onerror = fallback
    for (const type of ['message', 'progress', 'complete', 'failed', 'cancelled'])
      source.addEventListener(type, receive as EventListener)
  })
}

function jobRequest(job: Job): JobRequest {
  return job.kind === 'analysis'
    ? { kind: job.kind, payload: job.request }
    : { kind: job.kind, payload: job.payload }
}

async function post(path: string, body: unknown, signal: AbortSignal) {
  const response = await fetch(path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, signal,
    body: JSON.stringify(body),
  })
  if (!response.ok) throw Error('POST')
  return response.json()
}

export async function submitBatch(jobs: Job[], signal: AbortSignal): Promise<JobStatus[]> {
  if (!jobs.length) throw Error('Batch must contain at least one job')
  const body: BatchRequest = { jobs: jobs.map(jobRequest) }
  const result: BatchResponse = await post(endpoint(jobs[0].base) + '/batch', body, signal)
  if (!Array.isArray(result.jobs) || result.jobs.length !== jobs.length ||
      result.jobs.some((item, i) => !item?.id || item.kind !== jobs[i].kind) ||
      new Set(result.jobs.map(item => item.id)).size !== jobs.length) throw Error('Invalid batch')
  return result.jobs
}

export async function cancelQueued(job: Job) {
  const url = endpoint(job.base) + '/jobs/' + encodeURIComponent(job.remoteId!)
  const response = await fetch(url + '/cancel', { method: 'POST' })
  if (!response.ok) throw Error('cancel')
}

export async function runLive(job: Job, signal: AbortSignal, update: (state: Partial<Job>) => void) {
  const base = endpoint(job.base)
  const legacy = !job.remoteId && base.endsWith('/v1')
  const request = jobRequest(job)
  const path = legacy
    ? { analysis: '/scripts/analyze', render: '/tasks/render', draft: '/tasks/export-jianying' }[job.kind]
    : '/jobs'
  // A batch already has server-side IDs. Only attach to them; never submit twice.
  const created = job.remoteId
    ? { id: job.remoteId, upstream: job.simulated ? 'mock' : 'proxy' }
    : await post(base + path, legacy ? request.payload : request, signal)
  const id = created.task_id ?? created.id
  if (!id) throw Error('task_id')
  const url = base + (legacy ? '/tasks/' : '/jobs/') + encodeURIComponent(id)
  const cancel = () => {
    void fetch(url + '/cancel', { method: 'POST', keepalive: true }).catch(() => {})
  }
  if (!legacy) signal.addEventListener('abort', cancel, { once: true })
  function apply(status: Status) {
    if (signal.aborted) return true
    if (status.state === -1) throw Error('task')
    const done = status.state === 1
    if (done) signal.removeEventListener('abort', cancel)
    const simulated = (status.upstream ?? created.upstream) === 'mock'
    update({
      simulated,
      progress: done ? 100 : Math.min(99, status.progress),
      step: status.step_current, ffmpeg: status.ffmpeg_progress ?? undefined,
      link: done && !simulated && job.kind !== 'analysis' ? url + '/download' : undefined,
      result: done && job.kind === 'analysis' ? parseClips(status.video_clip_json) : undefined,
    })
    return done
  }
  try {
    if (await watch(url, signal, apply)) return
    while (!signal.aborted) {
      const response = await fetch(url, { signal })
      if (!response.ok) throw Error('GET')
      if (apply(await response.json())) return
      await new Promise(resolve => setTimeout(resolve, 700))
    }
  } finally {
    signal.removeEventListener('abort', cancel)
  }
}
