import { useEffect, useRef, useState } from 'react'
import {
  Activity,
  AudioLines,
  Captions,
  Check,
  CircleHelp,
  Clapperboard,
  Globe2,
  Info,
  LayoutDashboard,
  ListChecks,
  ListVideo,
  Keyboard,
  Library,
  Settings as Gear,
  WifiOff,
  X,
} from 'lucide-react'
import type { Clip, Job, Kind, Media, Patch } from './model'
import {
  clean,
  endpoint,
  initialAnalysis,
  initialParams,
  range,
  runLive,
  sample,
  sources,
  translate,
} from './model'
import { cancelQueued, checkBridge, submitBatch } from './api'
import type { Preset } from './api/types'
import BatchDialog from './BatchDialog'
import CommandPalette, { useShortcuts, type Command } from './CommandPalette'
import PresetsLibrary from './PresetsLibrary'
import Settings, { defaults } from './Settings'
import { Credit, IconButton, Modal, Select } from './ui'
import Source from './Source'
import Storyboard from './Storyboard'
import Monitor from './Monitor'
import { Audio, ExportPanel, Subtitles } from './Mixer'
import Queue from './Queue'

type View = 'workspace' | 'story' | 'audio' | 'subtitles' | 'queue'
export default function App() {
  const [en, english] = useState(() => localStorage.getItem('language') === 'en-US')
  const t = translate(en),
    title = t('SuperAI 影评剪辑师', 'SuperAI FilmNarrator Studio')
  const [mode, changeMode] = useState(0),
    [live, toggleLive] = useState(false),
    [view, navigate] = useState<View>('workspace')
  const [modal, show] = useState<'settings' | 'about' | 'presets' | 'palette' | 'batch' | null>(null),
    [settings, save] = useState(defaults)
  const [p, setParams] = useState({ ...initialParams, video_language: t('zh-CN', 'en-US') })
  const [demoPresets, saveDemo] = useState<Preset[]>([])
  const [analysis, setAnalysis] = useState(initialAnalysis),
    [media, setMedia] = useState<Media[]>(sources)
  const [clips, setClips] = useState(() => sample(t)),
    [index, select] = useState(0),
    [reset, restart] = useState(0)
  const [jobs, setJobs] = useState<Job[]>([]),
    [style, setStyle] = useState(false),
    [message, notify] = useState('')
  const [health, status] = useState<'offline' | 'checking' | 'proxy' | 'mock'>('offline')
  const urls = useRef<string[]>([]),
    serial = useRef(0),
    right = useRef<HTMLElement>(null)
  const patch: Patch = (values) => setParams((prev) => ({ ...prev, ...values }))
  const choose = (i: number) => {
    select(i)
    restart((n) => n + 1)
  }
  const replace = (items: Clip[], i: number) => {
    setClips(items)
    choose(i)
  }
  const current = jobs.find((j) => j.progress < 100 && !j.failed)
  const busy = jobs.some((j) => j.kind === 'analysis' && j.progress < 100 && !j.failed)
  const enabled = live && (health === 'proxy' || health === 'mock')
  const side = { t, p, patch }
  function switchLanguage(next: boolean) {
    if (next === en) return
    const lang = translate(next)
    const from = sample(t, mode),
      to = sample(lang, mode)
    setClips(
      clips.map((c) => {
        const i = c.frame
        if (i === undefined) return c
        return {
          ...c,
          narration: c.narration === from[i].narration ? to[i].narration : c.narration,
          picture: c.picture === from[i].picture ? to[i].picture : c.picture,
        }
      }),
    )
    notify('')
    english(next)
    localStorage.setItem('language', lang('zh-CN', 'en-US'))
  }
  useEffect(() => {
    document.documentElement.lang = en ? 'en-US' : 'zh-CN'
    document.title = title
  }, [en, title])
  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), [])
  useEffect(() => {
    if (message) {
      const id = setTimeout(() => notify(''), 3500)
      return () => clearTimeout(id)
    }
  }, [message])
  useEffect(() => {
    status('offline')
    if (!live) return
    const ctrl = new AbortController()
    status('checking')
    // Debounce rapid mode changes; never run a requested Live job in Demo.
    const timer = setTimeout(async () => {
      try {
        const mode = await checkBridge(settings.bridgeServiceUrl, ctrl.signal)
        if (!ctrl.signal.aborted) status(mode)
      } catch {
        if (ctrl.signal.aborted) return
        toggleLive(false)
        notify(t('桥接服务不可用，已返回演示模式', 'Bridge unavailable. Returned to Demo.'))
      }
    }, 100)
    return () => {
      clearTimeout(timer)
      ctrl.abort()
    }
  }, [live, settings])
  useEffect(() => {
    if (!current) return
    const ctrl = new AbortController()
    function update(values: Partial<Job>) {
      if (ctrl.signal.aborted) return
      setJobs((prev) => prev.map((j) => (j.id === current?.id ? { ...j, ...values } : j)))
      if (values.result) replace(values.result, 0)
    }
    if (current.live && current.batchId && !current.remoteId) {
      const group = jobs.filter(j => j.batchId === current.batchId)
      void submitBatch(group, ctrl.signal).then(created => {
        if (ctrl.signal.aborted) return
        const ids = new Map(group.map((job, i) => [job.id, created[i]]))
        setJobs(prev => prev.map(job => {
          const remote = ids.get(job.id)
          return remote ? { ...job, remoteId: remote.id, simulated: remote.upstream === 'mock' } : job
        }))
      }).catch(() => {
        if (!ctrl.signal.aborted) setJobs(prev => prev.map(job =>
          job.batchId === current.batchId ? { ...job, failed: true } : job))
      })
      return () => ctrl.abort()
    }
    if (current.live) {
      void runLive(current, ctrl.signal, update).catch(() => update({ failed: true }))
      return () => ctrl.abort()
    }
    const analyze = current.kind === 'analysis',
      length = analyze ? 30 : 60,
      steps = analyze ? 3 : 6
    let ticks = 0
    const timer = setInterval(() => {
      ticks++
      const progress = Math.floor((100 * ticks) / length)
      const values: Partial<Job> = {
        progress,
        step: Math.min(steps, 1 + Math.floor(ticks / 10)),
        ffmpeg: Math.max(0, (ticks - 50) * 10),
      }
      if (ticks === length) {
        clearInterval(timer)
        if (analyze) {
          const a = current.request
          const result = sample(
            translate(document.documentElement.lang === 'en-US'),
            current.mode,
            a.video_path,
          )
          const theme = current.mode === 1 ? a.drama_title : a.video_theme
          if (theme) result[0].narration = theme + ' · ' + result[0].narration
          values.result = result
        }
      }
      update(values)
    }, 120)
    return () => {
      ctrl.abort()
      clearInterval(timer)
    }
  }, [current?.id, current?.remoteId])
  function changeView(next: View) {
    navigate(next)
    if (next === 'subtitles') setStyle(true)
    if (right.current) right.current.scrollTop = 0
  }
  function makeJob(kind: Kind, shots: Clip[], inputs: Media[], source: string, batchId?: number): Job {
    const srt = inputs.flatMap(m => m.srt ? [m.srt] : [])
    return {
      id: ++serial.current, batchId, kind, step: 1, progress: 0,
      payload: {
        ...p,
        draft_name: batchId && kind === 'draft' ? `${p.draft_name || 'Draft'}-${serial.current}` : p.draft_name,
        video_clip_json: clean(shots),
        video_origin_path: source,
        video_origin_paths: inputs.map(m => m.name),
        original_subtitle_path: srt[0],
        original_subtitle_paths: srt,
      },
      live, simulated: live && health === 'mock', request: { ...analysis, video_path: source },
      mode, base: settings.bridgeServiceUrl,
    }
  }
  function run(kind: Kind, batch?: { media: Media; clips: Clip[] }[]) {
    if (live && !enabled) {
      show('settings')
      return
    }
    if (!batch && kind !== 'analysis' && clips.some(c => !range(c.timestamp))) {
      notify(t('请先修正分镜时间码', 'Correct the shot timecodes first'))
      return
    }
    const batchId = serial.current + 1
    const added = batch
      ? batch.map(row => makeJob(kind, row.clips, [row.media], row.media.name, batchId))
      : [makeJob(kind, clips, media, analysis.video_path)]
    setJobs(prev => [...prev, ...added])
    show(null)
    changeView('queue')
  }
  function retry(job: Job) {
    // Retry the failed snapshot, not the current editor state or the whole batch.
    const next: Job = {
      ...job, id: ++serial.current, batchId: undefined, remoteId: undefined,
      step: 1, progress: 0, failed: false, ffmpeg: undefined, result: undefined, link: undefined,
    }
    setJobs(prev => [...prev.filter(j => j.id !== job.id), next])
  }
  async function dismiss(job: Job) {
    if (job.remoteId && job !== current && !job.failed && job.progress < 100) {
      try { await cancelQueued(job) } catch {
        notify(t('取消失败，请检查桥接服务。', 'Could not cancel. Check the bridge.'))
        return
      }
    }
    setJobs(prev => prev.filter(j => j.id !== job.id))
  }
  function pick(m: Media) {
    setAnalysis({ ...analysis, video_path: m.name })
    const i = clips.findIndex((c) => c.video_source === m.name)
    if (i >= 0) choose(i)
    else if (clips.length) {
      setClips(clips.map((c, i) => (i === index ? { ...c, video_source: m.name } : c)))
      choose(index)
    }
  }
  function remove(m: Media) {
    const list = media.filter((v) => v !== m)
    setMedia(list)
    if (m.name === analysis.video_path) setAnalysis({ ...analysis, video_path: list[0]?.name ?? '' })
    setClips(clips.map((c) => (c.video_source === m.name ? { ...c, video_source: list[0]?.name } : c)))
  }
  async function add(files: File[]) {
    const supported = files.filter(
      (f) => /\.(mp4|mov|webm|avi|mkv|srt)$/i.test(f.name) || f.type.startsWith('video/'),
    )
    if (!supported.length) return
    if (live && health !== 'mock') {
      if (!enabled) {
        show('settings')
        return
      }
      const body = new FormData()
      supported.forEach((f) => body.append('files', f))
      try {
        const r = await fetch(endpoint(settings.bridgeServiceUrl) + '/media/upload', { method: 'POST', body })
        if (!r.ok) throw Error('upload')
      } catch {
        notify(t('上传失败', 'Upload failed'))
        return
      }
    }
    const added = supported
      .filter((f) => !f.name.match(/\.srt$/i) && !media.some((m) => m.name === f.name))
      .map((f) => {
        const url = URL.createObjectURL(f)
        urls.current.push(url)
        return { url, name: f.name, frame: 0, meta: `${(f.size / 1048576).toFixed(1)} MB` }
      })
    const list: Media[] = [...media, ...added]
    for (const f of supported.filter((f) => /\.srt$/i.test(f.name))) {
      const base = (s: string) => s.replace(/\.[^.]+$/, '').toLowerCase()
      const i = list.findIndex((m) => base(m.name) === base(f.name)),
        j = i >= 0 ? i : list.findIndex((m) => m.name === (added[0]?.name ?? analysis.video_path))
      if (j >= 0) list[j] = { ...list[j], srt: f.name }
    }
    setMedia(list)
    if (added.length) pick(added[0])
  }
  const rail = [
    ['workspace', LayoutDashboard, t('工作台', 'Studio')],
    ['story', ListVideo, t('分镜', 'Shots')],
    ['audio', AudioLines, t('音频', 'Audio')],
    ['subtitles', Captions, t('字幕', 'Captions')],
    ['queue', ListChecks, t('任务', 'Queue')],
  ] as const
  const close = () => show(null)
  const openPresets = () => show(live && !enabled ? 'settings' : 'presets')
  const openBatch = () => show('batch')
  const openPalette = () => show('palette')
  const clearCompleted = () => setJobs(prev => prev.filter(j => j.progress !== 100 || j.failed))
  const commands: Command[] = [
    ...rail.map(([id, , label], i) => ({ label, key: String(i + 1), run: () => changeView(id) })),
    { label: t('预设库', 'Preset library'), key: 'P', run: openPresets },
    { label: t('批量任务', 'Batch jobs'), key: 'B', run: openBatch, disabled: !media.length },
    { label: t('设置', 'Settings'), key: ',', run: () => show('settings') },
    { label: t('切换至英文', 'Switch to Chinese'), run: () => switchLanguage(!en) },
    { label: t('清除已完成', 'Clear completed'), run: clearCompleted, disabled: !jobs.some(j => j.progress === 100) },
  ]
  useShortcuts(openPalette, commands)
  const audio = <Audio {...side} />,
    subs = <Subtitles {...side} expanded={style} show={setStyle} />,
    output = <ExportPanel {...side} run={run} disabled={!clips.length || !media.length} />,
    queue = <Queue jobs={jobs} t={t} remove={dismiss} retry={retry} clear={clearCompleted}
      batch={openBatch} disabled={!media.length} />
  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <svg width="31" height="31" viewBox="0 0 32 32" fill="currentColor" aria-hidden="true">
            <path d="M10 2h21L26 9H12l-2 3h15l-5 7H1l2-8zM6 22h14l3-4 7-4-2 8-7 8H1z" />
          </svg>
          <h1>{title}</h1>
        </div>
        <div className="mode">
          <Clapperboard size={16} />
          <Select
            compact
            label={t('解说模式', 'Commentary mode')}
            value={String(mode)}
            options={[
              ['0', t('影视解说', 'Movie commentary')],
              ['1', t('短剧解说', 'Short drama')],
              ['2', t('纪录片解说', 'Documentary')],
            ]}
            onChange={(v) => {
              const n = +v
              changeMode(n)
              patch({ video_aspect: n === 1 ? '9:16' : '16:9' })
              setAnalysis({ ...analysis, enable_tavily_plot_search: n === 1 })
              if (!live && JSON.stringify(clips) === JSON.stringify(sample(t, mode))) replace(sample(t, n), 0)
            }}
          />
        </div>
        <div className="tools">
          <div className="segmented" role="group" aria-label={t('运行模式', 'Operating mode')}>
            {['Demo', 'Live'].map((name, i) => (
              <button key={name} aria-pressed={live === !!i} onClick={() => toggleLive(!!i)}>
                {live === !!i && <i />}
                {name}
              </button>
            ))}
          </div>
          <div className="language" role="group" aria-label={t('界面语言', 'Interface language')}>
            <Globe2 size={15} />
            <button aria-pressed={!en} onClick={() => switchLanguage(false)}>
              中文
            </button>
            <span>/</span>
            <button aria-pressed={en} onClick={() => switchLanguage(true)}>
              EN
            </button>
          </div>
          <button className="command-trigger" aria-haspopup="dialog" title={t('快捷键与命令面板', 'Shortcuts & command palette')}
            aria-label={t('快捷键与命令面板', 'Shortcuts & command palette')} onClick={openPalette}>
            <Keyboard size={17} /><kbd>Ctrl K</kbd>
          </button>
          <button className="settings" aria-haspopup="dialog" onClick={() => show('settings')}>
            <Gear size={17} />
            {t('设置', 'Settings')}
          </button>
        </div>
      </header>
      <div className="shell">
        <nav aria-label={t('工作流程', 'Workflow')}>
          {rail.map(([id, Icon, label]) => (
            <button
              key={id}
              className={view === id ? 'chosen' : ''}
              onClick={(event) => {
                changeView(id)
                if (window.matchMedia?.('(max-width: 1000px)').matches) {
                  event.currentTarget.parentElement?.scrollIntoView({ block: 'start' })
                }
              }}
              aria-pressed={view === id}
            >
              <Icon size={21} />
              {label}
              {id === 'queue' && current && <i />}
            </button>
          ))}
          <button aria-haspopup="dialog" onClick={openPresets}>
            <Library size={21} />{t('预设库', 'Presets')}
          </button>
          <button className="about" aria-haspopup="dialog" onClick={() => show('about')}>
            <CircleHelp size={19} />
            {t('关于', 'About')}
          </button>
        </nav>
        <main className={'work ' + view}>
          <Source
            {...side}
            media={media}
            add={add}
            choose={pick}
            remove={remove}
            analysis={analysis}
            edit={setAnalysis}
            mode={mode}
            run={() => run('analysis')}
            busy={busy}
          />
          <div className="center stack">
            {live && (
              <button className="bridge" onClick={() => show('settings')}>
                {enabled ? <Check size={14} /> : <WifiOff size={14} />}
                {enabled
                  ? health === 'mock'
                    ? t('本地服务已连接 · 模拟输出', 'Local bridge connected · Simulated output')
                    : t('本地服务已连接', 'Local bridge connected')
                  : health === 'checking'
                    ? t('正在连接…', 'Connecting…')
                    : t('未连接本地服务 · 打开设置', 'Bridge offline · Open settings')}
              </button>
            )}
            <Monitor {...side} clips={clips} index={index} select={select} reset={reset} media={media} />
            <Storyboard
              t={t}
              media={media}
              clips={clips}
              index={index}
              select={choose}
              replace={replace}
              edit={(i, v) => setClips((prev) => prev.map((c, k) => (i === k ? { ...c, ...v } : c)))}
              notify={notify}
            />
          </div>
          <aside className="right stack" ref={right}>
            {view === 'queue' ? (
              <>
                {queue}
                {output}
                {audio}
                {subs}
              </>
            ) : view === 'subtitles' ? (
              <>
                {subs}
                {audio}
                {output}
                {queue}
              </>
            ) : (
              <>
                {audio}
                {subs}
                {output}
                {queue}
              </>
            )}
          </aside>
        </main>
      </div>
      <footer>
        <span>
          <Activity size={13} />{' '}
          {live
            ? enabled
              ? t('服务在线', 'Connected')
              : t('服务离线', 'Offline')
            : t('演示模式', 'Demo mode')}
        </span>
        <Credit t={t} />
        <span>v0.1.0</span>
      </footer>
      {modal === 'palette' && <CommandPalette t={t} commands={commands} close={close} />}
      {modal === 'presets' && (
        <PresetsLibrary {...side} analysis={analysis} edit={setAnalysis} close={close}
          base={live ? settings.bridgeServiceUrl : undefined} demo={demoPresets} saveDemo={saveDemo} />
      )}
      {modal === 'batch' && (
        <BatchDialog t={t} media={media} clips={clips} source={analysis.video_path} busy={busy}
          close={close} submit={run} />
      )}
      {modal === 'settings' && (
        <Settings
          t={t}
          value={{ ...settings, visionProvider: analysis.vision_llm_provider! }}
          close={close}
          save={(v) => {
            save(v)
            setAnalysis({ ...analysis, vision_llm_provider: v.visionProvider })
            close()
            notify(t('设置已保存', 'Settings saved'))
          }}
        />
      )}
      {modal === 'about' && (
        <Modal title={title} close={close} t={t}>
          <div className="modal-body editor">
            <Credit t={t} />
            <p>
              {t(
                '演示模式使用本地样片和模拟任务。Live 模式需要本地桥接服务。',
                'Demo uses offline sample shots and simulated tasks. Live requires the local bridge.',
              )}
            </p>
          </div>
        </Modal>
      )}
      {message && (
        <div className="toast" role="status">
          <Info size={16} />
          {message}
          <IconButton icon={X} label={t('关闭', 'Close')} onClick={() => notify('')} />
        </div>
      )}
    </div>
  )
}
