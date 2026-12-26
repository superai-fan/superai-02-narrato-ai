import { useState } from 'react'
import {
  AudioLines,
  Captions,
  ChevronDown,
  ChevronsUpDown,
  Clapperboard,
  Download,
  Film,
  Mic,
  Music,
  Settings2,
  SlidersHorizontal,
  Volume2,
} from 'lucide-react'
import { maskFields, maskKey, type Kind, type Params, type Patch, type T } from './model'
import { IconButton, Select, Slider, Stepper, Switch, Title } from './ui'

export type MixerProps = { t: T; p: Params; patch: Patch }
export const engines = [
  'edge_tts',
  'indextts',
  'indextts_macos',
  'indextts2',
  'omnivoice',
  'voxcpm_05b',
  'voxcpm_2b',
  'qwen3_tts',
  'tencent_tts',
  'doubaotts',
  'azure_speech',
  'soulvoice',
] as const
export function Audio({ t, p, patch }: MixerProps) {
  const [more, show] = useState(false)
  return (
    <section id="audio">
      <Title
        icon={SlidersHorizontal}
        actions={
          <IconButton
            icon={Settings2}
            label={t('高级音频参数', 'Advanced audio')}
            active={more}
            onClick={() => show(!more)}
          />
        }
      >
        {t('音频混合', 'Audio mixer')}
      </Title>
      <div className="panel-body">
        <div className="pair">
          <Select
            label={t('配音引擎', 'TTS engine')}
            value={p.tts_engine}
            options={engines.map((k) => [k, k === 'edge_tts' ? 'Edge TTS' : k] as const)}
            onChange={(v) => patch({ tts_engine: v })}
          />
          <Select
            label={t('音色', 'Voice')}
            value={p.voice_name}
            options={[
              ['zh-CN-YunjianNeural', t('云健 · 男声', 'Yunjian')],
              ['zh-CN-XiaoxiaoNeural', t('晓晓 · 女声', 'Xiaoxiao')],
              ['en-US-GuyNeural', 'Guy'],
              ['en-US-JennyNeural', 'Jenny'],
              ['reference', t('参考音频', 'Reference')],
            ]}
            onChange={(v) => patch({ voice_name: v })}
          />
        </div>
        {p.voice_name === 'reference' && (
          <label>
            {t('参考音频', 'Reference audio')}
            <input type="file" accept="audio/*" />
          </label>
        )}
        <div className="channels">
          <Slider
            icon={Mic}
            label={t('解说', 'Voice')}
            value={p.tts_volume}
            max={2}
            step={0.1}
            unit=""
            set={(v) => patch({ tts_volume: v })}
          />
          <Slider
            icon={Volume2}
            label={t('原声', 'Original')}
            color="var(--cyan)"
            value={p.original_volume}
            max={2}
            step={0.1}
            unit=""
            set={(v) => patch({ original_volume: v })}
          />
          <Slider
            icon={Music}
            label={t('背景音乐', 'Music')}
            color="#b199ff"
            value={p.bgm_volume}
            max={2}
            step={0.1}
            unit=""
            set={(v) => patch({ bgm_volume: v })}
          />
        </div>
        {more && (
          <div className="pair">
            <Stepper
              label={t('语速', 'Voice rate')}
              min={0.5}
              max={2}
              step={0.1}
              value={p.voice_rate}
              suffix="×"
              set={(v) => patch({ voice_rate: v })}
            />
            <Stepper
              label={t('音调', 'Pitch')}
              min={0.5}
              max={2}
              step={0.1}
              value={p.voice_pitch}
              suffix="×"
              set={(v) => patch({ voice_pitch: v })}
            />
          </div>
        )}
        <div className="inline-setting">
          <span>{t('配乐来源', 'BGM source')}</span>
          <Select
            compact
            label={t('配乐来源', 'BGM source')}
            options={
              [
                ['random', t('随机音乐', 'Random')],
                ['custom', t('自定义', 'Custom')],
                ['sonilo', 'Sonilo'],
              ] as const
            }
            value={p.bgm_type}
            onChange={(v) => patch({ bgm_type: v, bgm_name: v, bgm_file: undefined })}
          />
        </div>
        {p.bgm_type === 'custom' && (
          <input
            aria-label={t('背景音乐文件', 'Music file')}
            type="file"
            accept="audio/*"
            onChange={(e) => patch({ bgm_file: e.target.files?.[0]?.name })}
          />
        )}
        <Switch
          label={t('Sonilo AI 音效', 'Sonilo AI SFX')}
          checked={p.sonilo_sfx_enabled}
          set={(v) => patch({ sonilo_sfx_enabled: v })}
        />
      </div>
    </section>
  )
}
export function Subtitles({
  t,
  p,
  patch,
  expanded,
  show,
}: MixerProps & { expanded: boolean; show: (v: boolean) => void }) {
  const m = maskFields(p)
  return (
    <section id="subtitles">
      <Title
        icon={Captions}
        actions={
          <IconButton
            icon={ChevronDown}
            label={t('字幕样式', 'Subtitle style')}
            active={expanded}
            onClick={() => show(!expanded)}
          />
        }
      >
        {t('字幕与遮罩', 'Subtitles & mask')}
      </Title>
      <div className="panel-body">
        <Switch
          label={t('显示解说字幕', 'Commentary subtitles')}
          checked={p.subtitle_enabled}
          set={(v) => patch({ subtitle_enabled: v })}
        />
        {expanded && (
          <>
            <div className="pair">
              <Select
                label={t('字幕位置', 'Position')}
                value={p.subtitle_position}
                onChange={(v) => patch({ subtitle_position: v })}
                options={
                  [
                    ['top', t('顶部', 'Top')],
                    ['center', t('居中', 'Center')],
                    ['bottom', t('底部', 'Bottom')],
                    ['custom', t('自定义', 'Custom')],
                  ] as const
                }
              />
              <label>
                {t('字体颜色', 'Text color')}
                <input
                  type="color"
                  value={p.text_fore_color}
                  onChange={(e) => patch({ text_fore_color: e.target.value })}
                />
              </label>
            </div>
            {p.subtitle_position === 'custom' && (
              <Slider
                label={t('纵向位置', 'Vertical')}
                value={p.custom_position}
                set={(v) => patch({ custom_position: v })}
              />
            )}
            <Slider
              label={t('字号', 'Font size')}
              min={18}
              max={72}
              value={p.font_size}
              unit="px"
              set={(v) => patch({ font_size: v })}
            />
          </>
        )}
        <Switch
          label={t('原字幕模糊遮罩', 'Blur original subtitles')}
          checked={p.subtitle_mask_enabled}
          set={(v) => patch({ subtitle_mask_enabled: v })}
        />
        {p.subtitle_mask_enabled && (
          <div className="channels">
            <p className="text-telemetry">
              {maskKey(p) === 'portrait' ? t('竖屏', 'Portrait') : t('横屏', 'Landscape')} ·{' '}
              {t('拖动预览中的遮罩', 'Drag mask in preview')}
            </p>
            {(['x', 'y', 'width', 'height', 'blur', 'opacity'] as const).map((field, i) => (
              <Slider
                key={field}
                label={
                  [
                    'X',
                    'Y',
                    t('宽度', 'Width'),
                    t('高度', 'Height'),
                    t('模糊', 'Blur'),
                    t('不透明度', 'Opacity'),
                  ][i]
                }
                value={p[m[field]]}
                min={i === 2 || i === 3 ? 1 : 0}
                max={[100 - p[m.width], 100 - p[m.height], 100 - p[m.x], 100 - p[m.y], 50, 100][i]}
                unit={i === 4 ? 'px' : '%'}
                set={(v) => patch({ [m[field]]: v })}
              />
            ))}
          </div>
        )}
      </div>
    </section>
  )
}
export function ExportPanel({
  t,
  p,
  patch,
  run,
  disabled,
}: MixerProps & { run: (kind: Kind) => void; disabled: boolean }) {
  const [open, set] = useState(false)
  return (
    <section id="export">
      <Title
        icon={Download}
        actions={
          <IconButton
            icon={ChevronsUpDown}
            label={t('导出参数', 'Export parameters')}
            active={open}
            onClick={() => set(!open)}
          />
        }
      >
        {t('合成与导出', 'Render & export')}
      </Title>
      <div className="panel-body">
        {open && (
          <>
            <label>
              {t('草稿名称', 'Draft name')}
              <input value={p.draft_name} onChange={(e) => patch({ draft_name: e.target.value })} />
            </label>
            <Stepper
              label={t('渲染线程', 'Render threads')}
              value={p.n_threads}
              set={(v) => patch({ n_threads: v })}
              max={64}
            />
          </>
        )}
        <button className="primary" onClick={() => run('render')} disabled={disabled}>
          <Film size={16} />
          {t('合成成片 MP4', 'Render MP4')}
        </button>
        <button className="draft" onClick={() => run('draft')} disabled={disabled}>
          <Clapperboard size={16} />
          {t('导出剪映草稿', 'Export Jianying draft')}
        </button>
      </div>
    </section>
  )
}
export { AudioLines }
