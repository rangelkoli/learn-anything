import { useEffect, useMemo, useState } from 'react'
import {
  BookOpen,
  Calendar as CalendarIcon,
  CalendarClock,
  CalendarPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react'
import { RevisionLesson } from '@/components/revision-lesson'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import {
  revisionActivity,
  RATING_META,
  addDays,
  buildCalendarIndex,
  completeRevision,
  createRevisionSchedule,
  diffDays,
  formatFullDate,
  formatInterval,
  formatMonthTitle,
  formatShortDate,
  isValidDateKey,
  monthCompletedCount,
  monthGrid,
  parseDateKey,
  previewRatings,
  rescheduleRevision,
  shiftMonth,
  spreadSchedules,
} from '@/lib/revision'
import { cn } from '@/lib/utils'

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

const TONE_BADGE = {
  red: 'border-[color-mix(in_oklch,var(--marker-red)_30%,transparent)] bg-[color-mix(in_oklch,var(--marker-red)_12%,transparent)] text-[var(--marker-red)]',
  blue: 'border-[color-mix(in_oklch,var(--marker-blue)_30%,transparent)] bg-[color-mix(in_oklch,var(--marker-blue)_12%,transparent)] text-[var(--marker-blue)]',
  green: 'border-[color-mix(in_oklch,var(--marker-green)_30%,transparent)] bg-[color-mix(in_oklch,var(--marker-green)_12%,transparent)] text-[var(--marker-green)]',
  neutral: 'border-border bg-secondary text-secondary-foreground',
}

const RATING_BUTTON_CLASS = {
  again: 'hover:border-[color-mix(in_oklch,var(--marker-red)_45%,transparent)] hover:bg-[color-mix(in_oklch,var(--marker-red)_10%,transparent)]',
  hard: 'hover:border-foreground/30 hover:bg-muted',
  good: 'hover:border-[color-mix(in_oklch,var(--marker-blue)_45%,transparent)] hover:bg-[color-mix(in_oklch,var(--marker-blue)_10%,transparent)]',
  easy: 'hover:border-[color-mix(in_oklch,var(--marker-green)_45%,transparent)] hover:bg-[color-mix(in_oklch,var(--marker-green)_10%,transparent)]',
}

const shortMonthName = (year, month) =>
  new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(year, month - 1, 1)))

function chipToneForItem(item, today) {
  if (item.revision.nextDate < today) return 'red'
  if (item.revision.nextDate === today) return 'blue'
  return 'neutral'
}

function TopicRevisionCard({
  item,
  today,
  overdueDays = 0,
  isPracticing,
  isRescheduling,
  onTogglePractice,
  onRescheduleOpenChange,
  onOpenChat,
  onRate,
  onReschedule,
  onClearSchedule,
}) {
  const { chat, title, projectName, revision, status } = item
  const [dateInput, setDateInput] = useState(revision.nextDate)
  const options = isPracticing ? previewRatings(revision, today) : []

  useEffect(() => {
    setDateInput(revision.nextDate)
  }, [revision.nextDate, isRescheduling])

  const cadenceText =
    revision.repetitions === 0 && !revision.lastReviewedAt
      ? 'First revision'
      : `Interval ${formatInterval(revision.intervalDays)} · ${revision.repetitions} ${revision.repetitions === 1 ? 'review' : 'reviews'}`

  const quickDates = [
    { label: 'Today', date: today },
    { label: 'Tomorrow', date: addDays(today, 1) },
    { label: '+3 days', date: addDays(today, 3) },
    { label: '+1 week', date: addDays(today, 7) },
  ]

  return (
    <div className="flex min-w-0 flex-col gap-2.5 rounded-xl border bg-card p-3 shadow-xs">
      <div className="flex items-start justify-between gap-2">
        <button
          type="button"
          onClick={() => onOpenChat(chat.id)}
          className="min-w-0 flex-1 text-left text-sm font-medium leading-snug text-foreground hover:underline"
        >
          {title}
        </button>
        {overdueDays > 0 ? (
          <Badge variant="outline" className={TONE_BADGE.red}>
            {overdueDays}d overdue
          </Badge>
        ) : status === 'due' ? (
          <Badge variant="outline" className={TONE_BADGE.blue}>
            Due today
          </Badge>
        ) : (
          <Badge variant="outline">Scheduled</Badge>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
        <Badge variant="secondary" className="h-5 font-normal">
          {projectName}
        </Badge>
        <span>{cadenceText}</span>
        {overdueDays > 0 && <span>· Due {formatShortDate(revision.nextDate, today)}</span>}
      </div>

      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
        <Button type="button" size="sm" variant={isPracticing ? 'secondary' : 'default'} onClick={onTogglePractice}>
          {isPracticing ? 'Close practice' : 'Practice'}
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={() => onOpenChat(chat.id)}>
          <BookOpen aria-hidden="true" />
          Open topic
        </Button>
        {overdueDays > 0 && (
          <Button type="button" size="sm" variant="ghost" onClick={() => onReschedule(today)}>
            <RotateCcw aria-hidden="true" />
            Move to today
          </Button>
        )}
        <Popover open={isRescheduling} onOpenChange={onRescheduleOpenChange}>
          <PopoverTrigger asChild>
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              aria-label={`Reschedule ${title}`}
              title="Reschedule or unschedule"
              className="ml-auto text-muted-foreground hover:text-foreground"
            >
              <CalendarClock aria-hidden="true" />
            </Button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-64 p-3">
            <div className="flex flex-col gap-2.5">
              <p className="text-xs font-medium text-foreground">Move revision date</p>
              <div className="grid grid-cols-2 gap-1.5">
                {quickDates.map((quick) => (
                  <Button
                    key={quick.label}
                    type="button"
                    size="xs"
                    variant={revision.nextDate === quick.date ? 'secondary' : 'outline'}
                    onClick={() => onReschedule(quick.date)}
                  >
                    {quick.label}
                  </Button>
                ))}
              </div>
              <form
                className="flex items-center gap-1.5"
                onSubmit={(event) => {
                  event.preventDefault()
                  if (isValidDateKey(dateInput)) onReschedule(dateInput)
                }}
              >
                <Input
                  type="date"
                  aria-label={`Custom revision date for ${title}`}
                  value={dateInput}
                  onChange={(event) => setDateInput(event.target.value)}
                />
                <Button type="submit" size="sm" variant="outline" disabled={!isValidDateKey(dateInput)}>
                  Set
                </Button>
              </form>
              <Button
                type="button"
                size="xs"
                variant="ghost"
                className="justify-start text-destructive hover:bg-destructive/10 hover:text-destructive"
                onClick={onClearSchedule}
              >
                <Trash2 aria-hidden="true" />
                Remove from schedule
              </Button>
            </div>
          </PopoverContent>
        </Popover>
      </div>

      {isPracticing && (
        <RevisionLesson chat={chat}>
          <div className="mt-0.5 rounded-lg border bg-muted/40 p-2.5">
            <p className="mb-2 text-xs font-medium text-muted-foreground">How well did you recall the whole topic?</p>
            <div className="grid grid-cols-4 gap-1.5">
              {options.map((option) => (
                <button
                  key={option.rating}
                  type="button"
                  title={option.hint}
                  onClick={() => onRate(option.rating)}
                  className={cn(
                    'flex flex-col items-center justify-center rounded-lg border bg-background px-1.5 py-1.5 text-center transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/50 cursor-pointer',
                    RATING_BUTTON_CLASS[option.rating],
                  )}
                >
                  <span className="text-xs font-medium text-foreground">{option.label}</span>
                  <span className="text-[11px] text-muted-foreground tabular-nums">{formatInterval(option.intervalDays)}</span>
                </button>
              ))}
            </div>
          </div>
        </RevisionLesson>
      )}
    </div>
  )
}

/** Month calendar and spaced-repetition queue for reviewing learned topics. */
export function RevisionCalendar({ workspace, today, initialDate, onOpenChat, onStartNewChat, dispatch }) {
  const startDate = initialDate || today
  const [month, setMonth] = useState(() => {
    const parsed = parseDateKey(startDate)
    return { year: parsed.year, month: parsed.month }
  })
  const [selectedDate, setSelectedDate] = useState(startDate)
  const [projectFilter, setProjectFilter] = useState('all')
  const [practiceId, setPracticeId] = useState(null)
  const [rescheduleChatId, setRescheduleChatId] = useState(null)
  const [feedback, setFeedback] = useState(null)

  useEffect(() => {
    if (!initialDate) return
    const parsed = parseDateKey(initialDate)
    setSelectedDate(initialDate)
    setMonth({ year: parsed.year, month: parsed.month })
    setPracticeId(null)
    setRescheduleChatId(null)
  }, [initialDate])

  useEffect(() => {
    if (projectFilter !== 'all' && !workspace.projects.some((project) => project.id === projectFilter)) {
      setProjectFilter('all')
    }
  }, [projectFilter, workspace.projects])

  const hasAnyTopics = useMemo(() => workspace.chats.some((chat) => chat.exchanges.length > 0), [workspace.chats])
  const index = useMemo(
    () => buildCalendarIndex(workspace, today, { projectId: projectFilter === 'all' ? null : projectFilter }),
    [workspace, today, projectFilter],
  )
  const cells = useMemo(() => monthGrid(month.year, month.month), [month.year, month.month])
  const monthRevised = useMemo(
    () => monthCompletedCount(index.byDate, month.year, month.month),
    [index.byDate, month.year, month.month],
  )

  const { days, streak } = revisionActivity(index.byDate, today)
  const selectedBucket = index.byDate.get(selectedDate) ?? { due: [], completed: [] }
  const showOverdueSection = selectedDate === today && index.overdue.length > 0
  const unscheduledTargetDate = selectedDate >= today ? selectedDate : today

  const preview = selectedDate === today && !index.dueCount && !selectedBucket.completed.length ? index.upcoming[0] : null
  const firstTopic = (showOverdueSection && index.overdue[0]) || selectedBucket.due[0]
  const activePracticeId = practiceId === null ? firstTopic?.chat.id : practiceId

  function jumpToDate(date) {
    const parsed = parseDateKey(date)
    setSelectedDate(date)
    setMonth({ year: parsed.year, month: parsed.month })
    setPracticeId(null)
    setRescheduleChatId(null)
  }

  function handleRate(item, rating) {
    const updated = completeRevision(item.revision, rating, today)
    dispatch({ type: 'setRevision', id: item.chat.id, revision: updated })
    setPracticeId(null)
    setFeedback({
      title: item.title,
      ratingLabel: RATING_META[rating].label,
      nextDate: updated.nextDate,
    })
  }

  function handleReschedule(item, targetDate) {
    const updated = rescheduleRevision(item.revision, targetDate, today)
    dispatch({ type: 'setRevision', id: item.chat.id, revision: updated })
    setRescheduleChatId(null)
    setPracticeId(null)
  }

  function handleClearSchedule(item) {
    dispatch({ type: 'setRevision', id: item.chat.id, revision: null })
    setRescheduleChatId(null)
    setPracticeId(null)
  }

  function handleScheduleUnscheduled(item) {
    const intervalDays = Math.max(1, diffDays(today, unscheduledTargetDate))
    dispatch({
      type: 'setRevision',
      id: item.chat.id,
      revision: createRevisionSchedule(today, { nextDate: unscheduledTargetDate, intervalDays }),
    })
  }

  function handleScheduleAll() {
    dispatch({
      type: 'setRevisions',
      entries: spreadSchedules(
        index.unscheduled.map((item) => item.chat),
        today,
      ),
    })
  }

  const subtitleParts = []
  if (index.overdue.length > 0) subtitleParts.push(`${index.overdue.length} overdue`)
  if (index.dueToday.length > 0) subtitleParts.push(`${index.dueToday.length} due today`)
  const subtitle =
    !hasAnyTopics
      ? 'No topics yet'
      : subtitleParts.length > 0
        ? subtitleParts.join(' · ')
        : 'Nothing due today'

  return (
    <div data-slot="revision-calendar" className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-foreground">Revision Calendar</h2>
          <p className="text-sm text-muted-foreground">{subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {workspace.projects.length > 1 && (
            <Select value={projectFilter} onValueChange={(value) => { setProjectFilter(value); setPracticeId(null) }}>
              <SelectTrigger aria-label="Filter by project">
                <SelectValue />
              </SelectTrigger>
              <SelectContent side="bottom" align="end">
                <SelectItem value="all">All projects</SelectItem>
                {workspace.projects.map((project) => (
                  <SelectItem key={project.id} value={project.id}>
                    {project.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <Button type="button" variant="outline" size="sm" onClick={() => jumpToDate(today)}>
            Today
          </Button>
          <div className="flex items-center gap-1 rounded-lg border bg-card p-0.5">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Previous month"
              onClick={() => setMonth((prev) => shiftMonth(prev, -1))}
            >
              <ChevronLeft aria-hidden="true" />
            </Button>
            <span className="min-w-36 px-2 text-center text-sm font-medium text-foreground tabular-nums">
              {formatMonthTitle(month.year, month.month)}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Next month"
              onClick={() => setMonth((prev) => shiftMonth(prev, 1))}
            >
              <ChevronRight aria-hidden="true" />
            </Button>
          </div>
        </div>
      </header>

      <section aria-label="Revision summary" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <button
          type="button"
          onClick={() => jumpToDate(index.overdue[0]?.revision.nextDate ?? today)}
          className={cn(
            'flex flex-col gap-1 rounded-xl border bg-card p-3.5 text-left transition-colors hover:bg-accent/50 outline-none focus-visible:ring-2 focus-visible:ring-ring/50 cursor-pointer',
            index.overdue.length > 0 && 'border-[color-mix(in_oklch,var(--marker-red)_30%,transparent)]',
          )}
        >
          <span className="text-xs font-medium text-muted-foreground">Overdue</span>
          <span
            className={cn(
              'text-2xl font-semibold tracking-tight tabular-nums',
              index.overdue.length > 0 ? 'text-[var(--marker-red)]' : 'text-foreground',
            )}
          >
            {index.overdue.length}
          </span>
          <span className="text-xs text-muted-foreground">
            {index.overdue.length > 0 ? `Oldest: ${formatShortDate(index.overdue[0].revision.nextDate, today)}` : 'None overdue'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => jumpToDate(today)}
          className={cn(
            'flex flex-col gap-1 rounded-xl border bg-card p-3.5 text-left transition-colors hover:bg-accent/50 outline-none focus-visible:ring-2 focus-visible:ring-ring/50 cursor-pointer',
            index.dueToday.length > 0 && 'border-[color-mix(in_oklch,var(--marker-blue)_30%,transparent)]',
          )}
        >
          <span className="text-xs font-medium text-muted-foreground">Due today</span>
          <span
            className={cn(
              'text-2xl font-semibold tracking-tight tabular-nums',
              index.dueToday.length > 0 ? 'text-[var(--marker-blue)]' : 'text-foreground',
            )}
          >
            {index.dueToday.length}
          </span>
          <span className="text-xs text-muted-foreground">
            {index.dueToday.length > 0 ? 'Due for review' : 'Nothing due'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => index.upcoming[0] && jumpToDate(index.upcoming[0].revision.nextDate)}
          disabled={index.upcoming.length === 0}
          className="flex flex-col gap-1 rounded-xl border bg-card p-3.5 text-left transition-colors hover:bg-accent/50 disabled:cursor-default disabled:hover:bg-card outline-none focus-visible:ring-2 focus-visible:ring-ring/50 cursor-pointer"
        >
          <span className="text-xs font-medium text-muted-foreground">Next 7 days</span>
          <span className="text-2xl font-semibold tracking-tight text-foreground tabular-nums">{index.upcomingWeekCount}</span>
          <span className="text-xs text-muted-foreground">
            {index.upcoming[0] ? `Next: ${formatShortDate(index.upcoming[0].revision.nextDate, today)}` : 'None upcoming'}
          </span>
        </button>

        <div
          className={cn(
            'flex flex-col gap-1 rounded-xl border bg-card p-3.5 text-left',
            monthRevised > 0 && 'border-[color-mix(in_oklch,var(--marker-green)_30%,transparent)]',
          )}
        >
          <span className="text-xs font-medium text-muted-foreground">
            Revised in {shortMonthName(month.year, month.month)}
          </span>
          <span
            className={cn(
              'text-2xl font-semibold tracking-tight tabular-nums',
              monthRevised > 0 ? 'text-[var(--marker-green)]' : 'text-foreground',
            )}
          >
            {monthRevised}
          </span>
          <span className="text-xs text-muted-foreground">
            {monthRevised === 1 ? '1 review' : `${monthRevised} reviews`}
          </span>
        </div>
      </section>

      <section aria-label="Revision activity" className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted-foreground">
        <span>{days.filter(Boolean).length} of the last 7 days revised</span>
        <div className="flex grow gap-1.5 max-sm:order-last max-sm:w-full" aria-hidden="true">
          {days.map((done, i) => (
            <span key={i} className={cn('h-1.5 flex-1 rounded-full', done ? 'bg-[var(--marker-green)]' : 'bg-muted')} />
          ))}
        </div>
        <span className="ml-auto font-medium text-foreground">{streak}-day streak</span>
      </section>

      {!hasAnyTopics ? (
        <section className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed bg-card px-6 py-12 text-center">
          <div className="flex size-11 items-center justify-center rounded-full bg-secondary text-foreground">
            <CalendarIcon aria-hidden="true" className="size-5" />
          </div>
          <div className="max-w-md space-y-1">
            <h3 className="text-base font-medium text-foreground">No topics scheduled yet</h3>
            <p className="text-sm text-muted-foreground">
              Your first review is the day after you start a topic. Your recall ratings set the next dates.
            </p>
          </div>
          <Button type="button" className="mt-1" onClick={onStartNewChat}>
            New chat
          </Button>
        </section>
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
          <section aria-label="Monthly calendar" className="flex flex-col gap-3">
            <div className="grid grid-cols-7 px-1 text-center text-xs font-medium text-muted-foreground">
              {WEEKDAYS.map((day) => (
                <div key={day} className="py-1.5">
                  {day}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-px overflow-hidden rounded-xl border bg-border shadow-xs">
              {cells.map((cell) => {
                const bucket = index.byDate.get(cell.date)
                const due = bucket?.due ?? []
                const completed = bucket?.completed ?? []
                const isToday = cell.date === today
                const isSelected = cell.date === selectedDate

                const chips = [
                  ...due.map((item) => ({
                    key: `due-${item.chat.id}`,
                    label: item.title,
                    tone: chipToneForItem(item, today),
                    completed: false,
                  })),
                  ...completed.map((entry, idx) => ({
                    key: `done-${entry.chat.id}-${idx}`,
                    label: entry.title,
                    tone: 'green',
                    completed: true,
                  })),
                ]

                const labelParts = [formatFullDate(cell.date)]
                if (due.length > 0) labelParts.push(`${due.length} scheduled`)
                if (completed.length > 0) labelParts.push(`${completed.length} revised`)

                return (
                  <button
                    key={cell.date}
                    type="button"
                    aria-label={labelParts.join(', ')}
                    aria-pressed={isSelected}
                    onClick={() => jumpToDate(cell.date)}
                    className={cn(
                      'flex min-h-14 flex-col items-stretch p-1.5 text-left transition-colors outline-none focus-visible:z-10 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring cursor-pointer sm:min-h-20 sm:p-2',
                      cell.inMonth ? 'bg-card hover:bg-accent' : 'bg-background hover:bg-muted',
                      isSelected && 'bg-accent/70 ring-2 ring-inset ring-foreground/30',
                    )}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className={cn(
                          'inline-flex size-6 items-center justify-center rounded-full text-xs font-medium tabular-nums',
                          isToday
                            ? 'bg-primary font-semibold text-primary-foreground'
                            : cell.inMonth
                              ? 'text-foreground'
                              : 'text-muted-foreground/60',
                        )}
                      >
                        {cell.day}
                      </span>
                    </div>

                    {chips.length > 0 && (
                      <>
                        <div className="mt-1.5 hidden flex-col gap-1 sm:flex">
                          {chips.slice(0, 2).map((chip) => (
                            <span
                              key={chip.key}
                              className={cn(
                                'flex items-center gap-1 truncate rounded-md border px-1.5 py-0.5 text-[11px] font-medium leading-tight',
                                TONE_BADGE[chip.tone],
                              )}
                            >
                              {chip.completed && <Check aria-hidden="true" className="size-2.5 shrink-0" />}
                              <span className="truncate">{chip.label}</span>
                            </span>
                          ))}
                          {chips.length > 2 && (
                            <span className="px-1 text-[10px] font-medium text-muted-foreground">
                              +{chips.length - 2} more
                            </span>
                          )}
                        </div>
                        <div className="mt-auto flex flex-wrap gap-1 pt-1 sm:hidden">
                          {chips.slice(0, 4).map((chip) => (
                            <span
                              key={chip.key}
                              className={cn(
                                'size-1.5 rounded-full',
                                chip.tone === 'red'
                                  ? 'bg-[var(--marker-red)]'
                                  : chip.tone === 'blue'
                                    ? 'bg-[var(--marker-blue)]'
                                    : chip.tone === 'green'
                                      ? 'bg-[var(--marker-green)]'
                                      : 'bg-muted-foreground/60',
                              )}
                            />
                          ))}
                        </div>
                      </>
                    )}
                  </button>
                )
              })}
            </div>

            <div className="flex flex-wrap items-center gap-4 px-1 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2 rounded-full bg-[var(--marker-red)]" aria-hidden="true" />
                Overdue
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2 rounded-full bg-[var(--marker-blue)]" aria-hidden="true" />
                Due today
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2 rounded-full bg-muted-foreground/60" aria-hidden="true" />
                Scheduled
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2 rounded-full bg-[var(--marker-green)]" aria-hidden="true" />
                Revised
              </span>
            </div>
          </section>

          <aside aria-label="Day revision details" className="order-first flex min-w-0 flex-col gap-4 lg:order-last">
            <div className="flex items-center justify-between gap-2 border-b pb-3">
              <div className="flex items-center gap-2">
                <h3 className="text-base font-semibold text-foreground">{formatFullDate(selectedDate)}</h3>
                {selectedDate === today && <Badge variant="secondary">Today</Badge>}
              </div>
              {selectedDate !== today && (
                <Button type="button" size="xs" variant="ghost" onClick={() => jumpToDate(today)}>
                  Back to today
                </Button>
              )}
            </div>

            {feedback && (
              <div
                role="status"
                className="flex items-start justify-between gap-2 rounded-xl border border-[color-mix(in_oklch,var(--marker-green)_30%,transparent)] bg-[color-mix(in_oklch,var(--marker-green)_10%,transparent)] p-3 text-xs"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="font-medium text-foreground">
                    Marked “{feedback.title}” as {feedback.ratingLabel}
                  </p>
                  <p className="text-muted-foreground">
                    Next revision on {formatShortDate(feedback.nextDate, today)}.{' '}
                    <button
                      type="button"
                      onClick={() => jumpToDate(feedback.nextDate)}
                      className="font-medium text-foreground underline underline-offset-2 cursor-pointer"
                    >
                      Jump to date
                    </button>
                  </p>
                </div>
                <Button
                  type="button"
                  size="icon-xs"
                  variant="ghost"
                  aria-label="Dismiss confirmation"
                  onClick={() => setFeedback(null)}
                >
                  <X aria-hidden="true" />
                </Button>
              </div>
            )}

            {showOverdueSection && (
              <div className="flex flex-col gap-2.5">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-medium tracking-wide text-[var(--marker-red)] uppercase">
                    Overdue ({index.overdue.length})
                  </h4>
                </div>
                {index.overdue.map((item) => (
                  <TopicRevisionCard
                    key={item.chat.id}
                    item={item}
                    today={today}
                    overdueDays={diffDays(item.revision.nextDate, today)}
                    isPracticing={activePracticeId === item.chat.id}
                    isRescheduling={rescheduleChatId === item.chat.id}
                    onTogglePractice={() => setPracticeId(activePracticeId === item.chat.id ? false : item.chat.id)}
                    onRescheduleOpenChange={(open) => setRescheduleChatId(open ? item.chat.id : null)}
                    onOpenChat={onOpenChat}
                    onRate={(rating) => handleRate(item, rating)}
                    onReschedule={(date) => handleReschedule(item, date)}
                    onClearSchedule={() => handleClearSchedule(item)}
                  />
                ))}
              </div>
            )}

            {selectedBucket.due.length > 0 && (
              <div className="flex flex-col gap-2.5">
                <h4 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                  {selectedDate === today ? `Due today (${selectedBucket.due.length})` : `Scheduled (${selectedBucket.due.length})`}
                </h4>
                {selectedBucket.due.map((item) => (
                  <TopicRevisionCard
                    key={item.chat.id}
                    item={item}
                    today={today}
                    overdueDays={item.revision.nextDate < today ? diffDays(item.revision.nextDate, today) : 0}
                    isPracticing={activePracticeId === item.chat.id}
                    isRescheduling={rescheduleChatId === item.chat.id}
                    onTogglePractice={() => setPracticeId(activePracticeId === item.chat.id ? false : item.chat.id)}
                    onRescheduleOpenChange={(open) => setRescheduleChatId(open ? item.chat.id : null)}
                    onOpenChat={onOpenChat}
                    onRate={(rating) => handleRate(item, rating)}
                    onReschedule={(date) => handleReschedule(item, date)}
                    onClearSchedule={() => handleClearSchedule(item)}
                  />
                ))}
              </div>
            )}

            {selectedBucket.completed.length > 0 && (
              <div className="flex flex-col gap-2">
                <h4 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                  Revised on {formatShortDate(selectedDate, today)} ({selectedBucket.completed.length})
                </h4>
                {selectedBucket.completed.map((entry, idx) => (
                  <div
                    key={`${entry.chat.id}-${idx}`}
                    className="flex items-center justify-between gap-2 rounded-xl border bg-card px-3 py-2.5"
                  >
                    <div className="flex min-w-0 items-start gap-2">
                      <span
                        className={cn(
                          'mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full border',
                          TONE_BADGE.green,
                        )}
                      >
                        <Check aria-hidden="true" className="size-3" />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-foreground">{entry.title}</p>
                        <p className="text-xs text-muted-foreground">
                          {RATING_META[entry.rating]?.label ?? entry.rating} · Next {formatShortDate(entry.nextDate, today)}
                        </p>
                      </div>
                    </div>
                    <Button type="button" size="xs" variant="outline" onClick={() => onOpenChat(entry.chat.id)}>
                      Open
                    </Button>
                  </div>
                ))}
              </div>
            )}

            {preview && (
              <div className="min-w-0 space-y-3 rounded-xl border bg-card p-3">
                <p className="text-xs text-muted-foreground">Optional practice · Due {formatShortDate(preview.revision.nextDate, today)}</p>
                <button className="text-left text-sm font-medium hover:underline" onClick={() => onOpenChat(preview.chat.id)}>
                  {preview.title}
                </button>
                <RevisionLesson key={preview.chat.id} chat={preview.chat}>
                  <p className="text-xs text-muted-foreground">Your scheduled review stays on {formatFullDate(preview.revision.nextDate)}.</p>
                </RevisionLesson>
              </div>
            )}

            {!preview && !showOverdueSection && selectedBucket.due.length === 0 && selectedBucket.completed.length === 0 && (
              <div className="rounded-xl border border-dashed bg-card/60 px-4 py-6 text-center">
                <p className="text-sm font-medium text-foreground">No revisions {selectedDate === today ? 'today' : 'on ' + formatShortDate(selectedDate, today)}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {index.unscheduled.length ? 'Schedule a topic below or pick another day.' : 'Pick a marked day to review a topic.'}
                </p>
              </div>
            )}

            {index.unscheduled.length > 0 && (
              <div className="flex flex-col gap-2.5 border-t pt-4">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                    Unscheduled topics ({index.unscheduled.length})
                  </h4>
                  <Button type="button" size="xs" variant="outline" onClick={handleScheduleAll}>
                    <CalendarPlus aria-hidden="true" />
                    Schedule all
                  </Button>
                </div>
                <div className="flex flex-col gap-2">
                  {index.unscheduled.map((item) => (
                    <div
                      key={item.chat.id}
                      className="flex items-center justify-between gap-2 rounded-xl border bg-card px-3 py-2"
                    >
                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() => onOpenChat(item.chat.id)}
                          className="block max-w-full truncate text-left text-sm font-medium text-foreground hover:underline"
                        >
                          {item.title}
                        </button>
                        <span className="text-xs text-muted-foreground">{item.projectName}</span>
                      </div>
                      <Button
                        type="button"
                        size="xs"
                        variant="secondary"
                        onClick={() => handleScheduleUnscheduled(item)}
                        title={`Schedule for ${formatShortDate(unscheduledTargetDate, today)}`}
                      >
                        Schedule
                      </Button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </aside>
        </div>
      )}
    </div>
  )
}
