import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import type { IncomingMessage } from 'node:http'
import { dirname } from 'node:path'
import type { VideoClipParams } from '../../src/contract.js'
import { maxBatchSize, type JobRequest, type Preset } from '../../src/api/types.js'

export class HttpError extends Error {
  constructor(readonly status: number, message: string) { super(message) }
}

function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

export async function readJson(req: IncomingMessage) {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > 2 * 1024 * 1024) throw new HttpError(413, 'Body too large')
    chunks.push(chunk)
  }
  let value: unknown
  try {
    value = JSON.parse(Buffer.concat(chunks).toString('utf8'), (key, item) => {
      if (/api[_-]?key|secret|password|token|authorization|credential|private[_-]?key|^__proto__$/i.test(key))
        throw Error('Unsupported field')
      return item
    })
  } catch {
    throw new HttpError(400, 'Invalid or unsupported JSON')
  }
  if (!object(value)) throw new HttpError(400, 'Expected a JSON object')
  return value
}

export function parseJob({ kind, payload }: Record<string, unknown>): JobRequest {
  if (!object(payload)) throw new HttpError(400, 'Missing payload')
  if (kind === 'analysis') {
    if (typeof payload.video_path !== 'string' || !payload.video_path.trim())
      throw new HttpError(400, 'Expected video_path')
    for (const field of ['video_theme', 'custom_prompt', 'drama_title']) {
      if (payload[field] !== undefined && typeof payload[field] !== 'string')
        throw new HttpError(400, `Invalid ${field}`)
    }
    for (const field of ['frame_interval_input', 'vision_batch_size']) {
      const value = payload[field]
      if (value !== undefined && (typeof value !== 'number' || !Number.isFinite(value) || value <= 0 ||
          (field === 'vision_batch_size' && !Number.isInteger(value))))
        throw new HttpError(400, `Invalid ${field}`)
    }
    if (payload.vision_llm_provider !== undefined && payload.vision_llm_provider !== 'openai' &&
        payload.vision_llm_provider !== 'twelvelabs') throw new HttpError(400, 'Invalid vision provider')
    if (payload.enable_tavily_plot_search !== undefined && typeof payload.enable_tavily_plot_search !== 'boolean')
      throw new HttpError(400, 'Invalid plot search flag')
    return { kind, payload: { ...payload, video_path: payload.video_path } }
  }
  if (kind !== 'render' && kind !== 'draft') throw new HttpError(400, 'Invalid job kind')
  for (const field of ['voice_volume', 'tts_volume', 'original_volume', 'bgm_volume']) {
    const value = payload[field]
    if (value !== undefined && (typeof value !== 'number' || value < 0 || value > 2))
      throw new HttpError(400, `Invalid ${field}`)
  }
  const clips = payload.video_clip_json
  if (typeof payload.video_origin_path !== 'string' || !payload.video_origin_path.trim() ||
      !Array.isArray(clips) || !clips.length || !clips.every(c => object(c) &&
        Number.isSafeInteger(c._id) && (c.video_source === undefined || typeof c.video_source === 'string') &&
        typeof c.timestamp === 'string' && /^\d\d:[0-5]\d:[0-5]\d,\d{3}-\d\d:[0-5]\d:[0-5]\d,\d{3}$/.test(c.timestamp) &&
        c.timestamp.slice(0, 12) < c.timestamp.slice(13) && typeof c.picture === 'string' &&
        typeof c.narration === 'string' && (c.OST === 0 || c.OST === 1 || c.OST === 2)))
    throw new HttpError(400, 'Expected source and valid storyboard')
  return { kind, payload: { ...payload, video_origin_path: payload.video_origin_path, video_clip_json: clips } as VideoClipParams }
}

export function parseBatch({ jobs }: Record<string, unknown>) {
  if (!Array.isArray(jobs) || !jobs.length || jobs.length > maxBatchSize)
    throw new HttpError(400, `Expected 1 to ${maxBatchSize} jobs`)
  return jobs.map(item => {
    if (!object(item)) throw new HttpError(400, 'Expected a job object')
    return parseJob(item)
  })
}

export class Presets {
  items: Preset[]
  constructor(private readonly file: string) {
    this.items = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : []
  }

  private save(items: Preset[]) {
    mkdirSync(dirname(this.file), { recursive: true, mode: 0o700 })
    const tmp = this.file + '.' + randomUUID()
    writeFileSync(tmp, JSON.stringify(items), { flag: 'wx', mode: 0o600 })
    renameSync(tmp, this.file)
    this.items = items
  }

  put({ name, params = {}, id }: Record<string, unknown>) {
    if (typeof name !== 'string' || !name.trim() || !object(params)) throw new HttpError(400, 'Invalid preset')
    if (id !== undefined && (typeof id !== 'string' || !this.items.some(p => p.id === id)))
      throw new HttpError(404, 'Unknown preset')
    const preset: Preset = { id: id ?? randomUUID(), name: name.trim(), params }
    this.save([...this.items.filter(p => p.id !== id), preset])
    return preset
  }

  remove(id: string) {
    const next = this.items.filter(p => p.id !== id)
    if (next.length === this.items.length) throw new HttpError(404, 'Unknown preset')
    this.save(next)
  }
}
