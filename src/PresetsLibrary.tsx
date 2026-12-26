import { useEffect, useRef, useState } from 'react'
import { Download, Trash2, Upload } from 'lucide-react'
import { endpoint } from './api'
import type { Preset } from './api/types'
import type { ScriptAnalyzeRequest } from './contract'
import { download, type Params, type Patch, type T } from './model'
import { capture, parsePreset, resolvePreset, type PortablePreset } from './presets'
import { IconButton, Modal } from './ui'

type Props = {
  t: T; p: Params; analysis: ScriptAnalyzeRequest; patch: Patch
  edit: (value: ScriptAnalyzeRequest) => void; close: () => void
  base?: string; demo: Preset[]; saveDemo: (items: Preset[]) => void
}

function fromBridge(item: Preset): Preset {
  if (!item?.id || typeof item.id !== 'string') throw Error('Invalid preset ID')
  return { ...parsePreset(item), id: item.id }
}

export default function PresetsLibrary({ t, p, analysis, patch, edit, close, base, demo, saveDemo }: Props) {
  const url = base === undefined ? '' : endpoint(base) + '/presets'
  const [items, setItems] = useState<Preset[]>(url ? [] : demo)
  const [busy, setBusy] = useState(!!url)
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const file = useRef<HTMLInputElement>(null)
  const invalid = t('预设无效，请检查 JSON 格式与参数范围。', 'Invalid preset. Check the JSON format and parameter ranges.')
  const unavailable = t('无法访问预设库，请检查桥接服务。', 'Cannot access presets. Check the bridge.')
  useEffect(() => {
    if (!url) return
    const ctrl = new AbortController()
    async function load() {
      try {
        const response = await fetch(url, { signal: ctrl.signal })
        if (!response.ok) throw Error('GET')
        const rows: Preset[] = await response.json()
        const accepted: Preset[] = []
        for (const row of rows) {
          try { accepted.push(fromBridge(row)) } catch { setError(invalid) }
        }
        setItems(accepted)
      } catch {
        if (!ctrl.signal.aborted) setError(unavailable)
      } finally {
        if (!ctrl.signal.aborted) setBusy(false)
      }
    }
    void load()
    return () => ctrl.abort()
  }, [url])

  function update(next: Preset[]) {
    setItems(next)
    if (!url) saveDemo(next)
  }
  async function save(input?: File) {
    setBusy(true)
    setError('')
    let preset: PortablePreset
    try {
      if (input && input.size > 65536) throw Error('Size')
      preset = input ? parsePreset(JSON.parse(await input.text())) : capture(name, p, analysis)
      resolvePreset(p, preset)
    } catch {
      setError(invalid)
      setBusy(false)
      return
    }
    try {
      if (url) {
        const response = await fetch(url, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(preset),
        })
        if (!response.ok) throw Error('POST')
        update([...items, fromBridge(await response.json())])
      } else update([...items, { ...preset, id: crypto.randomUUID() }])
      if (!input) setName('')
    } catch { setError(unavailable) } finally { setBusy(false) }
  }
  async function remove(id: string) {
    setBusy(true)
    setError('')
    try {
      if (url && !(await fetch(url + '/' + encodeURIComponent(id), { method: 'DELETE' })).ok)
        throw Error('DELETE')
      update(items.filter(item => item.id !== id))
    } catch { setError(unavailable) } finally { setBusy(false) }
  }
  function apply(item: Preset) {
    try {
      const changes = resolvePreset(p, item)
      patch(changes.patch)
      edit({ ...analysis, ...changes.analysis })
      close()
    } catch { setError(invalid) }
  }
  return (
    <Modal t={t} title={t('预设库', 'Preset library')} close={close}>
      <div className="modal-body editor">
        <p className="tool-note">{url ? t('Live · 保存在本地桥接服务', 'Live · Saved on the local bridge')
          : t('Demo · 仅本次会话有效，导出 JSON 可长期保存。', 'Demo · Session only. Export JSON to keep your presets.')}</p>
        <form className="tool-row" onSubmit={event => { event.preventDefault(); if (!busy && name.trim()) void save() }}>
          <input data-initial-focus maxLength={80} value={name} onChange={e => setName(e.target.value)}
            placeholder={t('预设名称', 'Preset name')} aria-label={t('预设名称', 'Preset name')} />
          <button className="primary" disabled={busy || !name.trim()}>{t('保存当前参数', 'Save current')}</button>
        </form>
        {error && <p className="warn" role="alert">{error}</p>}
        {items.map(item => (
          <div className="tool-row preset-row" key={item.id}>
            <span>{item.name}</span>
            <button className="outline" onClick={() => apply(item)}>{t('应用', 'Apply')}</button>
            <IconButton label={t('导出预设 JSON', 'Export preset JSON')} icon={Download}
              onClick={() => download('preset-' + item.name.replace(/[^\p{L}\p{N}_-]/gu, '_'), parsePreset(item))} />
            <IconButton label={t('删除预设', 'Delete preset')} icon={Trash2} disabled={busy} onClick={() => void remove(item.id)} />
          </div>
        ))}
        <input type="file" accept=".json,application/json" hidden ref={file} aria-label={t('预设文件', 'Preset file')}
          onChange={event => {
            const input = event.target.files?.[0]
            event.target.value = ''
            if (input) void save(input)
          }} />
        <button className="outline" disabled={busy} onClick={() => file.current?.click()}>
          <Upload size={15} />{t('导入预设 JSON', 'Import preset JSON')}
        </button>
      </div>
    </Modal>
  )
}
