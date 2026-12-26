import { randomUUID } from 'node:crypto'
import type { BridgeHealth, JobRequest, JobStatus } from '../../src/api/types.js'
import type { UpstreamAdapter } from './upstreamAdapter.js'

type Event = { id: number; type: 'progress' | 'log' | 'complete' | 'failed' | 'cancelled'; data: JobStatus }
type Listener = (event: Event) => void

export class Task {
  readonly controller = new AbortController()
  readonly listeners = new Set<Listener>()
  readonly events: Event[] = []
  status: JobStatus
  download?: string

  constructor(kind: JobRequest['kind'], upstream: JobStatus['upstream']) {
    const id = randomUUID()
    this.status = {
      id, task_id: id, kind, upstream, status: 'queued', state: 4, progress: 0,
      step_current: 1, step_total: kind === 'analysis' ? 3 : 6, message: 'Queued',
    }
    this.emit('log')
  }

  private emit(type: Event['type']) {
    const event = { id: (this.events.at(-1)?.id ?? 0) + 1, type, data: this.status }
    this.events.push(event)
    if (this.events.length > 64) this.events.shift()
    for (const listener of this.listeners) listener(event)
  }

  update(patch: Partial<JobStatus>) {
    if (this.status.state !== 4) return
    const changed = patch.message !== undefined && patch.message !== this.status.message
    this.status = { ...this.status, ...patch }
    if (changed && this.status.state === 4) this.emit('log')
    switch (this.status.status) {
      case 'completed': this.emit('complete'); break
      case 'failed': this.emit('failed'); break
      case 'cancelled': this.emit('cancelled'); break
      default: this.emit('progress')
    }
  }

  cancel() {
    if (this.status.state !== 4) return
    this.controller.abort()
    this.update({ status: 'cancelled', state: -1, message: 'Cancelled' })
  }
}

export class Queue {
  readonly tasks = new Map<string, Task>()
  private pending = new Map<Task, JobRequest>()
  private active?: Task
  private closed = false

  constructor(readonly adapter: UpstreamAdapter) {}

  health(): BridgeHealth {
    return {
      status: 'ok', upstream: this.adapter.mode,
      queue: { queued: this.pending.size, running: Number(!!this.active), total: this.tasks.size, concurrency: 1 },
    }
  }

  enqueue(requests: JobRequest[]) {
    // Reserve capacity for the entire validated group before changing history or starting work.
    if (this.closed || this.pending.size + requests.length > 32) return
    const jobs = requests.map(request => this.add(request))
    queueMicrotask(() => this.pump())
    return jobs
  }

  private add(request: JobRequest) {
    // Keep recent results for polling and reconnects, never evict a live job.
    if (this.tasks.size >= 100) {
      for (const [id, task] of this.tasks) {
        if (task.status.state !== 4) {
          this.tasks.delete(id)
          break
        }
      }
    }
    const task = new Task(request.kind, this.adapter.mode)
    this.tasks.set(task.status.id, task)
    this.pending.set(task, request)
    return task.status
  }

  cancel(task: Task) {
    this.pending.delete(task)
    task.cancel()
  }

  shutdown() {
    this.closed = true
    this.pending.clear()
    for (const task of this.tasks.values()) task.cancel()
  }

  private async pump() {
    if (this.closed || this.active) return
    const next = this.pending.entries().next()
    if (next.done) return
    const [task, request] = next.value
    this.pending.delete(task)
    this.active = task
    task.update({ status: 'running', message: 'Running' })
    try {
      const result = await this.adapter.run(request, task.controller.signal, patch => task.update(patch))
      if (task.controller.signal.aborted) return
      task.download = result.download
      const link = result.download ? `/api/jobs/${task.status.id}/download` : undefined
      task.update({
        status: 'completed', state: 1, progress: 100, message: 'Complete', step_current: task.status.step_total,
        ffmpeg_progress: request.kind === 'render' ? 100 : undefined,
        video_clip_json: result.video_clip_json,
        output_video_url: request.kind === 'render' ? link : undefined,
        jianying_draft_url: request.kind === 'draft' ? link : undefined,
      })
    } catch {
      task.update({ status: 'failed', state: -1, message: 'Task failed', error: 'Upstream task failed' })
    } finally {
      this.active = undefined
      void this.pump()
    }
  }
}
