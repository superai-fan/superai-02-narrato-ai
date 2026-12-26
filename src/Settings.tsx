import { useState } from 'react'
import { ShieldCheck } from 'lucide-react'
import type { CineCriticSettingsConfig } from './contract'
import type { T } from './model'
import { Modal, Select } from './ui'

type Field = Exclude<keyof CineCriticSettingsConfig, 'visionProvider'>
const groups = (t: T): [string, [Field, string, string?][]][] => [
  [
    t('本地服务', 'Local services'),
    [
      [
        'bridgeServiceUrl',
        t('本地上游 URL', 'Local Upstream URL'),
        t('留空使用 http://127.0.0.1:8787', 'Default: http://127.0.0.1:8787'),
      ],
      ['localAsrApiUrl', 'FunASR URL'],
      ['localFireRedAsrUrl', 'FireRed ASR URL'],
      ['localIndexTtsUrl', 'IndexTTS URL'],
    ],
  ],
  [
    t('视觉模型 · 兼容 OpenAI', 'Vision · OpenAI-compatible'),
    [
      ['visionOpenaiBaseUrl', 'OpenAI Base URL', 'https://api.openai.com/v1'],
      ['visionOpenaiApiKey', 'OpenAI API Key'],
      ['visionOpenaiModel', t('视觉模型', 'Vision model'), 'gpt-4o-mini / Qwen2.5-VL'],
      ['twelvelabsApiKey', 'TwelveLabs API Key'],
      ['twelvelabsModel', t('TwelveLabs 模型', 'TwelveLabs model'), 'pegasus1.5'],
    ],
  ],
  [
    t('解说文案 · 兼容 OpenAI', 'Commentary · OpenAI-compatible'),
    [
      ['textOpenaiBaseUrl', t('文本服务 URL', 'Text Base URL')],
      ['textOpenaiApiKey', t('文本 API Key', 'Text API Key')],
      ['textOpenaiModel', t('推理模型', 'Reasoning model')],
      ['textOpenaiFastModel', t('字幕校准模型', 'Calibration model')],
    ],
  ],
  [
    t('语音合成与音频', 'Speech & audio'),
    [
      ['baiduTtsApiKey', t('百度 TTS API Key', 'Baidu TTS API Key')],
      ['baiduTtsSecretKey', t('百度 TTS Secret Key', 'Baidu TTS Secret Key')],
      ['doubaoTtsApiKey', t('豆包 TTS API Key', 'Doubao TTS API Key')],
      ['azureSpeechKey', 'Azure Speech Key'],
      ['azureSpeechRegion', t('Azure 区域', 'Azure region')],
      ['qwenTtsApiKey', 'Qwen TTS API Key'],
      ['soniloApiKey', 'Sonilo API Key'],
    ],
  ],
  [
    t('视频、识别与搜索', 'Video, OCR & search'),
    [
      ['bytedanceVideoBaseUrl', t('字节跳动视频服务 URL', 'ByteDance Video Base URL')],
      ['bytedanceVideoApiKey', t('字节跳动视频 API Key', 'ByteDance Video API Key')],
      ['ocrEndpointUrl', 'OCR URL'],
      ['ocrApiKey', 'OCR API Key'],
      ['tavilyApiKey', 'Tavily API Key'],
    ],
  ],
]
export const defaults: CineCriticSettingsConfig = {
  visionProvider: 'openai',
  ...(Object.fromEntries(groups((cn) => cn).flatMap(([, items]) => items.map(([k]) => [k, '']))) as Record<
    Field,
    string
  >),
}
export default function Settings({
  t,
  value,
  save,
  close,
}: {
  t: T
  value: CineCriticSettingsConfig
  save: (v: CineCriticSettingsConfig) => void
  close: () => void
}) {
  const [draft, set] = useState(value)
  return (
    <Modal t={t} title={t('设置', 'Settings')} close={close}>
      <form
        autoComplete="off"
        onSubmit={(e) => {
          e.preventDefault()
          save(draft)
        }}
      >
        <div className="modal-body">
          <p className="note">
            <ShieldCheck size={16} />
            {t(
              '仅在本次会话中保存。演示模式不联网，不需要密钥。',
              'Session only. Demo mode is offline and requires no keys.',
            )}
          </p>
          {groups(t).map(([group, fields], i) => (
            <fieldset key={group}>
              <legend>{group}</legend>
              <div className="pair">
                {i === 1 && (
                  <Select
                    label={t('视觉提供商', 'Vision provider')}
                    options={['openai', 'twelvelabs'] as const}
                    value={draft.visionProvider}
                    onChange={(visionProvider) => set({ ...draft, visionProvider })}
                  />
                )}
                {fields.map(([key, label, placeholder]) => (
                  <label key={key}>
                    {label}
                    <input
                      name={key}
                      autoComplete="off"
                      type={key.endsWith('Key') ? 'password' : key.endsWith('Url') ? 'url' : 'text'}
                      placeholder={placeholder || t('请输入', 'Enter ') + label}
                      value={draft[key]}
                      onChange={(e) => set({ ...draft, [key]: e.target.value })}
                    />
                  </label>
                ))}
              </div>
            </fieldset>
          ))}
        </div>
        <div className="modal-actions">
          <button className="outline" type="button" onClick={close}>
            {t('取消', 'Cancel')}
          </button>
          <button className="primary" type="submit">
            {t('保存设置', 'Save settings')}
          </button>
        </div>
      </form>
    </Modal>
  )
}
