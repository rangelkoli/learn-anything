import { useState } from 'react'
import { CirclePlay } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import { VIDEO_STATUS, isUnfinished, isWatchable } from '@/lib/video'

const LIT = 'bg-[color-mix(in_oklch,var(--marker-blue)_12%,transparent)] text-[var(--marker-blue)] hover:bg-[color-mix(in_oklch,var(--marker-blue)_20%,transparent)] hover:text-[var(--marker-blue)] dark:hover:bg-[color-mix(in_oklch,var(--marker-blue)_20%,transparent)]'

/**
 * Asks for a video of one answer, shows how far it is, and opens it. `onRequest` resolves to null, or
 * to a sentence saying why there won't be a video.
 */
export function WatchButton({ video, onRequest, onCancel, onWatch }) {
  const [open, setOpen] = useState(false)
  const [refused, setRefused] = useState(null)
  const status = video && VIDEO_STATUS[video.status]
  const watchable = isWatchable(video)
  const unfinished = isUnfinished(video)
  const explains = refused || (video && !watchable)

  async function request() {
    const reason = await onRequest()
    setRefused(reason)
    setOpen(reason !== null)
  }

  function press(event) {
    if (video && !watchable) return
    // Nothing to explain yet: the press watches or asks for the video instead of opening the popover.
    event.preventDefault()
    if (watchable) onWatch()
    else request()
  }

  return (
    <Popover open={open && Boolean(explains)} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          className={cn('h-9 rounded-full px-3', watchable ? LIT : 'text-muted-foreground')}
          title={video ? undefined : 'Make a short video of this answer'}
          aria-expanded={video && !watchable ? open : undefined}
          onClick={press}
        >
          {unfinished && !watchable ? (
            <span aria-hidden="true" className="size-1.5 rounded-full bg-foreground/60 animate-pulse motion-reduce:animate-none" />
          ) : (
            <CirclePlay aria-hidden="true" />
          )}
          {unfinished && !watchable && <span className="sr-only">Video: </span>}
          {status?.label ?? 'Watch'}
          {!video && <span className="sr-only"> this answer as a video</span>}
          {watchable && <span className="sr-only"> the video</span>}
        </Button>
      </PopoverTrigger>
      <span role="status" className="sr-only">
        {status?.news}
      </span>
      <PopoverContent side="top" sideOffset={10} collisionPadding={12} aria-label="Video" className="flex w-72 flex-col items-start gap-3 text-sm">
        <div className="flex flex-col gap-1">
          {status && <p className="font-medium">{status.detail}</p>}
          <p className="text-muted-foreground">
            {refused ?? (unfinished ? 'You can watch as soon as the first scene is done.' : video?.error)}
          </p>
        </div>
        {unfinished ? (
          <Button size="sm" variant="outline" onClick={onCancel}>
            Cancel
          </Button>
        ) : (
          video && (
            <Button size="sm" variant="outline" onClick={request}>
              Retry
            </Button>
          )
        )}
      </PopoverContent>
    </Popover>
  )
}
