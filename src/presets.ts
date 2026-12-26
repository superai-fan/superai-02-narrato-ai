import type { Preset } from './api/types'
import type { Params } from './model'
import type { ScriptAnalyzeRequest } from './contract'
import { engines } from './Mixer'

export type PortablePreset = Pick<Preset, 'name' | 'params'>
const between = (min: number, max: number) => (v: unknown) =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max
const oneOf = (...options: string[]) => (v: unknown) => typeof v === 'string' && options.includes(v)
const flag = (v: unknown) => typeof v === 'boolean'
const volume = between(0, 2)
const percent = between(0, 100)
const size = between(1, 100)
const count = (v: unknown) => size(v) && Number.isInteger(v)
const analysisFields = {
  vision_llm_provider: oneOf('openai', 'twelvelabs'),
  frame_interval_input: count,
  vision_batch_size: count,
  enable_tavily_plot_search: flag,
}
// Only portable controls. No Settings, arbitrary text, source paths or storyboard data.
const rules = {
  ...analysisFields,
  video_aspect: oneOf('9:16', '16:9', '4:3', '3:4', '1:1'),
  video_language: oneOf('zh-CN', 'en-US'),
  tts_engine: oneOf(...engines),
  voice_name: oneOf('zh-CN-YunjianNeural', 'zh-CN-XiaoxiaoNeural', 'en-US-GuyNeural', 'en-US-JennyNeural', 'reference'),
  voice_rate: between(0.5, 2), voice_pitch: between(0.5, 2),
  voice_volume: volume, tts_volume: volume, original_volume: volume, bgm_volume: volume,
  bgm_type: oneOf('random', 'custom', 'sonilo'), sonilo_sfx_enabled: flag,
  subtitle_enabled: flag, subtitle_auto_transcribe_enabled: flag,
  subtitle_auto_transcribe_backend: oneOf('local', 'firered', 'bailian'),
  subtitle_position: oneOf('top', 'center', 'bottom', 'custom'), custom_position: percent,
  text_fore_color: (v: unknown) => typeof v === 'string' && /^#[\da-f]{6}$/i.test(v),
  font_size: between(18, 72), n_threads: (v: unknown) => count(v) && Number(v) <= 64,
  subtitle_mask_enabled: flag,
  subtitle_mask_landscape_x_percent: percent, subtitle_mask_landscape_y_percent: percent,
  subtitle_mask_landscape_width_percent: size, subtitle_mask_landscape_height_percent: size,
  subtitle_mask_landscape_blur_radius: between(0, 50), subtitle_mask_landscape_opacity_percent: percent,
  subtitle_mask_portrait_x_percent: percent, subtitle_mask_portrait_y_percent: percent,
  subtitle_mask_portrait_width_percent: size, subtitle_mask_portrait_height_percent: size,
  subtitle_mask_portrait_blur_radius: between(0, 50), subtitle_mask_portrait_opacity_percent: percent,
} satisfies Partial<Record<keyof Preset['params'], (v: unknown) => boolean>>

function record(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v)
}
export function parsePreset(value: unknown): PortablePreset {
  if (!record(value) || Object.keys(value).some(k => !['name', 'params', 'id'].includes(k)) ||
      typeof value.name !== 'string' || !value.name.trim() || value.name.length > 80 ||
      !record(value.params) || !Object.keys(value.params).length) throw Error('Invalid preset')
  for (const [k, v] of Object.entries(value.params)) {
    if (!Object.hasOwn(rules, k) || !rules[k as keyof typeof rules](v)) throw Error('Invalid parameter')
  }
  return { name: value.name.trim(), params: { ...value.params } }
}

export function capture(name: string, p: Params, analysis: ScriptAnalyzeRequest) {
  const values = { ...p, ...analysis }
  const params = Object.fromEntries(Object.entries(values).filter(([k]) => Object.hasOwn(rules, k)))
  return parsePreset({ name, params })
}

export function resolvePreset(p: Params, preset: PortablePreset) {
  const { params } = parsePreset(preset)
  const analysis: Partial<ScriptAnalyzeRequest> = {}, patch: Partial<Params> = {}
  for (const [key, value] of Object.entries(params)) {
    Object.assign(Object.hasOwn(analysisFields, key) ? analysis : patch, { [key]: value })
  }
  if (patch.bgm_type) {
    patch.bgm_name = patch.bgm_type
    if (patch.bgm_type !== p.bgm_type) patch.bgm_file = undefined
  }
  const next = { ...p, ...patch }
  for (const axis of ['portrait', 'landscape'] as const) {
    if (next[`subtitle_mask_${axis}_x_percent`] + next[`subtitle_mask_${axis}_width_percent`] > 100 ||
        next[`subtitle_mask_${axis}_y_percent`] + next[`subtitle_mask_${axis}_height_percent`] > 100)
      throw Error('Mask exceeds frame')
  }
  return { analysis, patch }
}
