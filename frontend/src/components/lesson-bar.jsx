import { ArrowLeft, ArrowRight, CornerUpLeft } from 'lucide-react'
import { Button } from '@/components/ui/button'

/** Back, where you are, Next and the answer's video, above the question box. */
export function LessonBar({ lesson, watch }) {
  const { view, next, back, resume, canNext, canBack, canResume } = lesson
  if (!view || !(canResume || view.lesson || watch)) return null
  const { running, total, position, finished } = view
  const where = total === 0 ? (running ? 'Starting' : '') : finished ? `All ${total} parts` : running ? `Part ${position}` : `${position} of ${total}`
  const waiting = running && !canNext
  const last = !running && position === total

  return (
    <div data-slot="lesson-bar" className="pointer-events-auto mx-auto flex max-w-[calc(100%-1rem)] flex-wrap items-center justify-center gap-1 rounded-[23px] border bg-card p-1 shadow-xs">
      {canResume && (
        <Button variant="secondary" className="h-9 rounded-full px-3.5 max-sm:w-full" onClick={resume}>
          <CornerUpLeft aria-hidden="true" />
          Back to where you were
        </Button>
      )}
      {view.lesson && (
        <>
          <Button variant="ghost" size="icon" className="size-9 rounded-full" aria-label="Back" title="Back (left arrow)" disabled={!canBack} onClick={back}>
            <ArrowLeft aria-hidden="true" />
          </Button>
          <span role="status" className="min-w-16 px-1 text-center max-sm:min-w-14 text-sm text-muted-foreground tabular-nums">
            {where}
          </span>
          {/* aria-disabled keeps the focus here while the next part is being written. */}
          <Button
            className="h-9 min-w-24 rounded-full px-4 max-sm:px-3 aria-disabled:cursor-default aria-disabled:opacity-50"
            title="Next (space or right arrow)"
            aria-disabled={!canNext || undefined}
            onClick={() => canNext && next()}
          >
            {waiting ? 'Writing…' : last ? 'See it all' : 'Next'}
            {!waiting && <ArrowRight aria-hidden="true" />}
          </Button>
        </>
      )}
      {watch}
    </div>
  )
}
