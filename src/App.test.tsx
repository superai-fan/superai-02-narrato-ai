import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { defaults } from './Settings'
import { initialParams, initialAnalysis, range, runLive, sample, translate, warning } from './model'

const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
const change = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('FilmNarrator workbench', () => {
  it('switches 中文 / EN, translates the sample and remembers the language', () => {
    render(<App />)
    click('EN')
    expect(screen.getByText('SuperAI FilmNarrator Studio')).toBeTruthy()
    expect(screen.getByLabelText<HTMLInputElement>('Narration 01').value).toBe(
      'Our first steps on an alien world.',
    )
    expect(localStorage.getItem('language')).toBe('en-US')
    cleanup()
    render(<App />)
    click('中文')
    expect(screen.getByText('SuperAI 影评剪辑师')).toBeTruthy()
  })
  it('switches workflow views and commentary modes', () => {
    render(<App />)
    click('分镜')
    expect(document.querySelector('.work.story')).toBeTruthy()
    click('字幕')
    expect(screen.getByLabelText('字幕位置')).toBeTruthy()
    change('解说模式', '1')
    expect(screen.getByLabelText<HTMLSelectElement>('画幅比例').value).toBe('9:16')
    expect(screen.getByLabelText('短剧名称')).toBeTruthy()
    click('工作台')
    expect(document.querySelector('.work.workspace')).toBeTruthy()
  })
  it('runs an offline six-stage demo, reports FFmpeg and exposes the output', () => {
    vi.useFakeTimers()
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    render(<App />)
    click('合成成片 MP4')
    expect(screen.getByText('加载剪辑脚本')).toBeTruthy()
    act(() => vi.advanceTimersByTime(6600))
    expect(screen.getByText(/FFmpeg 50%/)).toBeTruthy()
    act(() => vi.advanceTimersByTime(600))
    expect(screen.queryByRole('progressbar')).toBeNull()
    click('已完成 · 查看输出')
    expect(screen.getByText('导出 JSON')).toBeTruthy()
    expect(fetch).not.toHaveBeenCalled()
  })
  it('closes Settings on Escape from a field and restores keyboard focus', () => {
    render(<App />)
    const trigger = screen.getByRole('button', { name: '设置' })
    trigger.focus()
    fireEvent.click(trigger)
    const field = within(screen.getByRole('dialog', { name: '设置' })).getByLabelText('OpenAI API Key')
    field.focus()
    fireEvent.keyDown(field, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(trigger)
  })
  it('saves settings without populating credentials or URLs', () => {
    render(<App />)
    click('设置')
    const inputs = screen.getByRole('dialog').querySelectorAll('input')
    expect(inputs.length).toBe(Object.keys(defaults).length - 1)
    inputs.forEach((input) => {
      expect(input.value).toBe('')
      expect(input.placeholder).toBeTruthy()
    })
    click('保存设置')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByText('设置已保存')).toBeTruthy()
  })
  it('adds, edits, reorders, toggles and removes storyboard shots', () => {
    render(<App />)
    click('添加分镜')
    change('解说词', '示例文本')
    click('完成')
    expect(screen.getAllByRole('article')).toHaveLength(9)
    const row = screen.getAllByRole('article')[8]
    fireEvent.click(within(row).getByRole('button', { name: '上移' }))
    expect(screen.getByLabelText<HTMLInputElement>('解说词 08').value).toBe('示例文本')
    fireEvent.click(within(row).getByText('AI 解说'))
    expect(within(row).getByText('原声')).toBeTruthy()
    fireEvent.click(within(row).getByRole('button', { name: '删除' }))
    expect(screen.getAllByRole('article')).toHaveLength(8)
  })
  it('keeps separate landscape and portrait mask geometry', () => {
    render(<App />)
    click('切换遮罩')
    change('X', '15')
    expect(screen.getByTestId('mask').style.left).toBe('15%')
    change('画幅比例', '9:16')
    expect(screen.getByTestId('mask').style.left).toBe('8%')
    change('画幅比例', '16:9')
    expect(screen.getByTestId('mask').style.left).toBe('15%')
  })
  it('validates timestamp syntax, order, and 5 chars/s plus 0.5s tolerance', () => {
    const t = translate(true),
      c = { ...sample(t)[0], timestamp: '00:00:00,500-00:00:02,000', narration: '1234567890' }
    expect(range(c.timestamp)?.duration).toBe(1.5)
    expect(warning(c, t)).toBe('')
    expect(warning({ ...c, narration: c.narration + '!' }, t)).toContain('Too fast')
    expect(range('00:61:00,000-00:62:00,000')).toBeNull()
    expect(range('00:00:03,000-00:00:02,000')).toBeNull()
    expect(range('00:00:00.000-00:00:01.000')).toBeNull()
  })
  it('never silently falls back to simulation when Live is offline', () => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    render(<App />)
    click('Live')
    click('合成成片 MP4')
    expect(screen.getByRole('dialog')).toBeTruthy()
    expect(fetch).not.toHaveBeenCalled()
  })
  it('dispatches the live draft endpoint and resolves the task download via the bridge', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ task_id: 'task' }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ state: 1 }) })
    vi.stubGlobal('fetch', fetch)
    const update = vi.fn()
    await runLive(
      {
        base: 'https://bridge.invalid',
        kind: 'draft',
        id: 1,
        progress: 0,
        step: 1,
        mode: 0,
        request: initialAnalysis,
        payload: { ...initialParams, video_clip_json: [] },
      },
      new AbortController().signal,
      update,
    )
    expect(fetch.mock.calls[0][0]).toBe('https://bridge.invalid/api/v1/tasks/export-jianying')
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({ progress: 100, link: 'https://bridge.invalid/api/v1/tasks/task/download' }),
    )
  })
})
