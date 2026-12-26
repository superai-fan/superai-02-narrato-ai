export type NarratoVideoAspect = '16:9' | '4:3' | '9:16' | '3:4' | '1:1'
export type SubtitlePosition = 'top' | 'center' | 'bottom' | 'custom'
export type AutoTranscribeBackend = 'local' | 'firered' | 'bailian'
export type VisionProvider = 'openai' | 'twelvelabs'
export type NarratoTtsEngine =
  | 'edge_tts'
  | 'indextts'
  | 'indextts_macos'
  | 'indextts2'
  | 'omnivoice'
  | 'voxcpm_05b'
  | 'voxcpm_2b'
  | 'qwen3_tts'
  | 'tencent_tts'
  | 'doubaotts'
  | 'azure_speech'
  | 'soulvoice'

export interface VideoClipItem {
  _id: number
  timestamp: string
  picture: string
  narration: string
  OST: 0 | 1 | 2
  video_source?: string
  new_timestamp?: string
}

export interface SubtitleMaskConfig {
  subtitle_mask_enabled: boolean
  subtitle_mask_landscape_x_percent: number
  subtitle_mask_landscape_y_percent: number
  subtitle_mask_landscape_width_percent: number
  subtitle_mask_landscape_height_percent: number
  subtitle_mask_landscape_blur_radius: number
  subtitle_mask_landscape_opacity_percent: number
  subtitle_mask_portrait_x_percent: number
  subtitle_mask_portrait_y_percent: number
  subtitle_mask_portrait_width_percent: number
  subtitle_mask_portrait_height_percent: number
  subtitle_mask_portrait_blur_radius: number
  subtitle_mask_portrait_opacity_percent: number
  subtitle_position_landscape_y_percent: number
  subtitle_position_portrait_y_percent: number
}

export interface VideoClipParams extends SubtitleMaskConfig {
  video_clip_json: VideoClipItem[]
  video_clip_json_path?: string
  video_origin_path: string
  video_origin_paths?: string[]
  original_subtitle_path?: string
  original_subtitle_paths?: string[]
  video_aspect: NarratoVideoAspect
  video_language: string

  voice_name: string
  voice_volume: number
  voice_rate: number
  voice_pitch: number
  tts_engine: NarratoTtsEngine | ''
  bgm_name: string
  bgm_type: 'random' | 'custom' | 'sonilo' | ''
  bgm_file?: string
  sonilo_sfx_enabled: boolean

  subtitle_enabled: boolean
  subtitle_auto_transcribe_enabled: boolean
  subtitle_auto_transcribe_backend: AutoTranscribeBackend
  font_name: string
  font_size: number
  text_fore_color: string
  text_back_color?: string | null
  stroke_color: string
  stroke_width: number
  subtitle_position: SubtitlePosition
  custom_position: number

  n_threads: number
  tts_volume: number
  original_volume: number
  bgm_volume: number
  draft_name?: string
}

export interface ScriptAnalyzeRequest {
  video_path: string
  video_theme?: string
  custom_prompt?: string
  frame_interval_input?: number
  vision_batch_size?: number
  vision_llm_provider?: VisionProvider
  enable_tavily_plot_search?: boolean
  drama_title?: string
}

export interface NarratoTaskStatus {
  task_id: string
  state: -1 | 1 | 4
  progress: number
  step_current: number
  step_total: number
  message: string
  ffmpeg_progress?: number | null
  output_video_url?: string | null
  jianying_draft_url?: string | null
  error?: string | null
}
export interface CineCriticSettingsConfig {
  bridgeServiceUrl: string
  localAsrApiUrl: string
  localFireRedAsrUrl: string
  localIndexTtsUrl: string

  visionProvider: 'openai' | 'twelvelabs'
  visionOpenaiBaseUrl: string
  visionOpenaiApiKey: string
  visionOpenaiModel: string
  twelvelabsApiKey: string
  twelvelabsModel: string

  textOpenaiBaseUrl: string
  textOpenaiApiKey: string
  textOpenaiModel: string
  textOpenaiFastModel: string

  doubaoTtsApiKey: string
  baiduTtsApiKey: string
  baiduTtsSecretKey: string
  azureSpeechKey: string
  azureSpeechRegion: string
  qwenTtsApiKey: string
  soniloApiKey: string

  tavilyApiKey: string
  bytedanceVideoBaseUrl: string
  bytedanceVideoApiKey: string
  ocrEndpointUrl: string
  ocrApiKey: string
}
