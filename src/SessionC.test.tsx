import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import App from './App'
import { submitBatch } from './api'
import { capture, parsePreset, resolvePreset } from './presets'
import { initialAnalysis, initialParams } from './model'

const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('round trips only portable controls and rejects unsafe or out-of-frame data', () => {
  const preset = capture(' Mix ', { ...initialParams, tts_volume: 0, bgm_file: 'audio.wav' },
    { ...initialAnalysis, video_theme: 'theme' })
  const exported = JSON.parse(JSON.stringify(preset))
  expect(exported.name).toBe('Mix')
  expect(exported.params).toMatchObject({ tts_volume: 0, video_aspect: '16:9', frame_interval_input: 3 })
  for (const key of ['video_origin_path', 'bgm_file', 'video_path', 'video_theme', 'draft_name'])
    expect(exported.params).not.toHaveProperty(key)
  expect(resolvePreset(initialParams, exported).patch.tts_volume).toBe(0)
  for (const params of [{ apiKey: '' }, { tts_volume: 3 }, { video_aspect: [] }, {}, { voice_name: {} }])
    expect(() => parsePreset({ name: 'bad', params })).toThrow()
  expect(() => resolvePreset(initialParams, { name: 'bad', params: { subtitle_mask_landscape_x_percent: 99 } })).toThrow()
})

it('opens localized commands, ignores editors and applies a saved Demo preset offline', () => {
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  render(<App />)
  fireEvent.keyDown(screen.getByLabelText('解说词 01'), { key: '?' })
  expect(screen.queryByRole('dialog')).toBeNull()
  fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
  const query = screen.getByLabelText('搜索命令')
  expect(document.activeElement).toBe(query)
  fireEvent.change(query, { target: { value: '预设' } })
  fireEvent.keyDown(query, { key: 'Enter' })
  fireEvent.change(screen.getByLabelText('预设名称'), { target: { value: 'Wide' } })
  click('保存当前参数')
  expect(screen.getByText('Wide')).toBeTruthy()
  click('关闭')
  fireEvent.change(screen.getByLabelText('画幅比例'), { target: { value: '9:16' } })
  click('预设库')
  click('应用')
  expect(screen.getByLabelText<HTMLSelectElement>('画幅比例').value).toBe('16:9')
  click('EN')
  fireEvent.keyDown(window, { key: '?' })
  const dialog = screen.getByRole('dialog', { name: 'Shortcuts & command palette' })
  fireEvent.keyDown(dialog, { key: 'Escape' })
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(fetch).not.toHaveBeenCalled()
})

it('rejects an empty batch before accessing a job or sending a request', async () => {
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  await expect(submitBatch([], new AbortController().signal)).rejects.toThrow('at least one job')
  expect(fetch).not.toHaveBeenCalled()
})

it('closes the palette on Escape while typing in the search field', () => {
  render(<App />)
  fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
  const search = screen.getByLabelText('搜索命令')
  fireEvent.change(search, { target: { value: '预设' } })
  fireEvent.keyDown(search, { key: 'Escape' })
  expect(screen.queryByRole('dialog')).toBeNull()
})

it('queues two offline exports and clears only completed jobs', () => {
  vi.useFakeTimers()
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  render(<App />)
  click('批量任务')
  fireEvent.change(screen.getByLabelText('任务类型'), { target: { value: 'render' } })
  click('提交批量任务')
  expect(screen.getByText('排队中')).toBeTruthy()
  act(() => vi.advanceTimersByTime(7200))
  click('清除已完成')
  expect(screen.queryByText('已完成 · 查看输出')).toBeNull()
  expect(screen.getByRole('progressbar')).toBeTruthy()
  act(() => vi.advanceTimersByTime(7200))
  expect(screen.getByText('已完成 · 查看输出')).toBeTruthy()
  expect(fetch).not.toHaveBeenCalled()
})

it('submits one Live batch, tracks its IDs and retries only the failed source', async () => {
  const response = (data: unknown) => ({ ok: true, json: async () => data })
  const fetch = vi.fn()
    .mockResolvedValueOnce(response({ status: 'ok', upstream: 'mock' }))
    .mockResolvedValueOnce(response({ jobs: ['a', 'b'].map(id => ({ id, kind: 'render', upstream: 'mock' })) }))
    .mockResolvedValueOnce(response({ state: -1 }))
    .mockResolvedValueOnce(response({ state: 1, upstream: 'mock' }))
    .mockResolvedValueOnce(response({ id: 'c', upstream: 'mock' }))
    .mockResolvedValueOnce(response({ state: 1, upstream: 'mock' }))
  vi.stubGlobal('fetch', fetch)
  vi.stubGlobal('EventSource', undefined)
  render(<App />)
  click('Live')
  await screen.findByText(/本地服务已连接/)
  click('批量任务')
  fireEvent.change(screen.getByLabelText('任务类型'), { target: { value: 'render' } })
  click('提交批量任务')
  const queue = within(document.getElementById('queue')!)
  await queue.findByText('已完成 · 查看输出')
  const { jobs } = JSON.parse(fetch.mock.calls[1][1].body)
  expect(jobs[0].payload.video_clip_json).toHaveLength(4)
  expect(jobs[1].payload.video_origin_paths).toEqual(['Eclipse_02.mp4'])
  click('重试')
  await queue.findAllByText('已完成 · 查看输出')
  expect(fetch.mock.calls.map(([url]) => new URL(url).pathname)).toEqual([
    '/api/health', '/api/batch', '/api/jobs/a', '/api/jobs/b', '/api/jobs', '/api/jobs/c',
  ])
  expect(JSON.parse(fetch.mock.calls[4][1].body)).toEqual(jobs[0])
})
