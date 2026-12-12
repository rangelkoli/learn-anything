import assert from 'node:assert/strict'
import test from 'node:test'
import {
  revisionActivity,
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
  localDateKey,
  monthCompletedCount,
  monthGrid,
  nextIntervalDays,
  parseDateKey,
  previewRatings,
  rescheduleRevision,
  revisionStatus,
  shiftMonth,
  spreadSchedules,
} from './revision.js'

test('date key validation rejects malformed or impossible calendar dates and accepts leap days', () => {
  assert.equal(isValidDateKey('2026-12-11'), true)
  assert.equal(isValidDateKey('2024-02-29'), true)
  assert.equal(isValidDateKey('2026-02-29'), false)
  assert.equal(isValidDateKey('2026-02-30'), false)
  assert.equal(isValidDateKey('2026-13-01'), false)
  assert.equal(isValidDateKey('2026-12-1'), false)
  assert.equal(isValidDateKey(null), false)

  assert.deepEqual(parseDateKey('2026-12-11'), { year: 2026, month: 12, day: 11 })
  assert.throws(() => parseDateKey('2026-02-30'), /Invalid date key/)
})

test('localDateKey formats the local calendar date', () => {
  const local = new Date(2026, 11, 5, 23, 55, 0)
  assert.equal(localDateKey(local), '2026-12-05')
})

test('addDays and diffDays stay exact across month, year, leap-day, and DST boundaries', () => {
  assert.equal(addDays('2026-03-07', 1), '2026-03-08')
  assert.equal(addDays('2026-03-07', 2), '2026-03-09')
  assert.equal(addDays('2026-12-31', 1), '2027-01-01')
  assert.equal(addDays('2024-02-28', 1), '2024-02-29')
  assert.equal(addDays('2026-01-01', -1), '2025-12-31')

  assert.equal(diffDays('2026-12-11', '2026-12-11'), 0)
  assert.equal(diffDays('2026-12-11', '2026-12-14'), 3)
  assert.equal(diffDays('2026-12-14', '2026-12-11'), -3)
})

test('shiftMonth and monthGrid build full Sun-Sat weeks with no empty trailing week', () => {
  assert.deepEqual(shiftMonth({ year: 2026, month: 12 }, 1), { year: 2027, month: 1 })
  assert.deepEqual(shiftMonth({ year: 2026, month: 1 }, -1), { year: 2025, month: 12 })

  const feb2026 = monthGrid(2026, 2)
  assert.equal(feb2026.length, 28)
  assert.equal(feb2026[0].date, '2026-02-01')
  assert.equal(feb2026.at(-1).date, '2026-02-28')
  assert.ok(feb2026.every((cell) => cell.inMonth))

  const dec2026 = monthGrid(2026, 12)
  assert.equal(dec2026.length, 35)
  assert.equal(dec2026[0].date, '2026-11-29')
  assert.equal(dec2026[0].inMonth, false)
  assert.equal(dec2026[2].date, '2026-12-01')
  assert.equal(dec2026[2].inMonth, true)
  assert.equal(dec2026.at(-1).date, '2027-01-02')
  assert.equal(dec2026.at(-1).inMonth, false)
})

test('date and interval formatting helpers return readable labels', () => {
  assert.equal(formatMonthTitle(2026, 12), 'December 2026')
  assert.equal(formatFullDate('2026-12-11'), 'Friday, Dec 11')
  assert.equal(formatShortDate('2026-12-11', '2026-12-11'), 'Today')
  assert.equal(formatShortDate('2026-12-12', '2026-12-11'), 'Tomorrow')
  assert.equal(formatShortDate('2026-12-10', '2026-12-11'), 'Yesterday')
  assert.equal(formatShortDate('2026-12-20', '2026-12-11'), 'Dec 20')
  assert.equal(formatShortDate('2027-01-05', '2026-12-11'), 'Jan 5, 2027')

  assert.equal(formatInterval(1), '1d')
  assert.equal(formatInterval(7), '1w')
  assert.equal(formatInterval(14), '2w')
  assert.equal(formatInterval(10), '10d')
  assert.equal(formatInterval(30), '1mo')
  assert.equal(formatInterval(365), '1y')
})

test('spaced-repetition progression handles again, hard, good, easy, ease bounds, and history cap', () => {
  const initial = createRevisionSchedule('2026-12-10')
  assert.deepEqual(initial, {
    nextDate: '2026-12-11',
    intervalDays: 1,
    ease: 2.5,
    repetitions: 0,
    lastReviewedAt: null,
    history: [],
  })

  assert.deepEqual(
    previewRatings(initial, '2026-12-11').map(({ rating, intervalDays, nextDate }) => ({ rating, intervalDays, nextDate })),
    [
      { rating: 'again', intervalDays: 1, nextDate: '2026-12-12' },
      { rating: 'hard', intervalDays: 1, nextDate: '2026-12-12' },
      { rating: 'good', intervalDays: 3, nextDate: '2026-12-14' },
      { rating: 'easy', intervalDays: 5, nextDate: '2026-12-16' },
    ],
  )

  const afterFirstGood = completeRevision(initial, 'good', '2026-12-11')
  assert.equal(afterFirstGood.intervalDays, 3)
  assert.equal(afterFirstGood.repetitions, 1)
  assert.equal(afterFirstGood.ease, 2.5)
  assert.equal(afterFirstGood.nextDate, '2026-12-14')
  assert.equal(afterFirstGood.lastReviewedAt, '2026-12-11')

  const afterSecondGood = completeRevision(afterFirstGood, 'good', '2026-12-14')
  assert.equal(afterSecondGood.intervalDays, 7)
  assert.equal(afterSecondGood.repetitions, 2)
  assert.equal(afterSecondGood.nextDate, '2026-12-21')

  const afterThirdGood = completeRevision(afterSecondGood, 'good', '2026-12-21')
  assert.equal(afterThirdGood.intervalDays, 18)
  assert.equal(afterThirdGood.repetitions, 3)

  const afterEasy = completeRevision(afterFirstGood, 'easy', '2026-12-14')
  assert.equal(afterEasy.intervalDays, 14)
  assert.equal(afterEasy.ease, 2.65)

  const afterHard = completeRevision(afterSecondGood, 'hard', '2026-12-21')
  assert.equal(afterHard.intervalDays, 8)
  assert.equal(afterHard.ease, 2.35)

  const forgotten = completeRevision(afterThirdGood, 'again', '2027-01-08')
  assert.equal(forgotten.repetitions, 0)
  assert.equal(forgotten.intervalDays, 1)
  assert.equal(forgotten.ease, 2.3)
  assert.equal(forgotten.nextDate, '2027-01-09')

  let floored = { ...initial, ease: 1.35 }
  floored = completeRevision(floored, 'again', '2026-12-11')
  assert.equal(floored.ease, 1.3)

  let capped = { ...initial, ease: 2.95 }
  capped = completeRevision(capped, 'easy', '2026-12-11')
  assert.equal(capped.ease, 3.0)

  let longHistory = initial
  for (let i = 0; i < 105; i += 1) {
    longHistory = completeRevision(longHistory, 'good', addDays('2026-01-01', i))
  }
  assert.equal(longHistory.history.length, 100)
  assert.equal(longHistory.history[0].date, addDays('2026-01-01', 5))
  assert.ok(nextIntervalDays(longHistory, 'good') <= 365)
})

test('rescheduleRevision, revisionStatus, and spreadSchedules behave consistently', () => {
  const fromNull = rescheduleRevision(null, '2026-12-15', '2026-12-11')
  assert.equal(fromNull.nextDate, '2026-12-15')
  assert.equal(fromNull.intervalDays, 4)

  const moved = rescheduleRevision({ ...fromNull, ease: 2.6, repetitions: 2 }, '2026-12-20', '2026-12-11')
  assert.equal(moved.nextDate, '2026-12-20')
  assert.equal(moved.ease, 2.6)
  assert.equal(moved.repetitions, 2)

  assert.equal(revisionStatus(null, '2026-12-11'), 'unscheduled')
  assert.equal(revisionStatus({ nextDate: '2026-12-10' }, '2026-12-11'), 'overdue')
  assert.equal(revisionStatus({ nextDate: '2026-12-11' }, '2026-12-11'), 'due')
  assert.equal(revisionStatus({ nextDate: '2026-12-12' }, '2026-12-11'), 'upcoming')

  const spread = spreadSchedules([{ id: 'c1' }, { id: 'c2' }, { id: 'c3' }], '2026-12-11')
  assert.deepEqual(
    spread.map(({ id, revision }) => ({ id, nextDate: revision.nextDate, intervalDays: revision.intervalDays })),
    [
      { id: 'c1', nextDate: '2026-12-11', intervalDays: 1 },
      { id: 'c2', nextDate: '2026-12-12', intervalDays: 1 },
      { id: 'c3', nextDate: '2026-12-13', intervalDays: 2 },
    ],
  )
})

test('buildCalendarIndex groups overdue, due, upcoming, completed, unscheduled, and supports project filtering', () => {
  const mkChat = (id, projectId, title, revision, exchanges = [{ id: `${id}-e`, messages: [{ role: 'user', content: title }] }]) => ({
    id,
    projectId,
    title,
    revision,
    exchanges,
    selectedId: exchanges[0]?.id ?? null,
  })

  const workspace = {
    projects: [
      { id: 'p1', name: 'Physics' },
      { id: 'p2', name: 'Math' },
    ],
    chats: [
      mkChat('c-empty', 'p1', 'Blank', null, []),
      mkChat('c-over-old', 'p1', 'Entropy', { nextDate: '2026-12-07', intervalDays: 1, ease: 2.5, repetitions: 0, lastReviewedAt: null, history: [] }),
      mkChat('c-over-new', 'p2', 'Eigenvalues', { nextDate: '2026-12-10', intervalDays: 3, ease: 2.5, repetitions: 1, lastReviewedAt: '2026-12-07', history: [{ date: '2026-12-07', rating: 'good', intervalDays: 3 }] }),
      mkChat('c-due', 'p1', 'Quantum tunneling', { nextDate: '2026-12-11', intervalDays: 7, ease: 2.5, repetitions: 2, lastReviewedAt: '2026-12-04', history: [{ date: '2026-12-04', rating: 'good', intervalDays: 7 }] }),
      mkChat('c-soon', 'p2', 'Integrals', { nextDate: '2026-12-15', intervalDays: 4, ease: 2.5, repetitions: 1, lastReviewedAt: '2026-12-11', history: [{ date: '2026-12-11', rating: 'good', intervalDays: 4 }] }),
      mkChat('c-later', 'p1', 'Relativity', { nextDate: '2026-12-25', intervalDays: 14, ease: 2.65, repetitions: 2, lastReviewedAt: '2026-11-30', history: [{ date: '2026-11-30', rating: 'easy', intervalDays: 14 }] }),
      mkChat('c-unscheduled', 'p2', 'Topology', null),
    ],
  }

  const all = buildCalendarIndex(workspace, '2026-12-11')
  assert.deepEqual(all.overdue.map((item) => item.chat.id), ['c-over-old', 'c-over-new'])
  assert.deepEqual(all.dueToday.map((item) => item.chat.id), ['c-due'])
  assert.deepEqual(all.upcoming.map((item) => item.chat.id), ['c-soon', 'c-later'])
  assert.deepEqual(all.unscheduled.map((item) => item.chat.id), ['c-unscheduled'])
  assert.equal(all.dueCount, 3)
  assert.equal(all.upcomingWeekCount, 1)
  assert.equal(all.byDate.get('2026-12-11').due.length, 1)
  assert.equal(all.byDate.get('2026-12-11').completed.length, 1)
  assert.equal(monthCompletedCount(all.byDate, 2026, 12), 3)
  assert.equal(monthCompletedCount(all.byDate, 2026, 11), 1)

  const physicsOnly = buildCalendarIndex(workspace, '2026-12-11', { projectId: 'p1' })
  assert.equal(physicsOnly.dueCount, 2)
  assert.equal(physicsOnly.unscheduled.length, 0)
  assert.equal(physicsOnly.upcoming.length, 1)
  assert.equal(physicsOnly.upcomingWeekCount, 0)
  assert.equal(monthCompletedCount(physicsOnly.byDate, 2026, 12), 1)
})

test('activity counts revised days once and keeps the streak until today ends', () => {
  const byDate = new Map([
    ['2026-12-30', { completed: [{}] }],
    ['2026-12-31', { completed: [{}, {}] }],
    ['2027-01-01', { completed: [] }],
  ])
  assert.deepEqual(revisionActivity(byDate, '2027-01-01'), {
    days: [false, false, false, false, true, true, false],
    streak: 2,
  })
  assert.equal(revisionActivity(byDate, '2027-01-02').streak, 0)
  assert.equal(revisionActivity(byDate, '2026-12-31').streak, 2)
})
