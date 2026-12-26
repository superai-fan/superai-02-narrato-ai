import {
  Check,
  CircleAlert,
  CircleCheck,
  Download,
  ListChecks,
  Layers,
  RotateCcw,
  LoaderCircle,
  PackageOpen,
  X,
} from 'lucide-react'
import { useState } from 'react'
import { clean, download, image, stages, type Job, type Kind, type T } from './model'
import { endpoint } from './api'
import { IconButton, Modal, Title } from './ui'

export const jobName = (kind: Kind, t: T) =>
  ({
    analysis: t('生成解说脚本', 'Generate script'),
    render: t('合成成片 MP4', 'Render MP4'),
    draft: t('导出剪映草稿', 'Export Jianying draft'),
  })[kind]
export default function Queue({ jobs, t, remove, retry, clear, batch, disabled }: {
  jobs: Job[]; t: T; remove: (job: Job) => void; retry: (job: Job) => void
  clear: () => void; batch: () => void; disabled: boolean
}) {
  const [output, view] = useState<Job>()
  const active = jobs.find((j) => j.progress < 100 && !j.failed)
  const title = t('任务队列', 'Task queue')
  return (
    <section id="queue">
      <Title
        icon={ListChecks}
        actions={
          <span className="status" role="status">
            <i />
            {active ? t('运行中', 'Running') : t('空闲', 'Idle')}
          </span>
        }
      >
        {title} <small>{jobs.length}</small>
      </Title>
      <div className="tool-row queue-tools">
        <button onClick={batch} disabled={disabled} aria-haspopup="dialog">
          <Layers size={14} />{t('批量任务', 'Batch jobs')}
        </button>
        <button disabled={!jobs.some(j => j.progress === 100)} onClick={clear}>
          {t('清除已完成', 'Clear completed')}
        </button>
      </div>
      {!jobs.length && (
        <div className="empty">
          <PackageOpen size={23} />
          {t('暂无运行中的任务', 'No active tasks')}
        </div>
      )}
      {jobs.map((j) => {
        const done = j.progress === 100,
          labels = stages(j.kind, t),
          running = active === j
        return (
          <div key={j.id} className="job">
            <div className="job-head">
              {j.failed ? (
                <CircleAlert className="text-red-400" />
              ) : done ? (
                <CircleCheck className="text-accent" />
              ) : running ? (
                <LoaderCircle className="animate-spin text-telemetry" />
              ) : null}
              {jobName(j.kind, t)}
              <span>{j.simulated ? 'MOCK' : j.live ? 'LIVE' : 'DEMO'}</span>
              <IconButton
                icon={X}
                disabled={!!(active?.live && active.batchId && !active.remoteId && j.batchId === active.batchId)}
                label={running && j.live && !j.remoteId && endpoint(j.base).endsWith('/v1')
                  ? t('停止跟踪', 'Stop tracking')
                  : !j.failed && !done ? t('取消任务', 'Cancel job') : t('移除任务', 'Dismiss job')}
                onClick={() => remove(j)}
              />
            </div>
            <p className="tool-note job-source">{j.request.video_path}</p>
            {j.failed ? (
              <>
              <p className="warn">
                {t('请求失败，请检查桥接服务和素材。', 'Request failed. Check the bridge and media.')}
              </p>
              <button className="result" onClick={() => retry(j)}><RotateCcw size={14} />{t('重试', 'Retry')}</button>
              </>
            ) : done ? (
              <button className="result" onClick={() => view(j)}>
                {t('已完成 · 查看输出', 'Complete · View output')} <Download size={14} />
              </button>
            ) : running ? (
              <>
                <div className="progress-line">
                  <progress aria-label={title} max={100} value={j.progress} />
                  <b>{j.progress}%</b>
                </div>
                <ol>
                  {labels.map((l, i) => (
                    <li className={i + 1 === j.step ? 'now' : ''} key={l}>
                      {i + 1 < j.step ? <Check size={13} /> : <span>{i + 1}</span>}
                      {l}
                      {i === 5 && j.kind === 'render' && ` · FFmpeg ${j.ffmpeg ?? 0}%`}
                    </li>
                  ))}
                </ol>
              </>
            ) : (
              <span>{t('排队中', 'Queued')}</span>
            )}
          </div>
        )
      })}
      {output && (
        <Modal t={t} title={jobName(output.kind, t)} close={() => view(undefined)}>
          <div className="modal-body editor">
            {(!output.live || output.simulated) && (
              <>
                <img className="rounded-lg" src={image(output.result?.[0]?.frame)} alt="" />
                <p>
                  {t(
                    '离线模拟 · 导出项目 JSON，不生成真实视频或剪映工程。',
                    'Simulation · Exports project JSON, not a video or native draft.',
                  )}
                </p>
              </>
            )}
            <p className="mono">
              {output.payload.video_aspect} · {(output.result ?? output.payload.video_clip_json).length}{' '}
              {t('个分镜', 'shots')} · {output.payload.tts_engine}
            </p>
            {output.kind === 'draft' && <pre>{output.payload.draft_name}.zip</pre>}
            {output.kind === 'draft' && (
              <code>
                ├ draft_content.json
                <br />├ draft_meta_info.json
                <br />└ materials/
              </code>
            )}
          </div>
          <div className="modal-actions">
            {output.link ? (
              <a className="primary" href={output.link}>
                {t('下载输出', 'Download output')}
              </a>
            ) : (
              <button
                className="primary"
                onClick={() =>
                  download(
                    output.kind === 'draft' ? output.payload.draft_name || 'draft' : output.kind,
                    output.kind === 'analysis' ? clean(output.result ?? []) : output.payload,
                  )
                }
              >
                <Download size={16} />
                {t('导出', 'Export')} JSON
              </button>
            )}
          </div>
        </Modal>
      )}
    </section>
  )
}
