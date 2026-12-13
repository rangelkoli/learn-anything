import { plainText, readAnswer } from './board.js'
import { textOf } from './outline.js'

/**
 * @typedef {import('./chat-state.js').Exchange} Exchange
 * @typedef {'queued' | 'script' | 'voice' | 'playable' | 'ready' | 'failed'} VideoStatus
 * @typedef {{ exchangeId: string, status: VideoStatus, error: string | null, seconds: number | null, createdAt: number }} Video
 */

/**
 * What each status shows. `label` goes on the button, `detail` says more when it is pressed. `news` is
 * read out by screen readers: statuses that share it are announced once.
 * @type {Record<VideoStatus, { label: string, detail?: string, news: string, unfinished?: boolean, watchable?: boolean }>}
 */
export const VIDEO_STATUS = {
  queued: { label: 'Waiting', detail: 'Waiting for its turn', news: 'Making the video', unfinished: true },
  script: { label: 'Planning', detail: 'Planning the scenes', news: 'Making the video', unfinished: true },
  voice: { label: 'Recording', detail: 'Recording the voice', news: 'Making the video', unfinished: true },
  playable: { label: 'Watch', news: 'The video is ready to watch', unfinished: true, watchable: true },
  ready: { label: 'Watch', news: 'The video is ready to watch', watchable: true },
  failed: { label: 'Video failed', detail: 'Video failed', news: 'The video failed' },
}

export const isUnfinished = (video) => Boolean(video && VIDEO_STATUS[video.status].unfinished)
export const isWatchable = (video) => Boolean(video && VIDEO_STATUS[video.status].watchable)

/** The words of an answer, part by part. Parts that are only a drawing or a visual have none. */
export const videoParts = (exchange) =>
  readAnswer(exchange)
    .chunks.map((chunk) => plainText(chunk.text))
    .filter(Boolean)

/** The answer to make a video of, as the server takes it. */
export function videoRequest(exchanges, id) {
  const byId = new Map(exchanges.map((exchange) => [exchange.id, exchange]))
  const questionOf = (exchange) => textOf(exchange.messages[0]?.content)
  const exchange = byId.get(id)
  const parent = byId.get(exchange.parentId)
  return {
    question: questionOf(exchange),
    parts: videoParts(exchange),
    ...(parent && { previous: questionOf(parent) }),
  }
}

/** A topic's first answer gets a video by itself, once its run has ended normally. */
export function automaticVideo({ exchanges, status }) {
  const newest = exchanges.at(-1)
  return status.type === 'finished' && newest?.parentId === null ? newest : null
}

/** The finished video of a topic's first answer. Revision shows it, and never starts one. */
export function topicVideo(videos, chat) {
  const video = videos.get(chat.exchanges.find(({ parentId }) => parentId === null)?.id)
  return video?.status === 'ready' ? video : null
}

export const videoFileName = (title) =>
  `${title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'video'}.mp4`
