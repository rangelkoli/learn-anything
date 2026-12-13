import { CirclePlay } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { RATING_META, diffDays, formatShortDate, revisionActivity } from '@/lib/revision'
import { cn } from '@/lib/utils'
import { topicVideo } from '@/lib/video'

const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`

function Rows({ label, children }) {
  return (
    <section aria-label={label} className="flex flex-col gap-2">
      <h3 className="text-sm font-medium text-muted-foreground">{label}</h3>
      <ul className="divide-y border-y">{children}</ul>
    </section>
  )
}

/** `action` is a second button, beside the one the rest of the row is. */
function Row({ title, detail, tone, onClick, label, action }) {
  return (
    <li className="flex items-center gap-1">
      <button
        type="button"
        title={label}
        onClick={onClick}
        className="flex min-w-0 flex-1 cursor-pointer items-baseline justify-between gap-4 px-1 py-3 text-left outline-none transition-colors hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring/50"
      >
        <span className="min-w-0 truncate text-sm font-medium text-foreground">{title}</span>
        <span className={cn('shrink-0 text-xs tabular-nums', tone ?? 'text-muted-foreground')}>{detail}</span>
      </button>
      {action}
    </li>
  )
}

/** What to revise today and a way to start, then what is coming. The month view lives in the Calendar tab. */
export function RevisionToday({ index, today, videos, onStart, onShowDate, onOpenChat, onWatch }) {
  const due = [...index.overdue, ...index.dueToday]
  const revised = index.byDate.get(today)?.completed ?? []
  const next = index.upcoming[0]
  const { days, streak } = revisionActivity(index.byDate, today)
  const nextLine = next && `Next is ${next.title}, ${formatShortDate(next.revision.nextDate, today).toLowerCase()}.`

  return (
    <div className="flex max-w-2xl flex-col gap-8">
      <section aria-label="Today" className="flex flex-col items-start gap-3">
        {due.length > 0 ? (
          <>
            <h3 className="text-3xl font-semibold tracking-tight text-balance">{count(due.length, 'topic')} to revise today</h3>
            <p className="max-w-prose text-sm text-muted-foreground">
              Each topic gets a few new questions. Answer from memory: a miss gets you a hint and a second try, and how
              you do sets when the topic comes back.
            </p>
            <Button size="lg" className="mt-1 px-4" onClick={() => onStart(due.map((item) => item.chat.id))}>
              Start revision
            </Button>
          </>
        ) : (
          <>
            <h3 className="text-3xl font-semibold tracking-tight text-balance">
              {revised.length > 0 ? 'Done for today' : 'Nothing to revise today'}
            </h3>
            <p className="max-w-prose text-sm text-muted-foreground">
              {revised.length > 0 && `${count(revised.length, 'topic')} revised. `}
              {nextLine ?? 'New topics are scheduled for the day after you learn them.'}
            </p>
            {next && revised.length === 0 && (
              <Button variant="outline" className="mt-1" onClick={() => onStart([next.chat.id])}>
                Revise it early
              </Button>
            )}
          </>
        )}
      </section>

      {due.length > 0 && (
        <Rows label="Up today">
          {due.map((item) => {
            const late = diffDays(item.revision.nextDate, today)
            const video = topicVideo(videos, item.chat)
            return (
              <Row
                key={item.chat.id}
                title={item.title}
                label={`Revise only ${item.title}`}
                detail={late > 0 ? `${count(late, 'day')} late` : item.projectName}
                tone={late > 0 ? 'text-[var(--marker-red)]' : undefined}
                onClick={() => onStart([item.chat.id])}
                action={
                  video && (
                    <Button variant="ghost" aria-label={`Watch the video on ${item.title}`} onClick={() => onWatch(video.exchangeId)}>
                      <CirclePlay aria-hidden="true" />
                      Watch
                    </Button>
                  )
                }
              />
            )
          })}
        </Rows>
      )}

      <section aria-label="This week" className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted-foreground">
        <span>{days.filter(Boolean).length} of the last 7 days revised</span>
        <div className="flex grow gap-1.5 max-sm:order-last max-sm:w-full" aria-hidden="true">
          {days.map((done, i) => (
            <span key={i} className={cn('h-1.5 flex-1 rounded-full', done ? 'bg-[var(--marker-green)]' : 'bg-muted')} />
          ))}
        </div>
        <span className="ml-auto font-medium text-foreground">{streak}-day streak</span>
      </section>

      {revised.length > 0 && (
        <Rows label="Revised today">
          {revised.map((entry, i) => (
            <Row
              key={`${entry.chat.id}-${i}`}
              title={entry.title}
              label={`Open ${entry.title}`}
              detail={`${RATING_META[entry.rating]?.hint ?? entry.rating}, back ${formatShortDate(entry.nextDate, today).toLowerCase()}`}
              onClick={() => onOpenChat(entry.chat.id)}
            />
          ))}
        </Rows>
      )}

      {index.upcoming.length > 0 && (
        <Rows label="Coming up">
          {index.upcoming.slice(0, 5).map((item) => (
            <Row
              key={item.chat.id}
              title={item.title}
              label={`Show ${item.title} in the calendar`}
              detail={formatShortDate(item.revision.nextDate, today)}
              onClick={() => onShowDate(item.revision.nextDate)}
            />
          ))}
        </Rows>
      )}

      {index.unscheduled.length > 0 && (
        <p className="text-sm text-muted-foreground">
          {count(index.unscheduled.length, 'topic')} {index.unscheduled.length === 1 ? 'has' : 'have'} no review date.{' '}
          <button type="button" className="cursor-pointer font-medium text-foreground underline underline-offset-2" onClick={() => onShowDate(today)}>
            Schedule in the calendar
          </button>
        </p>
      )}
    </div>
  )
}
