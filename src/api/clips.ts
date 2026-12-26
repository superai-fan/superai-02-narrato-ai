import type { Clip } from '../model'

export function parseClips(data: unknown): Clip[] {
  if (
    !Array.isArray(data) ||
    !data.length ||
    !data.every(
      (c) =>
        c &&
        typeof c.timestamp === 'string' &&
        typeof c.picture === 'string' &&
        typeof c.narration === 'string' &&
        [0, 1, 2].includes(c.OST) &&
        (c.video_source === undefined || typeof c.video_source === 'string'),
    )
  )
    throw Error('video_clip_json')
  return data.map(({ timestamp, picture, narration, OST, video_source }, i) => ({
    _id: i + 1,
    timestamp,
    picture,
    narration,
    OST,
    video_source,
  }))
}
