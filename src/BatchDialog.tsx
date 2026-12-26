import { useState } from 'react'
import { maxBatchSize } from './api/types'
import { range, type Clip, type Kind, type Media, type T } from './model'
import { jobName } from './Queue'
import { Modal, Select } from './ui'

export default function BatchDialog({ t, media, clips, source, busy, close, submit }: {
  t: T; media: Media[]; clips: Clip[]; source: string; busy: boolean; close: () => void
  submit: (kind: Kind, items: { media: Media; clips: Clip[] }[]) => void
}) {
  const [kind, setKind] = useState<Kind>('analysis')
  const [selected, select] = useState(() => media.slice(0, maxBatchSize))
  const rows = media.map(m => ({ media: m, clips: clips.filter(c => (c.video_source || source) === m.name) }))
  const chosen = rows.filter(row => selected.includes(row.media))
  const invalid = kind === 'analysis' ? busy : chosen.some(row => !row.clips.length || row.clips.some(c => !range(c.timestamp)))
  return (
    <Modal t={t} title={t('批量任务', 'Batch jobs')} close={close}>
      <div className="modal-body editor">
        <Select label={t('任务类型', 'Job type')} value={kind} onChange={setKind}
          options={(['analysis', 'render', 'draft'] as const).map(k => [k, jobName(k, t)] as const)} />
        <p className="tool-note">{kind === 'analysis'
          ? t('每个素材独立生成脚本，最后完成的脚本将显示在分镜中。', 'Each source gets a script. The last completed script stays on the storyboard.')
          : t('按素材拆分当前分镜，每个素材单独导出。', 'Export each source separately using its own storyboard shots.')}</p>
        {rows.map(row => (
          <label className="tool-row batch-source" key={row.media.name}>
            <input type="checkbox" checked={selected.includes(row.media)}
              disabled={!selected.includes(row.media) && chosen.length >= maxBatchSize}
              onChange={e => select(e.target.checked ? [...selected, row.media] : selected.filter(m => m !== row.media))} />
            <span>{row.media.name}</span>
            <small>{row.clips.length} {t('个分镜', 'shots')}</small>
          </label>
        ))}
        {invalid && <p role="alert" className="warn">{kind === 'analysis'
          ? t('请等待当前分析完成。', 'Wait for the current analysis to finish.')
          : t('所选素材均须有分镜且时间码有效。', 'Every selected source needs shots with valid timecodes.')}</p>}
      </div>
      <div className="modal-actions">
        <span className="mono">{chosen.length} / {maxBatchSize}</span>
        <button className="primary" disabled={!chosen.length || invalid} onClick={() => submit(kind, chosen)}>
          {t('提交批量任务', 'Submit batch')}
        </button>
      </div>
    </Modal>
  )
}
