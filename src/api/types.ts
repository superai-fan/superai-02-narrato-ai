import type { NarratoTaskStatus, ScriptAnalyzeRequest, VideoClipItem, VideoClipParams } from '../contract.js'

export type JobRequest =
  | { kind: 'analysis'; payload: ScriptAnalyzeRequest }
  | { kind: 'render' | 'draft'; payload: VideoClipParams }

export const maxBatchSize = 32
export interface BatchRequest { jobs: JobRequest[] }
export interface BatchResponse { jobs: JobStatus[] }

export type Upstream = 'mock' | 'proxy'
export interface BridgeHealth {
  status: 'ok'
  upstream: Upstream
  queue: { queued: number; running: number; total: number; concurrency: number }
}
export interface JobStatus extends NarratoTaskStatus {
  id: string
  kind: JobRequest['kind']
  status: 'queued' | 'running' | 'completed' | 'failed' | 'cancelled'
  upstream: Upstream
  video_clip_json?: VideoClipItem[]
}
export interface Preset {
  id: string
  name: string
  params: Partial<VideoClipParams & ScriptAnalyzeRequest>
}
