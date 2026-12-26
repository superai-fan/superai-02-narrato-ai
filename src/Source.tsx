import { useRef, useState } from 'react'
import {
  ChevronDown,
  Clapperboard,
  FileText,
  FolderOpen,
  Plus,
  ScanLine,
  Sparkles,
  Upload,
  X,
} from 'lucide-react'
import type { ScriptAnalyzeRequest } from './contract'
import { image, type Media, type Params, type Patch, type T } from './model'
import { IconButton, Select, Stepper, Switch, Title } from './ui'

type Props = {
  t: T
  p: Params
  patch: Patch
  media: Media[]
  choose: (m: Media) => void
  remove: (m: Media) => void
  add: (files: File[]) => void
  analysis: ScriptAnalyzeRequest
  edit: (v: ScriptAnalyzeRequest) => void
  run: () => void
  mode: number
  busy: boolean
}
export default function Source({
  t,
  p,
  patch,
  media,
  choose,
  remove,
  add,
  analysis: a,
  edit,
  run,
  mode,
  busy,
}: Props) {
  const upload = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  const [advanced, setAdvanced] = useState(false)
  const input = t('导入素材', 'Import media')
  const open = () => upload.current?.click()
  return (
    <aside className="source stack">
      <section
        id="media"
        onDragOver={(e) => {
          e.preventDefault()
          setOver(true)
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault()
          setOver(false)
          add(Array.from(e.dataTransfer.files))
        }}
      >
        <Title icon={FolderOpen} actions={<IconButton icon={Plus} label={input} onClick={open} />}>
          {t('素材库', 'Media bin')} <small>{media.length}</small>
        </Title>
        <div className="panel-body">
          <input
            type="file"
            ref={upload}
            multiple
            accept="video/*,.mkv,.srt"
            hidden
            onChange={(e) => {
              add(Array.from(e.target.files ?? []))
              e.target.value = ''
            }}
          />
          <div className="media-list">
            {media.map((m) => (
              <div key={m.name} className={'source-row group ' + (a.video_path === m.name ? 'selected' : '')}>
                <button onClick={() => choose(m)} title={m.name}>
                  <div className="thumb">
                    {m.url ? (
                      <video src={m.url} muted preload="metadata" />
                    ) : (
                      <img src={image(m.frame)} alt="" />
                    )}
                    <Clapperboard size={12} />
                  </div>
                  <div className="min-w-0 text-left">
                    <div className="filename truncate">{m.name}</div>
                    <div className="meta truncate">{m.meta}</div>
                    {m.srt && (
                      <div className="srt">
                        <FileText size={11} />
                        <span className="truncate">{m.srt}</span>
                      </div>
                    )}
                  </div>
                </button>
                <IconButton icon={X} label={t('移除 ', 'Remove ') + m.name} onClick={() => remove(m)} />
              </div>
            ))}
          </div>
          <button className={'drop ' + (over ? 'over' : '')} onClick={open}>
            <Upload size={15} />
            {t('导入视频 / 字幕', 'Import video / SRT')}
          </button>
          <Switch
            label={t('自动转录字幕', 'Auto-transcribe')}
            checked={p.subtitle_auto_transcribe_enabled}
            set={(v) => patch({ subtitle_auto_transcribe_enabled: v })}
          />
          {p.subtitle_auto_transcribe_enabled && (
            <Select
              label={t('转录引擎', 'Transcription')}
              value={p.subtitle_auto_transcribe_backend}
              options={
                [
                  ['local', 'FunASR'],
                  ['firered', 'FireRed'],
                  ['bailian', 'Bailian'],
                ] as const
              }
              onChange={(v) => patch({ subtitle_auto_transcribe_backend: v })}
            />
          )}
        </div>
      </section>
      <section id="analysis">
        <Title icon={ScanLine}>{t('AI 脚本引擎', 'AI script engine')}</Title>
        <div className="panel-body">
          <Select
            label={t('视觉模型', 'Vision provider')}
            value={a.vision_llm_provider!}
            options={
              [
                ['openai', t('OpenAI 兼容', 'OpenAI-compatible')],
                ['twelvelabs', 'TwelveLabs'],
              ] as const
            }
            onChange={(v) => edit({ ...a, vision_llm_provider: v })}
          />
          <div className="pair">
            <Stepper
              label={t('抽帧间隔', 'Frame interval')}
              value={a.frame_interval_input!}
              set={(v) => edit({ ...a, frame_interval_input: v })}
              suffix=" s"
            />
            <Stepper
              label={t('批处理大小', 'Batch size')}
              value={a.vision_batch_size!}
              set={(v) => edit({ ...a, vision_batch_size: v })}
            />
          </div>
          <Switch
            label={t('联网搜索剧情', 'Plot search') + ' · Tavily'}
            checked={!!a.enable_tavily_plot_search}
            set={(v) => edit({ ...a, enable_tavily_plot_search: v })}
          />
          <label>
            {mode === 1 ? t('短剧名称', 'Drama title') : t('解说主题', 'Commentary theme')}
            <input
              value={(mode === 1 ? a.drama_title : a.video_theme) ?? ''}
              placeholder={
                mode === 0
                  ? t('科幻 · 星际探索', 'Sci-fi · Space exploration')
                  : mode === 1
                    ? t('输入剧名', 'Enter drama title')
                    : t('自然与宇宙', 'Nature and space')
              }
              onChange={(e) => edit({ ...a, [mode === 1 ? 'drama_title' : 'video_theme']: e.target.value })}
            />
          </label>
          <label>
            {t('自定义提示词', 'Custom prompt')}
            <textarea
              rows={3}
              placeholder={t(
                '描述解说风格、叙事节奏或其他要求…',
                'Describe tone, pacing or other directions…',
              )}
              value={a.custom_prompt ?? ''}
              onChange={(e) => edit({ ...a, custom_prompt: e.target.value })}
            />
          </label>
          <button className="primary generate" disabled={busy || !media.length} onClick={run}>
            <Sparkles size={16} />
            {t('AI 分析画面并生成解说脚本', 'Analyze & generate script')}
          </button>
          <button className="disclosure" onClick={() => setAdvanced(!advanced)}>
            {t('脚本参数', 'Script parameters')}
            <ChevronDown size={14} className={advanced ? 'rotate-180' : ''} />
          </button>
          {advanced && (
            <Select
              label={t('解说语言', 'Narration language')}
              options={[
                ['zh-CN', t('中文', 'Chinese')],
                ['en-US', t('英语', 'English')],
              ]}
              value={p.video_language}
              onChange={(v) => patch({ video_language: v })}
            />
          )}
        </div>
      </section>
    </aside>
  )
}
