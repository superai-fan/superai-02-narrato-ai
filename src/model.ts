import type { ScriptAnalyzeRequest, VideoClipItem, VideoClipParams } from './contract'

export type T = (cn: string, en: string) => string
export const translate =
  (english: boolean): T =>
  (cn, en) =>
    english ? en : cn
export type Clip = VideoClipItem & { frame?: number }
export type Media = { name: string; url?: string; meta: string; frame: number; srt?: string }
export const sources: Media[] = [
  { name: 'Eclipse_01.mp4', meta: '4K  ·  24 fps  ·  2.36 GB', frame: 0, srt: 'Eclipse_01.srt' },
  { name: 'Eclipse_02.mp4', meta: '4K  ·  24 fps  ·  1.84 GB', frame: 1 },
]
const frames = import.meta.glob<string>('./frames/*.jpg', { eager: true, import: 'default' })
export const image = (frame = 0) => frames[`./frames/${frame % 8}.jpg`]
export const pad = (n: number) => String(n).padStart(2, '0')
export function clock(seconds: number, precise = false) {
  const ms = Math.round(seconds * 1000)
  const s = Math.floor(ms / 1000)
  const h = Math.floor(s / 3600)
  return (
    (h || precise ? pad(h) + ':' : '') +
    pad(Math.floor(s / 60) % 60) +
    ':' +
    pad(s % 60) +
    (precise ? ',' + String(ms % 1000).padStart(3, '0') : '')
  )
}
export function range(stamp: string) {
  if (!/^\d\d:[0-5]\d:[0-5]\d,\d{3}-\d\d:[0-5]\d:[0-5]\d,\d{3}$/.test(stamp)) return null
  const [start, end] = stamp.split('-').map((v) => {
    const [h, m, s, ms] = v.split(/[:,]/).map(Number)
    return h * 3600 + m * 60 + s + ms / 1000
  })
  return end > start ? { start, end, duration: end - start } : null
}
export function warning(clip: Clip, t: T) {
  const r = range(clip.timestamp)
  if (!r) return t('请检查时间码和起止顺序', 'Invalid timecode or time order')
  const count = Array.from(clip.narration.replace(/\s/g, '')).length
  return clip.OST !== 1 && count / 5 > r.duration + 0.5
    ? t('语速过快 · 超过 5 字/秒', 'Too fast · over 5 chars/s')
    : ''
}
export const initialAnalysis: ScriptAnalyzeRequest = {
  video_path: sources[0].name,
  vision_llm_provider: 'openai',
  frame_interval_input: 3,
  vision_batch_size: 8,
  enable_tavily_plot_search: false,
}
export const initialParams: Omit<VideoClipParams, 'video_clip_json'> = {
  video_origin_path: sources[0].name,
  video_language: 'zh-CN',
  video_aspect: '16:9',
  voice_name: 'zh-CN-YunjianNeural',
  voice_volume: 1,
  voice_rate: 1,
  voice_pitch: 1,
  tts_engine: 'edge_tts',
  bgm_name: 'random',
  bgm_type: 'random',
  sonilo_sfx_enabled: false,
  tts_volume: 1,
  original_volume: 1.2,
  bgm_volume: 0.3,
  subtitle_enabled: true,
  subtitle_auto_transcribe_enabled: false,
  subtitle_auto_transcribe_backend: 'local',
  font_name: 'SimHei',
  font_size: 36,
  text_fore_color: '#ffffff',
  stroke_color: '#000000',
  stroke_width: 1.5,
  subtitle_position: 'bottom',
  custom_position: 70,
  n_threads: 16,
  subtitle_mask_enabled: false,
  subtitle_mask_landscape_x_percent: 10,
  subtitle_mask_landscape_y_percent: 78,
  subtitle_mask_landscape_width_percent: 80,
  subtitle_mask_landscape_height_percent: 14,
  subtitle_mask_landscape_blur_radius: 18,
  subtitle_mask_landscape_opacity_percent: 82,
  subtitle_mask_portrait_x_percent: 8,
  subtitle_mask_portrait_y_percent: 79,
  subtitle_mask_portrait_width_percent: 84,
  subtitle_mask_portrait_height_percent: 16,
  subtitle_mask_portrait_blur_radius: 26,
  subtitle_mask_portrait_opacity_percent: 84,
  subtitle_position_landscape_y_percent: 85,
  subtitle_position_portrait_y_percent: 82,
  draft_name: 'Eclipse',
}
export type Params = typeof initialParams
export type Patch = (patch: Partial<Params>) => void
export const maskKey = (p: Params) => (['9:16', '3:4'].includes(p.video_aspect) ? 'portrait' : 'landscape')
export function maskFields(p: Params) {
  const k = maskKey(p)
  return {
    x: `subtitle_mask_${k}_x_percent`,
    y: `subtitle_mask_${k}_y_percent`,
    width: `subtitle_mask_${k}_width_percent`,
    height: `subtitle_mask_${k}_height_percent`,
    blur: `subtitle_mask_${k}_blur_radius`,
    opacity: `subtitle_mask_${k}_opacity_percent`,
  } as const
}
export function sample(t: T, mode = 0, source?: string): Clip[] {
  const scenes = [
    [
      t('宇航员站在异星的山脊上', 'Explorer on an alien ridge'),
      [
        t('这是人类第一次，踏上这颗陌生的星球。', 'Our first steps on an alien world.'),
        t('他醒来时，地球已经消失了。', 'He woke to find Earth gone.'),
        t('这颗行星的一天，长达七个地球年。', 'One day here lasts seven Earth years.'),
      ][mode],
    ],
    [t('飞船掠过冰原，传来无线电杂音', 'A ship crosses the ice. Radio static.'), ''],
    [
      t('镜头推近宇航员的头盔', 'Close-up of the explorer'),
      t('头盔里，只剩下他一个人的呼吸声。', 'Only his breathing breaks the silence.'),
    ],
    [
      t('远处的飞船开始转向', 'The distant vessel turns'),
      t('一道信号，打破了十七年的沉寂。', 'A signal breaks seventeen years of silence.'),
    ],
    [
      t('巨大的卫星在地平线上升起', 'A moon rises over the horizon'),
      t('信号来自山脊的另一侧。', 'It comes from beyond the ridge.'),
    ],
    [t('引擎轰鸣，飞船低空飞行', 'Engine roar during a low flyby'), ''],
    [
      t('冰蓝色山谷的全景', 'Wide shot of a glacial valley'),
      t('那片蓝色的峡谷里，藏着一座城市。', 'A city lies hidden in the blue valley.'),
    ],
    [
      t('背影消失在暮光里', 'Silhouette in the fading light'),
      t('而故事，才刚刚开始。', 'And our story has only just begun.'),
    ],
  ]
  const times = [0, 8, 14, 24, 36, 45, 51, 63, 72]
  return scenes.map(([picture, narration], i) => ({
    _id: i + 1,
    frame: i,
    video_source: source ?? sources[+(i >= 4)].name,
    picture,
    narration,
    OST: !narration ? 1 : i === 2 || i === 6 ? 2 : 0,
    timestamp: `${clock(times[i], true)}-${clock(times[i + 1], true)}`,
  }))
}
export { parseClips } from './api/clips'
export const clean = (clips: Clip[]) =>
  clips.map(({ frame: _, ...c }, i) => ({ ...c, _id: i + 1, narration: c.OST === 1 ? '' : c.narration }))
export function download(name: string, value: unknown) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' }))
  a.download = name + '.json'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
export type Kind = 'analysis' | 'render' | 'draft'
export type Job = {
  id: number
  kind: Kind
  progress: number
  step: number
  ffmpeg?: number
  batchId?: number
  remoteId?: string
  failed?: boolean
  live?: boolean
  simulated?: boolean
  link?: string
  payload: VideoClipParams
  request: ScriptAnalyzeRequest
  result?: Clip[]
  mode: number
  base: string
}
export const stages = (kind: Kind, t: T) =>
  kind === 'analysis'
    ? [
        t('提取关键帧', 'Extract frames'),
        t('分析画面', 'Analyze frames'),
        t('生成解说脚本', 'Write commentary'),
      ]
    : [
        t('加载剪辑脚本', 'Load Script'),
        t('生成 TTS 配音', 'Synthesize Narration'),
        t('按脚本裁剪视频片段', 'Clip Video Segments'),
        t('合并配音和字幕', 'Merge Voiceover & Subtitles'),
        t('合并视频片段', 'Concatenate Clips'),
        kind === 'draft' ? t('打包剪映草稿', 'Package draft') : t('合成最终视频', 'Final Render'),
      ]
export { endpoint, runLive } from './api'
