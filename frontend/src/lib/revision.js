import { chatLabels } from './workspace-state.js'

/**
 * @typedef {'again' | 'hard' | 'good' | 'easy'} RevisionRating
 * @typedef {{ date: string, rating: RevisionRating, intervalDays: number }} RevisionLogEntry
 * @typedef {{
 *   nextDate: string,
 *   intervalDays: number,
 *   ease: number,
 *   repetitions: number,
 *   lastReviewedAt: string | null,
 *   history: RevisionLogEntry[],
 * }} RevisionSchedule
 */

export const REVISION_RATINGS = ['again', 'hard', 'good', 'easy']

export const RATING_META = {
  again: { label: 'Again', hint: 'Forgot it' },
  hard: { label: 'Hard', hint: 'Took effort' },
  good: { label: 'Good', hint: 'Recalled well' },
  easy: { label: 'Easy', hint: 'Effortless' },
}

const DATE_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/
const DAY_MS = 24 * 60 * 60 * 1000
const MIN_EASE = 1.3
const MAX_EASE = 3.0
const DEFAULT_EASE = 2.5
const MAX_HISTORY = 100
const EASE_DELTA = { again: -0.2, hard: -0.15, good: 0, easy: 0.15 }

const pad2 = (value) => String(value).padStart(2, '0')
const formatUtcParts = (date) => `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`

/** Checks whether `value` is a valid `YYYY-MM-DD` calendar date. */
export function isValidDateKey(value) {
  if (typeof value !== 'string') return false
  const match = DATE_KEY_RE.exec(value)
  if (!match) return false
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (month < 1 || month > 12 || day < 1 || day > 31) return false
  const probe = new Date(Date.UTC(year, month - 1, day))
  return probe.getUTCFullYear() === year && probe.getUTCMonth() === month - 1 && probe.getUTCDate() === day
}

/** Parses a `YYYY-MM-DD` key into numeric parts, throwing on invalid calendar dates. */
export function parseDateKey(key) {
  if (!isValidDateKey(key)) throw new Error(`Invalid date key: ${key}`)
  const [, year, month, day] = DATE_KEY_RE.exec(key)
  return { year: Number(year), month: Number(month), day: Number(day) }
}

/** Returns the local calendar date as `YYYY-MM-DD`. */
export function localDateKey(date = new Date()) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
}

/** Adds `days` calendar days to `dateKey` using UTC date math so DST never skips or repeats a day. */
export function addDays(dateKey, days) {
  const { year, month, day } = parseDateKey(dateKey)
  return formatUtcParts(new Date(Date.UTC(year, month - 1, day + days)))
}

/** Returns the whole-day signed difference (`toKey - fromKey`). */
export function diffDays(fromKey, toKey) {
  const from = parseDateKey(fromKey)
  const to = parseDateKey(toKey)
  const fromMs = Date.UTC(from.year, from.month - 1, from.day)
  const toMs = Date.UTC(to.year, to.month - 1, to.day)
  return Math.round((toMs - fromMs) / DAY_MS)
}

/** Shifts `{ year, month }` (where `month` is 1..12) by `delta` months. */
export function shiftMonth({ year, month }, delta) {
  const probe = new Date(Date.UTC(year, month - 1 + delta, 1))
  return { year: probe.getUTCFullYear(), month: probe.getUTCMonth() + 1 }
}

/** Returns full Sun-Sat weeks covering `(year, month)` as `{ date, day, inMonth }` cells. */
export function monthGrid(year, month) {
  const first = new Date(Date.UTC(year, month - 1, 1))
  const startOffset = first.getUTCDay()
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate()
  const endOffset = 6 - new Date(Date.UTC(year, month - 1, daysInMonth)).getUTCDay()
  const totalCells = startOffset + daysInMonth + endOffset

  const cells = []
  for (let index = 0; index < totalCells; index += 1) {
    const cellDate = new Date(Date.UTC(year, month - 1, 1 - startOffset + index))
    const cellYear = cellDate.getUTCFullYear()
    const cellMonth = cellDate.getUTCMonth() + 1
    cells.push({
      date: formatUtcParts(cellDate),
      day: cellDate.getUTCDate(),
      inMonth: cellYear === year && cellMonth === month,
    })
  }
  return cells
}

const MONTH_FORMAT = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const FULL_DATE_FORMAT = new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'short', day: 'numeric', timeZone: 'UTC' })
const SHORT_DATE_FORMAT = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
const SHORT_DATE_WITH_YEAR_FORMAT = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC',
})

const utcDateForKey = (dateKey) => {
  const { year, month, day } = parseDateKey(dateKey)
  return new Date(Date.UTC(year, month - 1, day))
}

export function formatMonthTitle(year, month) {
  return MONTH_FORMAT.format(new Date(Date.UTC(year, month - 1, 1)))
}

export function formatFullDate(dateKey) {
  return FULL_DATE_FORMAT.format(utcDateForKey(dateKey))
}

export function formatShortDate(dateKey, today) {
  const delta = diffDays(today, dateKey)
  if (delta === 0) return 'Today'
  if (delta === 1) return 'Tomorrow'
  if (delta === -1) return 'Yesterday'
  const dateYear = parseDateKey(dateKey).year
  const todayYear = parseDateKey(today).year
  const formatter = dateYear === todayYear ? SHORT_DATE_FORMAT : SHORT_DATE_WITH_YEAR_FORMAT
  return formatter.format(utcDateForKey(dateKey))
}

export function formatInterval(days) {
  if (days < 7) return `${days}d`
  if (days < 30) return days % 7 === 0 ? `${days / 7}w` : `${days}d`
  if (days < 365) return `${Math.round(days / 30)}mo`
  return `${Math.round(days / 365)}y`
}

/** Creates an initial revision schedule starting from `today` or an explicit `nextDate`. */
export function createRevisionSchedule(today, { nextDate, intervalDays = 1 } = {}) {
  const normalizedInterval = Math.max(1, Math.round(intervalDays))
  const resolvedNextDate = nextDate ?? addDays(today, normalizedInterval)
  parseDateKey(resolvedNextDate)
  return {
    nextDate: resolvedNextDate,
    intervalDays: normalizedInterval,
    ease: DEFAULT_EASE,
    repetitions: 0,
    lastReviewedAt: null,
    history: [],
  }
}

/** Computes the next interval in days for `rating` given `schedule`. */
export function nextIntervalDays(schedule, rating) {
  const prev = schedule ?? { intervalDays: 1, ease: DEFAULT_EASE, repetitions: 0 }
  switch (rating) {
    case 'again':
      return 1
    case 'hard':
      return prev.repetitions === 0 ? 1 : Math.max(2, Math.round(prev.intervalDays * 1.2))
    case 'good':
      if (prev.repetitions === 0) return 3
      if (prev.repetitions === 1) return 7
      return Math.min(365, Math.max(prev.intervalDays + 1, Math.round(prev.intervalDays * prev.ease)))
    case 'easy':
      if (prev.repetitions === 0) return 5
      if (prev.repetitions === 1) return 14
      return Math.min(365, Math.max(prev.intervalDays + 2, Math.round(prev.intervalDays * prev.ease * 1.3)))
    default:
      throw new Error(`Unknown revision rating: ${rating}`)
  }
}

/** Returns rating options with calculated next intervals and target dates. */
export function previewRatings(schedule, today) {
  return REVISION_RATINGS.map((rating) => {
    const intervalDays = nextIntervalDays(schedule, rating)
    return {
      rating,
      ...RATING_META[rating],
      intervalDays,
      nextDate: addDays(today, intervalDays),
    }
  })
}

const clampEase = (ease) => Math.round(Math.min(MAX_EASE, Math.max(MIN_EASE, ease)) * 100) / 100

/** Records a completed revision with `rating` on `today` and returns the updated schedule. */
export function completeRevision(schedule, rating, today) {
  if (!REVISION_RATINGS.includes(rating)) throw new Error(`Unknown revision rating: ${rating}`)
  parseDateKey(today)
  const prev = schedule ?? createRevisionSchedule(today)
  const intervalDays = nextIntervalDays(prev, rating)
  const repetitions = rating === 'again' ? 0 : prev.repetitions + 1
  const ease = clampEase((prev.ease ?? DEFAULT_EASE) + EASE_DELTA[rating])
  const history = [...(prev.history ?? []), { date: today, rating, intervalDays }].slice(-MAX_HISTORY)
  return {
    nextDate: addDays(today, intervalDays),
    intervalDays,
    ease,
    repetitions,
    lastReviewedAt: today,
    history,
  }
}

/** Moves a topic's next revision to `targetDate`, creating a schedule if unscheduled. */
export function rescheduleRevision(schedule, targetDate, today) {
  parseDateKey(targetDate)
  parseDateKey(today)
  if (!schedule) {
    return createRevisionSchedule(today, {
      nextDate: targetDate,
      intervalDays: Math.max(1, diffDays(today, targetDate)),
    })
  }
  return { ...schedule, nextDate: targetDate }
}

/** Returns `'unscheduled' | 'overdue' | 'due' | 'upcoming'`. */
export function revisionStatus(schedule, today) {
  if (!schedule) return 'unscheduled'
  if (schedule.nextDate < today) return 'overdue'
  if (schedule.nextDate === today) return 'due'
  return 'upcoming'
}

/** Spreads unscheduled topics 1 per day starting on `today` so bulk-scheduling stays balanced. */
export function spreadSchedules(chats, today) {
  return chats.map((chat, index) => ({
    id: chat.id,
    revision: createRevisionSchedule(today, {
      nextDate: addDays(today, index),
      intervalDays: Math.max(1, index),
    }),
  }))
}

function ensureBucket(byDate, date) {
  let bucket = byDate.get(date)
  if (!bucket) {
    bucket = { due: [], completed: [] }
    byDate.set(date, bucket)
  }
  return bucket
}

const byNextDateAsc = (a, b) => a.revision.nextDate.localeCompare(b.revision.nextDate)

/** Indexes persisted workspace chats into due/overdue/upcoming queues and a date lookup map. */
export function buildCalendarIndex(workspace, today, { projectId = null } = {}) {
  const labels = chatLabels(workspace.chats)
  const projectNames = new Map(workspace.projects.map((project) => [project.id, project.name]))
  const scheduled = []
  const unscheduled = []
  const overdue = []
  const dueToday = []
  const upcoming = []
  const byDate = new Map()

  for (const chat of workspace.chats) {
    if (chat.exchanges.length === 0) continue
    if (projectId !== null && chat.projectId !== projectId) continue

    const title = labels.get(chat.id)
    const projectName = projectNames.get(chat.projectId) ?? 'General'
    const revision = chat.revision ?? null
    const status = revisionStatus(revision, today)

    if (!revision) {
      unscheduled.push({ chat, title, projectName, revision: null, status })
      continue
    }

    const item = { chat, title, projectName, revision, status }
    scheduled.push(item)
    if (status === 'overdue') overdue.push(item)
    else if (status === 'due') dueToday.push(item)
    else upcoming.push(item)

    ensureBucket(byDate, revision.nextDate).due.push(item)

    for (const entry of revision.history ?? []) {
      ensureBucket(byDate, entry.date).completed.push({
        chat,
        title,
        projectName,
        date: entry.date,
        rating: entry.rating,
        intervalDays: entry.intervalDays,
        nextDate: revision.nextDate,
      })
    }
  }

  overdue.sort(byNextDateAsc)
  upcoming.sort(byNextDateAsc)

  const upcomingWeekCount = upcoming.filter((item) => diffDays(today, item.revision.nextDate) <= 7).length

  return {
    scheduled,
    unscheduled,
    overdue,
    dueToday,
    upcoming,
    dueCount: overdue.length + dueToday.length,
    upcomingWeekCount,
    byDate,
  }
}

/** Counts completed revision entries recorded in `(year, month)`. */
export function monthCompletedCount(byDate, year, month) {
  const prefix = `${year}-${pad2(month)}-`
  let count = 0
  for (const [date, bucket] of byDate.entries()) {
    if (date.startsWith(prefix)) count += bucket.completed.length
  }
  return count
}

export function revisionActivity(byDate, today) {
  const revised = (date) => Boolean(byDate.get(date)?.completed.length)
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6)).map(revised)
  let streak = 0
  let date = revised(today) ? today : addDays(today, -1)
  while (revised(date)) {
    streak++
    date = addDays(date, -1)
  }
  return { days, streak }
}
