import { useEffect, useRef, useState } from 'react'
import {
  Captions,
  Maximize,
  Minimize,
  MonitorPlay,
  Pause,
  Play,
  Scan,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { clock, image, maskFields, maskKey, pad, range, type Clip, type Media } from './model'
import { IconButton, Select, Title } from './ui'
import type { MixerProps } from './Mixer'

type Props = MixerProps & {
  clips: Clip[]
  index: number
  select: (i: number) => void
  media: Media[]
  reset: number
}
export default function Monitor({ p, t, patch, clips, index, select, media, reset }: Props) {
  const [playing, play] = useState(false),
    [speed, setSpeed] = useState('1'),
    [offset, seek] = useState(0),
    [big, expand] = useState(false),
    [muted, mute] = useState(false)
  const clip = clips[index],
    source = media.find((m) => m.name === clip?.video_source)
  const times = clips.map((c) => range(c.timestamp)?.duration ?? 0)
  const start = times.slice(0, index).reduce((a, b) => a + b, 0),
    total = times.reduce((a, b) => a + b, 0)
  const current = Math.min(start + offset, total),
    duration = times[index] || 0
  const video = useRef<HTMLVideoElement>(null),
    drag = useRef<number[]>()
  const m = maskFields(p),
    portrait = maskKey(p) === 'portrait'
  const jump = (n: number) => {
    select(n)
    seek(0)
  }
  function scrub(n: number) {
    let i = 0
    while (i < times.length - 1 && n >= times[i]) n -= times[i++]
    select(i)
    seek(n)
  }
  useEffect(() => {
    seek(0)
    play(false)
  }, [reset])
  useEffect(() => {
    if (!playing) return
    const id = setInterval(() => seek((x) => x + 0.1 * Number(speed)), 100)
    return () => clearInterval(id)
  }, [playing, speed])
  useEffect(() => {
    if (!playing || offset < duration) return
    if (index < clips.length - 1) {
      select(index + 1)
      seek(0)
    } else {
      play(false)
      seek(duration)
    }
  }, [offset, duration, playing, clips.length, index, select])
  useEffect(() => {
    const v = video.current
    if (!v || !clip) return
    const time = (range(clip.timestamp)?.start ?? 0) + offset
    if (!playing || Math.abs(v.currentTime - time) > 0.3) v.currentTime = time
    v.playbackRate = Number(speed)
    v.volume = Math.min(p.original_volume, 1)
    if (playing && v.paused) void v.play().catch(() => play(false))
    if (!playing && !v.paused) v.pause()
  }, [clip, offset, playing, speed, p.original_volume, source])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') expand(false)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])
  const pos = {
    top: 12,
    center: 50,
    bottom: portrait ? p.subtitle_position_portrait_y_percent : p.subtitle_position_landscape_y_percent,
    custom: p.custom_position,
  }[p.subtitle_position]
  const aspect = p.video_aspect.split(':').map(Number)
  return (
    <section className={'monitor ' + (big ? 'enlarged' : '')}>
      <Title
        icon={MonitorPlay}
        actions={
          <>
            <IconButton
              icon={Scan}
              active={p.subtitle_mask_enabled}
              label={t('切换遮罩', 'Toggle mask')}
              onClick={() => patch({ subtitle_mask_enabled: !p.subtitle_mask_enabled })}
            />
            <Select
              compact
              label={t('画幅比例', 'Aspect ratio')}
              options={['16:9', '9:16', '4:3', '3:4', '1:1'] as const}
              value={p.video_aspect}
              onChange={(v) => patch({ video_aspect: v })}
            />
            <IconButton
              icon={big ? Minimize : Maximize}
              label={big ? t('退出全屏', 'Exit fullscreen') : t('全屏预览', 'Fullscreen')}
              onClick={() => expand(!big)}
            />
          </>
        }
      >
        {t('成片预览', 'Program monitor')}
      </Title>
      <div className="viewport">
        {clip ? (
          <div
            className="frame"
            style={{
              aspectRatio: `${aspect[0]}/${aspect[1]}`,
              width: `min(100%, ${(100 * aspect[0]) / aspect[1]}cqh)`,
            }}
          >
            {source?.url ? (
              <video ref={video} src={source.url} muted={muted || clip.OST === 0} playsInline />
            ) : (
              <img
                alt={clip.picture}
                draggable={false}
                src={image(clip.frame ?? index)}
                style={{ transform: `scale(${1 + (0.065 * offset) / (duration || 1)})` }}
              />
            )}
            <div className="osd">
              <i /> {t('镜头', 'SHOT')} {pad(index + 1)}
            </div>
            {p.subtitle_mask_enabled && (
              <div
                data-testid="mask"
                className="mask"
                style={{
                  left: p[m.x] + '%',
                  top: p[m.y] + '%',
                  width: p[m.width] + '%',
                  height: p[m.height] + '%',
                  backdropFilter: `blur(${p[m.blur]}px)`,
                  opacity: p[m.opacity] / 100,
                }}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId)
                  drag.current = [e.clientX, e.clientY, p[m.x], p[m.y]]
                }}
                onLostPointerCapture={() => (drag.current = undefined)}
                onPointerMove={(e) => {
                  if (!drag.current) return
                  const [x, y, left, top] = drag.current,
                    rect = e.currentTarget.parentElement!.getBoundingClientRect()
                  patch({
                    [m.x]: Math.max(
                      0,
                      Math.min(100 - p[m.width], Math.round(left + ((e.clientX - x) * 100) / rect.width)),
                    ),
                    [m.y]: Math.max(
                      0,
                      Math.min(100 - p[m.height], Math.round(top + ((e.clientY - y) * 100) / rect.height)),
                    ),
                  })
                }}
              />
            )}
            {p.subtitle_enabled && clip.OST !== 1 && (
              <div
                className="subtitle"
                style={{
                  top: pos + '%',
                  color: p.text_fore_color,
                  fontSize: `${p.font_size / (portrait ? 6 : 13.5)}cqw`,
                }}
              >
                {clip.narration}
              </div>
            )}
          </div>
        ) : (
          <span>{t('添加分镜以预览', 'Add a shot to preview')}</span>
        )}
      </div>
      <div className="transport">
        <input
          type="range"
          aria-label={t('播放进度', 'Playback position')}
          value={current}
          onChange={(e) => scrub(+e.target.value)}
          step="0.01"
          min={0}
          max={total}
          style={{
            background: `linear-gradient(to right,var(--lime) ${(current / (total || 1)) * 100}%,#363944 0)`,
          }}
        />
        <div className="player-row">
          <div className="time">
            <b>{clock(current)}</b>
            <span>/</span>
            {clock(total)}
          </div>
          <div className="playback">
            <IconButton
              icon={SkipBack}
              disabled={!index}
              label={t('上一个', 'Previous')}
              onClick={() => jump(index - 1)}
            />
            <button
              className="play"
              disabled={!total}
              aria-label={playing ? t('暂停', 'Pause') : t('播放', 'Play')}
              onClick={() => {
                if (current >= total) jump(0)
                play(!playing)
              }}
            >
              {playing ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}
            </button>
            <IconButton
              icon={SkipForward}
              disabled={index >= clips.length - 1}
              label={t('下一个', 'Next')}
              onClick={() => jump(index + 1)}
            />
          </div>
          <div className="actions">
            <button
              title={t('播放速度', 'Playback speed')}
              onClick={() =>
                setSpeed(speed === '1' ? '1.5' : speed === '1.5' ? '2' : speed === '2' ? '0.5' : '1')
              }
            >
              {speed}×
            </button>
            <IconButton
              icon={Captions}
              active={p.subtitle_enabled}
              label={t('切换预览字幕', 'Toggle preview captions')}
              onClick={() => patch({ subtitle_enabled: !p.subtitle_enabled })}
            />
            <IconButton
              icon={muted ? VolumeX : Volume2}
              label={muted ? t('取消静音', 'Unmute') : t('静音', 'Mute')}
              onClick={() => mute(!muted)}
            />
          </div>
        </div>
      </div>
    </section>
  )
}
