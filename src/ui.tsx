import { useEffect, useRef, type ReactNode } from 'react'
import { ChevronDown, Minus, Plus, X, type LucideIcon } from 'lucide-react'
import type { T } from './model'

export function Title({
  icon: Icon,
  children,
  actions,
}: {
  icon: LucideIcon
  children: ReactNode
  actions?: ReactNode
}) {
  return (
    <div className="panel-title">
      <Icon size={18} />
      <h2>{children}</h2>
      <div className="actions">{actions}</div>
    </div>
  )
}
export function IconButton({
  icon: Icon,
  label,
  onClick,
  active,
  disabled,
}: {
  icon: LucideIcon
  label: string
  onClick: () => void
  active?: boolean
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      className={'icon ' + (active ? 'active' : '')}
      title={label}
      aria-label={label}
      aria-pressed={active}
      onClick={onClick}
      disabled={disabled}
    >
      <Icon size={16} />
    </button>
  )
}
export function Select<V extends string>({
  label,
  value,
  options,
  onChange,
  compact = false,
}: {
  label: string
  value: V
  options: readonly (V | readonly [V, string])[]
  onChange: (value: V) => void
  compact?: boolean
}) {
  return (
    <label className={'choice ' + (compact ? 'compact' : '')}>
      {!compact && label}
      <span>
        <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value as V)}>
          {options.map((o) => {
            const [v, l] = typeof o === 'string' ? [o, o] : o
            return (
              <option key={v} value={v}>
                {l}
              </option>
            )
          })}
        </select>
        <ChevronDown size={14} />
      </span>
    </label>
  )
}
export function Switch({
  label,
  checked,
  set,
}: {
  label: string
  checked: boolean
  set: (value: boolean) => void
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      className="switch"
      onClick={() => set(!checked)}
    >
      <span>{label}</span>
      <i />
    </button>
  )
}
export function Stepper({
  label,
  value,
  set,
  min = 1,
  max = 100,
  step = 1,
  suffix = '',
}: {
  label: string
  value: number
  set: (n: number) => void
  min?: number
  max?: number
  step?: number
  suffix?: string
}) {
  const adjust = (n: number) => set(Math.min(max, Math.max(min, +n.toFixed(2))))
  return (
    <div className="stepper">
      {label}
      <div>
        <button aria-label={`${label} −`} onClick={() => adjust(value - step)}>
          <Minus size={13} />
        </button>
        <span>
          {step < 1 ? value.toFixed(1) : value}
          {suffix}
        </span>
        <button aria-label={`${label} +`} onClick={() => adjust(value + step)}>
          <Plus size={13} />
        </button>
      </div>
    </div>
  )
}
export function Slider({
  icon: Icon,
  label,
  value,
  max = 100,
  min = 0,
  step = 1,
  unit = '%',
  color = 'var(--lime)',
  set,
}: {
  icon?: LucideIcon
  label: string
  value: number
  max?: number
  min?: number
  step?: number
  unit?: string
  color?: string
  set: (n: number) => void
}) {
  return (
    <label className="slider">
      {Icon && <Icon size={15} style={{ color }} />}
      <span>{label}</span>
      <input
        aria-label={label}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => set(+e.target.value)}
        style={{
          color,
          background: `linear-gradient(to right, currentColor ${(100 * (value - min)) / (max - min || 1)}%, #353944 0)`,
        }}
      />
      <output>
        {step < 1 ? value.toFixed(1) : value}
        {unit}
      </output>
    </label>
  )
}
export function Modal({
  title,
  children,
  close,
  t,
}: {
  title: string
  children: ReactNode
  close: () => void
  t: T
}) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const origin = document.activeElement as HTMLElement | null
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const initial = ref.current?.querySelector<HTMLElement>('[data-initial-focus]')
    ;(initial ?? ref.current)?.focus()
    return () => {
      document.body.style.overflow = previousOverflow
      origin?.focus({ preventScroll: true })
    }
  }, [])
  return (
    <div
      className="curtain"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div
        tabIndex={-1}
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="modal"
        onKeyDown={(e) => {
          if (e.key === 'Escape') close()
          if (e.key === 'Tab') {
            const items = e.currentTarget.querySelectorAll<HTMLElement>(
              'input:not([hidden], :disabled), select:enabled, button:enabled, textarea:enabled, a[href]',
            )
            const first = items[0],
              last = items[items.length - 1]
            if (e.shiftKey && (document.activeElement === first || document.activeElement === ref.current)) {
              e.preventDefault()
              last.focus()
            }
            if (!e.shiftKey && document.activeElement === last) {
              e.preventDefault()
              first.focus()
            }
          }
        }}
      >
        <header>
          <h2>{title}</h2>
          <IconButton icon={X} label={t('关闭', 'Close')} onClick={close} />
        </header>
        {children}
      </div>
    </div>
  )
}
export function Credit({ t }: { t: T }) {
  return (
    <div className="credit">
      <a target="_blank" rel="noreferrer" href="https://github.com/linyqh/NarratoAI">
        {t('技术支持：', 'Powered by ')}linyqh/NarratoAI (MIT)
      </a>
      <span>{t('MIT 许可协议', 'Licensed under the MIT License')} — Copyright (c) 2024 linyq.</span>
      <span>{t('工作台与桥接层', 'UI Workbench & Bridge Layer')} © SuperAI Studio.</span>
    </div>
  )
}
