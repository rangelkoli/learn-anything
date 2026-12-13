import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Download, Pause, Play, RotateCcw, SkipBack, X } from 'lucide-react'
import { Dialog } from 'radix-ui'
import { draw } from '../../video/board.js'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { textOf, topicTitle } from '@/lib/outline'
import { VIDEO_STATUS, isUnfinished, isWatchable, videoFileName } from '@/lib/video'

const FPS = 30
const REFETCH_MS = 1000
const FONT = '600 32px "Shantell Sans Variable"'
// The colour the scenes are painted on, so the picture doesn't flash while it loads.
const PICTURE = 'aspect-video w-full rounded-xl border bg-[#fcfaf3]'
const FOCUS = 'outline-none focus-visible:ring-3 focus-visible:ring-ring/50'

const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`

/** Puts the keys on the player, unless another control of the dialog has them. */
function useFocus(ref) {
  useEffect(() => {
    const dialog = ref.current.closest('[role="dialog"]')
    const { activeElement } = document
    if (activeElement === dialog || !dialog.contains(activeElement)) ref.current.focus()
  }, [ref])
}

/** The scenes that can be played, starting from the first. Asks again until all of them are there. */
function useScenes(files) {
  const [clips, setClips] = useState([])
  const complete = clips.length > 0 && clips.length === clips[0].count
  useEffect(() => {
    if (complete) return
    let stopped = false
    let timer
    async function load() {
      const next = await fetch(`${files}/scenes.json`).then((response) => (response.ok ? response.json() : null)).catch(() => null)
      if (stopped) return
      if (next) setClips((clips) => (next.length > clips.length ? next : clips))
      timer = setTimeout(load, REFETCH_MS)
    }
    load()
    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [files, complete])
  return clips
}

/**
 * Plays the scenes that exist while the rest is being made: each scene's sound, with its picture drawn
 * to match. `position` is where the finished video takes over, and the picture to show until it does.
 */
function LivePlayer({ files, position }) {
  const clips = useScenes(files)
  const [index, setIndex] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [drawable, setDrawable] = useState(false) // the font is there
  const [misses, setMisses] = useState(0) // how often a sound couldn't be loaded
  const [shown, setShown] = useState({ second: 0, line: 0 })
  const canvas = useRef(null)
  const audio = useRef(null)
  const button = useRef(null)
  useFocus(button)

  const clip = clips[index] // undefined when playback has caught up with the making
  const sound = clip && `${files}/${index}.wav?try=${misses}`
  const start = clips.slice(0, index).reduce((frames, { frames: more }) => frames + more, 0) / FPS

  useEffect(() => {
    document.fonts.load(FONT).finally(() => setDrawable(true))
  }, [])

  function paint() {
    if (!clip) return
    const { currentTime } = audio.current
    position.current.seconds = start + currentTime
    if (!drawable) return
    const frame = Math.min(Math.floor(currentTime * FPS), clip.frames - 1)
    // A scene starts as an empty board, so before it plays it shows what it is about to say instead.
    draw(canvas.current.getContext('2d'), clip, playing || currentTime > 0 ? frame : clip.cut - 1)
    const next = { second: Math.floor(start + currentTime), line: Number(frame >= clip.cut) }
    setShown((shown) => (shown.second === next.second && shown.line === next.line ? shown : next))
  }

  // A layout effect, so the loop has stopped before the finished video takes the elements it uses away.
  useLayoutEffect(() => {
    position.current.playing = playing
    if (!playing || !clip) {
      audio.current.pause()
      paint()
      return
    }
    audio.current.play().catch((error) => {
      // Any other error is a new scene or a pause getting in first.
      if (error.name === 'NotAllowedError') setPlaying(false)
    })
    let request = requestAnimationFrame(function tick() {
      paint()
      request = requestAnimationFrame(tick)
    })
    return () => cancelAnimationFrame(request)
  }, [playing, clip, sound, drawable]) // eslint-disable-line react-hooks/exhaustive-deps

  useLayoutEffect(() => {
    const picture = canvas.current
    return () => {
      position.current.picture = picture.toDataURL('image/jpeg')
    }
  }, [position])

  const last = clips.length > 0 && index === clips[0].count - 1

  function toggle() {
    if (!playing && last && audio.current.ended) setIndex(0)
    setPlaying(!playing)
  }

  function back() {
    audio.current.currentTime = 0
    setIndex(Math.max(0, index - 1))
  }

  function ended() {
    if (last) setPlaying(false)
    else setIndex(index + 1)
  }

  return (
    <>
      <canvas ref={canvas} width="1280" height="720" role="img" aria-label={clip?.title ?? 'The next scene'} className={PICTURE} />
      <audio
        ref={audio}
        src={sound}
        preload="auto"
        onTimeUpdate={paint}
        onEnded={ended}
        // The sounds go away when the finished video replaces them, moments before this player hears of it.
        onError={() => setTimeout(() => setMisses((n) => n + 1), REFETCH_MS)}
        // The keyboard's own media keys play and pause too.
        onPlay={({ target }) => !target.paused && setPlaying(true)}
        onPause={({ target }) => target.paused && !target.ended && clip && setPlaying(false)}
      />
      <div className="flex items-center gap-1 pt-3">
        <Button ref={button} className="h-9 min-w-24 rounded-full px-4" onClick={toggle}>
          {playing ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
          {playing ? 'Pause' : 'Play'}
        </Button>
        <Button variant="ghost" size="icon" className="size-9 rounded-full" aria-label="Back a scene" title="Back a scene" onClick={back}>
          <SkipBack aria-hidden="true" />
        </Button>
        {clips.length > 0 && (
          <span className="ml-auto text-sm text-muted-foreground tabular-nums">
            Scene {index + 1} of {clips[0].count}
            <span className="pl-3">{clock(shown.second)}</span>
          </span>
        )}
      </div>
      <p className="min-h-20 pt-3 text-base text-pretty sm:text-lg">
        {clip ? clip.lines[shown.line] : <span className="text-muted-foreground">Making the next scene…</span>}
      </p>
    </>
  )
}

function FilePlayer({ src, captions, position }) {
  const [broken, setBroken] = useState(false)
  // Until there is a picture the browser's controls darken the one held over from the live player.
  const [loaded, setLoaded] = useState(false)
  const video = useRef(null)
  useFocus(video)
  useLayoutEffect(() => {
    const { picture } = position.current
    if (picture) video.current.style.background = `url(${picture}) center / 100%`
  }, [position])

  function takeOver() {
    const { seconds, playing } = position.current
    if (seconds) video.current.currentTime = seconds
    if (playing) video.current.play().catch(() => setLoaded(true))
    else setLoaded(true)
  }

  return (
    <>
      <video
        ref={video}
        src={src}
        controls={loaded}
        playsInline
        tabIndex={0}
        preload="metadata"
        aria-label="Video"
        className={`${PICTURE} ${FOCUS}`}
        onLoadedMetadata={takeOver}
        onLoadedData={() => setLoaded(true)}
        onError={() => setBroken(true)}
      >
        <track kind="captions" src={captions} srcLang="en" label="English" />
      </video>
      {/* As tall as the live player's controls, so the picture stays where it is when the file takes over. */}
      <p className="min-h-32 pt-3 text-sm text-muted-foreground">{broken && "This video won't load."}</p>
    </>
  )
}

function Player({ files, video }) {
  const position = useRef({ seconds: 0, playing: false })
  if (video.status === 'playable') return <LivePlayer files={files} position={position} />
  const version = `?v=${video.createdAt}`
  return <FilePlayer src={`${files}/video.mp4${version}`} captions={`${files}/captions.vtt${version}`} position={position} />
}

/** What stands in for the player while there is nothing to play. */
function Notice({ title, text, action }) {
  return (
    <>
      <div className="flex aspect-video w-full flex-col items-center justify-center gap-1 rounded-xl border bg-card px-6 text-center">
        <p className="font-medium">{title}</p>
        <p className="max-w-prose text-sm text-balance text-muted-foreground">{text}</p>
        {action && <div className="pt-3">{action}</div>}
      </div>
      <div className="min-h-32" />
    </>
  )
}

function Regenerate({ onConfirm }) {
  const [open, setOpen] = useState(false)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" className="max-sm:size-9 max-sm:px-0 sm:h-9">
          <RotateCcw aria-hidden="true" />
          <span className="max-sm:sr-only">Regenerate</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" collisionPadding={12} aria-label="Regenerate" className="flex w-72 flex-col items-start gap-3 text-sm">
        <p className="text-muted-foreground">This makes a new video in place of this one. The one you have now is not kept.</p>
        <Button
          size="sm"
          onClick={() => {
            setOpen(false)
            onConfirm()
          }}
        >
          Make a new video
        </Button>
      </PopoverContent>
    </Popover>
  )
}

/**
 * The video of one answer, over the whole page. `onRequest` makes it again and is left out where that
 * isn't offered. It resolves to null, or to a sentence saying why there won't be a video.
 */
export default function VideoOverlay({ exchange, video, onRequest, onCancel, onClose }) {
  const [opener] = useState(() => document.activeElement)
  const [refused, setRefused] = useState(null)
  const title = topicTitle(textOf(exchange.messages[0]?.content))
  const files = `/api/videos/${encodeURIComponent(exchange.id)}`
  const status = video && VIDEO_STATUS[video.status]
  const unfinished = isUnfinished(video)

  const request = async () => setRefused(await onRequest())

  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed inset-0 z-50 flex flex-col overflow-y-auto bg-background text-foreground outline-none"
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            opener.focus()
          }}
        >
          <header className="flex h-14 shrink-0 items-center gap-1 pr-2.5 pl-4">
            <Dialog.Title className="mr-auto min-w-0 truncate font-medium">{title}</Dialog.Title>
            {unfinished && (
              <Button
                variant="ghost"
                className="h-9"
                onClick={() => {
                  onCancel()
                  onClose()
                }}
              >
                Cancel video
              </Button>
            )}
            {video?.status === 'ready' && (
              <>
                {onRequest && <Regenerate onConfirm={request} />}
                <Button asChild variant="ghost" className="max-sm:size-9 max-sm:px-0 sm:h-9">
                  <a href={`${files}/video.mp4?v=${video.createdAt}`} download={videoFileName(title)}>
                    <Download aria-hidden="true" />
                    <span className="max-sm:sr-only">Download</span>
                  </a>
                </Button>
              </>
            )}
            <Dialog.Close asChild>
              <Button variant="ghost" size="icon" className="size-9" aria-label="Close" title="Close (Escape)">
                <X aria-hidden="true" />
              </Button>
            </Dialog.Close>
          </header>
          <span role="status" className="sr-only">
            {status?.news}
          </span>
          <div className="mx-auto my-auto flex w-full max-w-[max(20rem,calc((100dvh-13rem)*16/9))] flex-col px-4">
            {refused && (
              <p role="alert" className="pb-3 text-sm text-destructive">
                {refused}
              </p>
            )}
            {isWatchable(video) ? (
              <Player key={video.createdAt} files={files} video={video} />
            ) : unfinished ? (
              <Notice title={status.detail} text="You can watch as soon as the first scene is done." />
            ) : (
              <Notice
                title={status?.detail ?? 'This video is gone'}
                text={video?.error}
                action={
                  onRequest && (
                    <Button variant="outline" onClick={request}>
                      {video ? 'Retry' : 'Make a new video'}
                    </Button>
                  )
                }
              />
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
