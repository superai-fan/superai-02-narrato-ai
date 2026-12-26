import { setTimeout as wait } from 'node:timers/promises'
import type { NarratoTaskStatus, VideoClipItem } from '../../src/contract.js'
import type { JobRequest, Upstream } from '../../src/api/types.js'

// NarratoAI v0.8.4 is a Streamlit app. These paths belong to the HTTP
// service wrapper in SPEC §3.2, not Streamlit's internal browser protocol.
export const paths = {
  analysis: '/scripts/analyze',
  render: '/tasks/render',
  draft: '/tasks/export-jianying',
} as const

const renderSteps = ['加载剪辑脚本', '生成 TTS 配音', '按脚本裁剪视频片段', '合并配音和字幕', '合并视频片段', '合成最终视频']
const analysisSteps = ['提取关键帧', '分析画面', '生成解说脚本']

type Progress = Pick<NarratoTaskStatus, 'step_current' | 'progress' | 'message' | 'ffmpeg_progress'>
type Report = (progress: Progress) => void
type Result = { video_clip_json?: VideoClipItem[]; download?: string }

function serviceRoot(base: string) {
  const url = new URL(base)
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash)
    throw Error('Invalid upstream URL')
  return url.href.replace(/\/+$/, '').replace(/\/api\/v1$/, '') + '/api/v1'
}

export class UpstreamAdapter {
  readonly mode: Upstream
  readonly root?: string

  constructor(base = '', private readonly tickMs = 100) {
    this.mode = base ? 'proxy' : 'mock'
    if (base) this.root = serviceRoot(base)
  }

  async run(request: JobRequest, signal: AbortSignal, report: Report): Promise<Result> {
    if (!this.root) return this.simulate(request, signal, report)
    const call = async (url: string, init?: RequestInit) => {
      const response = await fetch(url, {
        ...init, redirect: 'error', signal: AbortSignal.any([signal, AbortSignal.timeout(30_000)]),
      })
      if (!response.ok) {
        await response.body?.cancel()
        throw Error('Upstream request failed')
      }
      return response.json()
    }
    const { task_id } = await call(this.root + paths[request.kind], {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request.payload),
    }) as { task_id: string }
    if (typeof task_id !== 'string' || !task_id || /^\.{1,2}$/.test(task_id)) throw Error('Invalid task id')
    const url = `${this.root}/tasks/${encodeURIComponent(task_id)}`
    try {
      while (true) {
        const status = await call(url) as NarratoTaskStatus & Result
        if (status.state === 1) {
          if (request.kind !== 'analysis') return { download: url + '/download' }
          if (!Array.isArray(status.video_clip_json)) throw Error('Missing storyboard')
          return { video_clip_json: status.video_clip_json }
        }
        if (status.state !== 4 || !Number.isFinite(status.progress) || !Number.isInteger(status.step_current))
          throw Error('Upstream task failed')
        // Never copy provider error bodies, output paths or settings into the event stream.
        const labels = request.kind === 'analysis' ? analysisSteps : renderSteps
        const step = Math.max(1, Math.min(labels.length, status.step_current))
        report({
          step_current: step, progress: Math.max(0, Math.min(99, status.progress)),
          message: labels[step - 1], ffmpeg_progress: status.ffmpeg_progress,
        })
        await wait(700, undefined, { signal })
      }
    } finally {
      // Cancellation is optional on older v1 wrappers. Local cancellation is final either way.
      if (signal.aborted) void fetch(url + '/cancel', {
        method: 'POST', signal: AbortSignal.timeout(3000), redirect: 'error',
      }).then(r => r.body?.cancel()).catch(() => {})
    }
  }

  private async simulate(request: JobRequest, signal: AbortSignal, report: Report): Promise<Result> {
    const steps = request.kind === 'analysis' ? analysisSteps : renderSteps
    const ticks = steps.length * 4
    for (let i = 0; i < ticks; i++) {
      await wait(this.tickMs, undefined, { signal })
      const step = Math.floor(i / 4) + 1
      report({
        step_current: step, progress: Math.floor(100 * i / ticks),
        message: request.kind === 'draft' && step === 6 ? '打包剪映草稿' : steps[step - 1],
        ffmpeg_progress: request.kind === 'render' && step === 6 ? (i % 4) * 25 : undefined,
      })
    }
    if (request.kind !== 'analysis') return {}
    return { video_clip_json: [{
      _id: 1, timestamp: '00:00:00,000-00:00:08,000', video_source: request.payload.video_path,
      picture: '模拟画面 · 远景', narration: request.payload.video_theme || '故事从这里开始。', OST: 0,
    }] }
  }
}
