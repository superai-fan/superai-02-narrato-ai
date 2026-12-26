import { useRef, useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  Download,
  GripVertical,
  ListVideo,
  Pencil,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react'
import {
  clean,
  clock,
  download,
  image,
  pad,
  parseClips,
  range,
  warning,
  type Clip,
  type Media,
  type T,
} from './model'
import { IconButton, Modal, Select, Title } from './ui'

type Props = {
  t: T
  media: Media[]
  clips: Clip[]
  index: number
  select: (i: number) => void
  replace: (items: Clip[], index: number) => void
  edit: (i: number, c: Partial<Clip>) => void
  notify: (msg: string) => void
}
export default function Storyboard({ t, clips, media, index, select, replace, edit, notify }: Props) {
  const [editing, set] = useState<number | null>(null),
    [drag, grab] = useState<number | null>(null)
  const upload = useRef<HTMLInputElement>(null)
  const modes = [t('AI 解说', 'AI voice'), t('原声', 'OST'), t('混合', 'Mixed')]
  const title = t('分镜脚本', 'Storyboard'),
    addLabel = t('添加分镜', 'Add shot')
  function move(from: number, to: number) {
    const copy = clips.slice()
    copy.splice(to, 0, ...copy.splice(from, 1))
    replace(copy, to)
    grab(null)
  }
  function add() {
    const start = range(clips.at(-1)?.timestamp ?? '')?.end ?? 0
    const newClip: Clip = {
      _id: Math.max(0, ...clips.map((c) => c._id)) + 1,
      timestamp: `${clock(start, true)}-${clock(start + 6, true)}`,
      video_source: media[0]?.name,
      narration: '',
      picture: '',
      OST: 0,
    }
    replace([...clips, newClip], clips.length)
    set(clips.length)
  }
  const remove = (i: number) => {
    replace(
      clips.filter((_, k) => k !== i),
      Math.max(0, Math.min(i, clips.length - 2)),
    )
    set(null)
  }
  const editor = editing === null ? null : clips[editing]
  const update = (v: Partial<Clip>) => {
    if (editing !== null) edit(editing, v)
  }
  return (
    <section className="story" id="story">
      <Title
        icon={ListVideo}
        actions={
          <>
            <input
              hidden
              type="file"
              ref={upload}
              accept=".json"
              onChange={async (e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (!file) return
                try {
                  replace(parseClips(JSON.parse(await file.text())), 0)
                } catch {
                  notify(t('分镜 JSON 格式错误', 'Invalid storyboard JSON'))
                }
              }}
            />
            <IconButton
              icon={Upload}
              label={t('导入 JSON', 'Import JSON')}
              onClick={() => upload.current?.click()}
            />
            <IconButton
              icon={Download}
              label={t('导出 JSON', 'Export JSON')}
              onClick={() => download('video_clip_json', clean(clips))}
            />
            <button className="outline small" onClick={add}>
              <Plus size={14} />
              {addLabel}
            </button>
          </>
        }
      >
        {title} <small>{clips.length}</small>
      </Title>
      <div className="rows">
        {clips.map((c, i) => {
          const r = range(c.timestamp),
            msg = warning(c, t),
            file = media.find((m) => m.name === c.video_source)
          const open = () => {
            select(i)
            set(i)
          }
          return (
            <article
              key={c._id}
              draggable
              onDragStart={() => grab(i)}
              onDragEnd={() => grab(null)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                if (drag !== null) move(drag, i)
              }}
              className={index === i ? 'current' : ''}
              onClick={(e) => {
                if (index !== i && !(e.target as Element).closest('.row-actions')) select(i)
              }}
            >
              <div className="handle">
                <GripVertical size={14} />
                {pad(i + 1)}
              </div>
              <button onClick={open} className="thumb" aria-label={t('编辑分镜 ', 'Edit shot ') + pad(i + 1)}>
                {file?.url ? <video muted src={file.url} /> : <img src={image(c.frame ?? i)} alt="" />}
                {r && <span>{+r.duration.toFixed(1)}s</span>}
              </button>
              <div className="copy">
                <div className="clip-top">
                  <button onClick={open} className="stamp" title={c.timestamp}>
                    {r ? `${clock(r.start)} – ${clock(r.end)}` : c.timestamp}
                  </button>
                  <button
                    onClick={() => edit(i, { OST: ((c.OST + 1) % 3) as Clip['OST'] })}
                    className={'badge ost' + c.OST}
                  >
                    {modes[c.OST]}
                  </button>
                </div>
                <input
                  aria-label={t('解说词 ', 'Narration ') + pad(i + 1)}
                  value={c.OST === 1 ? c.picture : c.narration}
                  onChange={(e) =>
                    edit(i, c.OST === 1 ? { picture: e.target.value } : { narration: e.target.value })
                  }
                  placeholder={t('输入解说词…', 'Write narration…')}
                />
                {msg && <p className="warn">{msg}</p>}
              </div>
              <div className="row-actions">
                <IconButton
                  icon={ArrowUp}
                  label={t('上移', 'Move up')}
                  disabled={!i}
                  onClick={() => move(i, i - 1)}
                />
                <IconButton
                  icon={ArrowDown}
                  label={t('下移', 'Move down')}
                  disabled={i === clips.length - 1}
                  onClick={() => move(i, i + 1)}
                />
                <IconButton icon={Pencil} label={t('编辑', 'Edit')} onClick={open} />
                <IconButton icon={Trash2} label={t('删除', 'Delete')} onClick={() => remove(i)} />
              </div>
            </article>
          )
        })}
        {!clips.length && (
          <button className="drop" onClick={add}>
            {addLabel}
          </button>
        )}
      </div>
      {editor && editing !== null && (
        <Modal t={t} title={t('编辑分镜', 'Edit shot') + ' ' + pad(editing + 1)} close={() => set(null)}>
          <div className="modal-body editor">
            <label>
              {t('时间码范围', 'Timecode range')}
              <input
                className="mono"
                value={editor.timestamp}
                onChange={(e) => update({ timestamp: e.target.value })}
              />
            </label>
            <div className="pair">
              <Select
                label={t('视频来源', 'Video source')}
                value={editor.video_source ?? ''}
                options={Array.from(new Set([editor.video_source ?? '', ...media.map((m) => m.name)]))}
                onChange={(v) => update({ video_source: v })}
              />
              <Select
                label={t('声音模式', 'Sound mode')}
                value={String(editor.OST)}
                options={modes.map((v, i) => [String(i), v] as const)}
                onChange={(v) => update({ OST: +v as Clip['OST'] })}
              />
            </div>
            <label>
              {t('画面描述', 'Picture')}
              <textarea value={editor.picture} onChange={(e) => update({ picture: e.target.value })} />
            </label>
            {editor.OST !== 1 && (
              <label>
                {t('解说词', 'Narration')}
                <textarea
                  rows={3}
                  value={editor.narration}
                  onChange={(e) => update({ narration: e.target.value })}
                />
              </label>
            )}
            <p className="warn">{warning(editor, t)}</p>
          </div>
          <div className="modal-actions">
            <button className="outline" onClick={() => remove(editing)}>
              {t('删除分镜', 'Delete shot')}
            </button>
            <button className="primary" onClick={() => set(null)}>
              {t('完成', 'Done')}
            </button>
          </div>
        </Modal>
      )}
    </section>
  )
}
