import { useCallback, useEffect, useRef, useState } from 'react'
import { isUnfinished } from '@/lib/video'

const POLL_MS = 1500
const videoPath = (id) => `/api/videos/${encodeURIComponent(id)}`

/**
 * The videos the server has or is making, by exchange id. They are an extra: when they can't be
 * loaded the lesson goes on as if there were none.
 */
export function useVideos() {
  const [videos, setVideos] = useState(() => new Map())
  const applied = useRef('')
  const newest = useRef(0)

  const refresh = useCallback(async () => {
    const mine = ++newest.current
    try {
      const response = await fetch('/api/videos')
      const text = await response.text()
      // A list asked for before a later request or cancel would undo it here, and stop the polling.
      if (!response.ok || mine !== newest.current || text === applied.current) return
      setVideos(new Map(JSON.parse(text).videos.map((video) => [video.exchangeId, video])))
      applied.current = text
    } catch {
      // The next poll or press asks again.
    }
  }, [])

  useEffect(() => {
    refresh()
  }, [refresh])

  const polling = [...videos.values()].some(isUnfinished)
  useEffect(() => {
    if (!polling) return
    let timer
    const wait = () => {
      timer = setTimeout(async () => {
        await refresh()
        if (timer) wait()
      }, POLL_MS)
    }
    wait()
    return () => {
      clearTimeout(timer)
      timer = null
    }
  }, [polling, refresh])

  /** Asks for a video. Resolves to null, or to a sentence saying why there won't be one. */
  const request = useCallback(
    async (id, body) => {
      const fallback = "The video couldn't be started. Try again."
      try {
        const response = await fetch(videoPath(id), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        })
        if (!response.ok) return (await response.json()).error || fallback
        await refresh()
        return null
      } catch {
        return fallback
      }
    },
    [refresh],
  )

  const cancel = useCallback(
    async (id) => {
      await fetch(videoPath(id), { method: 'DELETE' }).catch(() => {})
      await refresh()
    },
    [refresh],
  )

  return { videos, request, cancel }
}
