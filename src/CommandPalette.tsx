import { useEffect, useState } from 'react'
import type { T } from './model'
import { Modal } from './ui'

export type Command = { label: string; key?: string; run: () => void; disabled?: boolean }
export function useShortcuts(open: () => void, commands: Command[]) {
  useEffect(() => {
    function handle(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing || event.repeat || event.altKey ||
          document.querySelector('[role="dialog"]')) return
      const key = event.key.toLowerCase()
      const modifier = event.ctrlKey || event.metaKey
      const target = event.target
      if (target instanceof HTMLElement && (target.isContentEditable || target.closest('input, select, textarea, [contenteditable]'))) return
      if ((modifier && key === 'k' && !event.shiftKey) || (!modifier && key === '?')) {
        event.preventDefault()
        open()
      } else if (!modifier && !event.shiftKey) {
        const command = commands.find(c => c.key?.toLowerCase() === key && !c.disabled)
        if (command) {
          event.preventDefault()
          command.run()
        }
      }
    }
    window.addEventListener('keydown', handle)
    return () => window.removeEventListener('keydown', handle)
  }, [open, commands])
}

export default function CommandPalette({ t, commands, close }: { t: T; commands: Command[]; close: () => void }) {
  const [query, setQuery] = useState('')
  const [index, select] = useState(0)
  const results = commands.filter(c => !c.disabled && c.label.toLowerCase().includes(query.toLowerCase().trim()))
  function execute(command: Command) {
    close()
    command.run()
  }
  return (
    <Modal t={t} title={t('快捷键与命令面板', 'Shortcuts & command palette')} close={close}>
      <div className="modal-body editor palette">
        <input data-initial-focus value={query} aria-label={t('搜索命令', 'Search commands')}
          placeholder={t('搜索命令…', 'Search commands…')}
          onChange={e => { setQuery(e.target.value); select(0) }}
          onKeyDown={e => {
            if (!results.length || e.nativeEvent.isComposing) return
            if (e.key === 'Enter') execute(results[index] ?? results[0])
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault()
              const next = (index + (e.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length
              select(next)
              e.currentTarget.parentElement?.querySelectorAll('button')[next]?.scrollIntoView?.({ block: 'nearest' })
            }
          }} />
        <p className="tool-note">Ctrl/⌘ + K · ? {t('打开', 'Open')}　↑ ↓ {t('选择', 'Select')}　Enter {t('执行', 'Run')}　Esc {t('关闭', 'Close')}</p>
        {!results.length && <p>{t('没有匹配命令', 'No matching commands')}</p>}
        {results.map((command, i) => (
          <button key={command.label} aria-current={index === i} onClick={() => execute(command)}>
            {command.label}{command.key && <kbd>{command.key}</kbd>}
          </button>
        ))}
      </div>
    </Modal>
  )
}
