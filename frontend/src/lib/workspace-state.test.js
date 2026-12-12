import assert from 'node:assert/strict'
import test from 'node:test'
import { activeChat, chatLabels, chatTitle, hydrateWorkspace, initialWorkspace, workspaceReducer } from './workspace-state.js'

const run = (workspace, ...actions) => actions.reduce(workspaceReducer, workspace)
const exchange = (id) => ({
  id,
  parentId: null,
  threadId: id,
  messages: [{ id: `${id}-q`, role: 'user', content: `ask ${id}` }],
})
const ask = (id) => ({ type: 'save', exchanges: [exchange(id)], selectedId: id })
const newChat = (id, projectId) => ({ type: 'newChat', id, projectId })
const ids = (list) => list.map(({ id }) => id)
const blank = (id, projectId) => ({ id, projectId, title: null, revision: null, exchanges: [], selectedId: null })

function start() {
  const workspace = initialWorkspace()
  return { workspace, general: workspace.projects[0].id, first: workspace.activeChatId }
}

test('the workspace starts with one empty chat in General', () => {
  const { workspace, general } = start()
  assert.equal(workspace.projects[0].name, 'General')
  assert.deepEqual(activeChat(workspace), blank(workspace.activeChatId, general))
  assert.equal(workspace.chats.length, 1)
})

test('hydrating keeps the saved projects and chats themselves and opens a fresh chat in the first project', () => {
  const projects = [
    { id: 'p1', name: 'General' },
    { id: 'p2', name: 'Physics' },
  ]
  const chats = [{ id: 'c1', projectId: 'p2', title: 'Orbits', revision: null, exchanges: [exchange('a')], selectedId: 'a' }]
  const workspace = hydrateWorkspace({ projects, chats })
  assert.equal(workspace.projects, projects)
  assert.equal(workspace.chats[0], chats[0])
  assert.equal(workspace.chats.length, 2)
  assert.deepEqual(activeChat(workspace), blank(workspace.activeChatId, 'p1'))
  assert.equal(activeChat(workspace), workspace.chats[1])
})

test('hydrating a chat saved without a title or revision gives it null defaults', () => {
  const chats = [{ id: 'c1', projectId: 'p1', exchanges: [exchange('a')], selectedId: 'a' }]
  const workspace = hydrateWorkspace({ projects: [{ id: 'p1', name: 'General' }], chats })
  assert.deepEqual(workspace.chats[0], { ...chats[0], title: null, revision: null })
})

test('hydrating an empty server starts the initial workspace', () => {
  const workspace = hydrateWorkspace({ projects: [], chats: [] })
  assert.deepEqual(
    workspace.projects.map(({ name }) => name),
    ['General'],
  )
  assert.equal(workspace.chats.length, 1)
  assert.equal(activeChat(workspace).projectId, workspace.projects[0].id)
})

test('two tabs that both find the server empty start the same project', () => {
  const [one, other] = [hydrateWorkspace({ projects: [], chats: [] }), hydrateWorkspace({ projects: [], chats: [] })]
  assert.deepEqual(one.projects, other.projects)
  assert.notEqual(one.activeChatId, other.activeChatId)
})

test('leaving an empty chat drops it', () => {
  const { workspace, general } = start()
  const next = run(workspace, newChat('b', general))
  assert.deepEqual(ids(next.chats), ['b'])
  assert.equal(next.activeChatId, 'b')
})

test('leaving a chat with questions keeps it, and going back drops the empty one', () => {
  const { workspace, general, first } = start()
  const away = run(workspace, ask('a'), newChat('b', general))
  assert.deepEqual(ids(away.chats), [first, 'b'])
  assert.equal(away.chats[0].selectedId, 'a')
  const back = run(away, { type: 'openChat', id: first })
  assert.deepEqual(ids(back.chats), [first])
  assert.equal(back.activeChatId, first)
})

test('save returns the same workspace when nothing changed', () => {
  const { workspace } = start()
  const action = ask('a')
  const saved = run(workspace, action)
  assert.notEqual(saved, workspace)
  assert.equal(run(saved, action), saved)
})

test('save keeps the chat\'s title and project', () => {
  const { workspace, first } = start()
  const next = run(
    workspace,
    ask('a'),
    { type: 'addProject', id: 'p2', name: 'Physics' },
    { type: 'renameChat', id: first, title: 'Orbits' },
    { type: 'placeChat', id: first, projectId: 'p2', beforeId: null },
    ask('b'),
  )
  assert.deepEqual(next.chats, [
    { id: first, projectId: 'p2', title: 'Orbits', revision: null, exchanges: [exchange('b')], selectedId: 'b' },
  ])
})

test('deleting the active chat lands on a fresh empty chat in the same project', () => {
  const { workspace } = start()
  const next = run(
    workspace,
    { type: 'addProject', id: 'p2', name: 'Physics' },
    newChat('b', 'p2'),
    ask('a'),
    { type: 'deleteChat', id: 'b', chatId: 'c' },
  )
  assert.deepEqual(ids(next.chats), ['c'])
  assert.deepEqual(activeChat(next), blank('c', 'p2'))
})

test('deleting another chat leaves the active one alone', () => {
  const { workspace, general, first } = start()
  const next = run(workspace, ask('a'), newChat('b', general), ask('x'), { type: 'deleteChat', id: first, chatId: 'c' })
  assert.deepEqual(ids(next.chats), ['b'])
  assert.equal(next.activeChatId, 'b')
})

test('deleting a project takes its chats and moves the active chat to the first project left', () => {
  const { workspace, general, first } = start()
  const next = run(
    workspace,
    ask('a'),
    { type: 'addProject', id: 'p2', name: 'Physics' },
    newChat('b', 'p2'),
    ask('x'),
    { type: 'deleteProject', id: 'p2', chatId: 'c' },
  )
  assert.deepEqual(ids(next.projects), [general])
  assert.deepEqual(ids(next.chats), [first, 'c'])
  assert.deepEqual(activeChat(next), blank('c', general))
})

test('deleting a project the active chat is not in keeps the active chat', () => {
  const { workspace, general } = start()
  const next = run(
    workspace,
    ask('a'),
    { type: 'addProject', id: 'p2', name: 'Physics' },
    newChat('b', 'p2'),
    ask('x'),
    { type: 'deleteProject', id: general, chatId: 'c' },
  )
  assert.deepEqual(ids(next.projects), ['p2'])
  assert.deepEqual(ids(next.chats), ['b'])
  assert.equal(next.activeChatId, 'b')
})

test('the last project cannot be deleted', () => {
  const { workspace, general } = start()
  assert.equal(run(workspace, { type: 'deleteProject', id: general, chatId: 'c' }), workspace)
})

test('addProject trims the name and ignores a blank one', () => {
  const { workspace } = start()
  assert.equal(run(workspace, { type: 'addProject', id: 'p2', name: '   ' }), workspace)
  const next = run(workspace, { type: 'addProject', id: 'p2', name: '  Physics ' })
  assert.deepEqual(next.projects[1], { id: 'p2', name: 'Physics' })
  assert.equal(next.activeChatId, workspace.activeChatId)
})

test('renameProject trims the new name', () => {
  const { workspace, general } = start()
  const next = run(workspace, { type: 'renameProject', id: general, name: '  Physics ' })
  assert.deepEqual(next.projects, [{ id: general, name: 'Physics' }])
  assert.equal(next.chats, workspace.chats)
})

test('renameProject ignores a blank name', () => {
  const { workspace, general } = start()
  assert.equal(run(workspace, { type: 'renameProject', id: general, name: '   ' }), workspace)
})

test('renameProject to the name it already has changes nothing', () => {
  const { workspace, general } = start()
  assert.equal(run(workspace, { type: 'renameProject', id: general, name: ' General ' }), workspace)
  assert.equal(run(workspace, { type: 'renameProject', id: 'gone', name: 'Physics' }), workspace)
})

test('renameChat stores the trimmed title', () => {
  const { workspace, first } = start()
  const asked = run(workspace, ask('a'))
  const next = run(asked, { type: 'renameChat', id: first, title: '  Orbits ' })
  assert.deepEqual(next.chats, [{ ...asked.chats[0], title: 'Orbits' }])
  assert.equal(next.activeChatId, first)
})

test('renameChat with a blank title puts the automatic one back', () => {
  const { workspace, first } = start()
  const named = run(workspace, ask('a'), { type: 'renameChat', id: first, title: 'Orbits' })
  const next = run(named, { type: 'renameChat', id: first, title: '   ' })
  assert.equal(next.chats[0].title, null)
  assert.equal(chatTitle(next.chats[0]), 'ask a')
})

test('renameChat to the title it already has changes nothing', () => {
  const { workspace, first } = start()
  const named = run(workspace, ask('a'), { type: 'renameChat', id: first, title: 'Orbits' })
  assert.equal(run(named, { type: 'renameChat', id: first, title: ' Orbits ' }), named)
  assert.equal(run(workspace, { type: 'renameChat', id: first, title: '' }), workspace)
  assert.equal(run(named, { type: 'renameChat', id: 'gone', title: 'Tides' }), named)
})

/** General holds a, b and c in that order, Physics holds x and y, and c is the active chat. */
function ordered() {
  const { workspace, general, first: a } = start()
  const before = run(
    workspace,
    ask('1'),
    { type: 'addProject', id: 'p2', name: 'Physics' },
    newChat('b', general),
    ask('2'),
    newChat('x', 'p2'),
    ask('3'),
    newChat('y', 'p2'),
    ask('4'),
    newChat('c', general),
    ask('5'),
  )
  return { before, general, a }
}

const place = (id, projectId, beforeId) => ({ type: 'placeChat', id, projectId, beforeId })
const inProject = (workspace, projectId) => ids(workspace.chats.filter((chat) => chat.projectId === projectId))

test('placeChat moves a chat earlier in its project', () => {
  const { before, general, a } = ordered()
  const next = run(before, place('c', general, 'b'))
  assert.deepEqual(inProject(next, general), [a, 'c', 'b'])
  assert.deepEqual(inProject(next, 'p2'), ['x', 'y'])
  assert.equal(next.projects, before.projects)
})

test('placeChat moves a chat later in its project', () => {
  const { before, general, a } = ordered()
  assert.deepEqual(inProject(run(before, place(a, general, 'c')), general), ['b', a, 'c'])
  assert.deepEqual(inProject(run(before, place(a, general, null)), general), ['b', 'c', a])
})

test('placeChat moves a chat to another project before a given chat', () => {
  const { before, general, a } = ordered()
  const next = run(before, place(a, 'p2', 'y'))
  assert.deepEqual(inProject(next, general), ['b', 'c'])
  assert.deepEqual(inProject(next, 'p2'), ['x', a, 'y'])
})

test('placeChat with no chat to sit before puts the chat last in the array', () => {
  const { before, general, a } = ordered()
  const next = run(before, place(a, 'p2', null))
  assert.deepEqual(ids(next.chats), ['b', 'x', 'y', 'c', a])
  assert.deepEqual(inProject(next, general), ['b', 'c'])
})

test('a chat that only changed position is the same object, and one that changed project is not', () => {
  const { before, general, a } = ordered()
  const chat = before.chats[0]
  const reordered = run(before, place(a, general, null))
  assert.equal(reordered.chats.at(-1), chat)
  const moved = run(before, place(a, 'p2', 'x'))
  assert.notEqual(moved.chats[1], chat)
  assert.deepEqual(moved.chats[1], { ...chat, projectId: 'p2' })
  for (const other of before.chats.slice(1)) assert.ok(moved.chats.includes(other))
})

test('placeChat never changes the active chat', () => {
  const { before, general, a } = ordered()
  for (const action of [place('c', general, a), place('c', 'p2', 'x'), place(a, 'p2', null)]) {
    assert.equal(run(before, action).activeChatId, 'c')
  }
  assert.deepEqual(activeChat(run(before, place('c', 'p2', null))), { ...activeChat(before), projectId: 'p2' })
})

test('placeChat where the chat already is changes nothing', () => {
  const { before, general, a } = ordered()
  assert.equal(run(before, place(a, general, 'b')), before)
  assert.equal(run(before, place('c', general, null)), before)
  // x and y sit between b and c in the array, but they are not General's chats.
  assert.equal(run(before, place('b', general, 'c')), before)
  assert.equal(run(before, place('y', 'p2', null)), before)
})

test('placeChat before itself changes nothing', () => {
  const { before, general } = ordered()
  assert.equal(run(before, place('b', general, 'b')), before)
  assert.equal(run(before, place('b', 'p2', 'b')), before)
})

test('placeChat of an unknown chat or to an unknown project changes nothing', () => {
  const { before, general, a } = ordered()
  assert.equal(run(before, place('gone', general, null)), before)
  assert.equal(run(before, place(a, 'gone', null)), before)
})

test('placeChat before a chat that is missing or in another project changes nothing', () => {
  const { before, general, a } = ordered()
  assert.equal(run(before, place(a, general, 'gone')), before)
  assert.equal(run(before, place(a, general, 'x')), before)
  assert.equal(run(before, place(a, 'p2', 'b')), before)
})

test('opening a chat that is not there changes nothing', () => {
  const { workspace } = start()
  assert.equal(run(workspace, { type: 'openChat', id: 'gone' }), workspace)
})

test('chatTitle is the first question, or "New chat" for an empty chat', () => {
  const { workspace } = start()
  assert.equal(chatTitle(activeChat(workspace)), 'New chat')
  assert.equal(chatTitle(activeChat(run(workspace, ask('a')))), 'ask a')
})

test('chatTitle prefers the title the learner gave', () => {
  const { workspace, first } = start()
  const named = run(workspace, ask('a'), { type: 'renameChat', id: first, title: 'Orbits' })
  assert.equal(chatTitle(activeChat(named)), 'Orbits')
})

test('an unknown action throws', () => {
  assert.throws(() => workspaceReducer(initialWorkspace(), { type: 'rename' }), /Unknown workspace action/)
})

test('save attaches defaultRevision on first exchange and does not re-attach after clearing revision', () => {
  const { workspace, first } = start()
  const schedule = {
    nextDate: '2026-12-12',
    intervalDays: 1,
    ease: 2.5,
    repetitions: 0,
    lastReviewedAt: null,
    history: [],
  }
  const saved = run(workspace, { type: 'save', exchanges: [exchange('a')], selectedId: 'a', defaultRevision: schedule })
  assert.equal(saved.chats[0].revision, schedule)

  const cleared = run(saved, { type: 'setRevision', id: first, revision: null })
  assert.equal(cleared.chats[0].revision, null)

  const followUp = run(cleared, {
    type: 'save',
    exchanges: [exchange('a'), exchange('b')],
    selectedId: 'b',
    defaultRevision: schedule,
  })
  assert.equal(followUp.chats[0].revision, null)
})

test('setRevision schedules, updates, clears, and ignores unknown or empty chats', () => {
  const { workspace, general, first } = start()
  const schedule = {
    nextDate: '2026-12-12',
    intervalDays: 1,
    ease: 2.5,
    repetitions: 0,
    lastReviewedAt: null,
    history: [],
  }
  assert.equal(run(workspace, { type: 'setRevision', id: first, revision: schedule }), workspace)
  assert.equal(run(workspace, { type: 'setRevision', id: 'gone', revision: schedule }), workspace)

  const persisted = run(workspace, ask('a'), newChat('b', general), ask('c'))
  const scheduled = run(persisted, { type: 'setRevision', id: first, revision: schedule })
  assert.equal(scheduled.chats[0].revision, schedule)
  assert.equal(run(scheduled, { type: 'setRevision', id: first, revision: schedule }), scheduled)

  const cleared = run(scheduled, { type: 'setRevision', id: first, revision: null })
  assert.equal(cleared.chats[0].revision, null)
})

test('setRevisions updates multiple persisted chats in one pass and skips unchanged or empty ones', () => {
  const { workspace, general, first } = start()
  const revA = { nextDate: '2026-12-11', intervalDays: 1, ease: 2.5, repetitions: 0, lastReviewedAt: null, history: [] }
  const revB = { nextDate: '2026-12-12', intervalDays: 1, ease: 2.5, repetitions: 0, lastReviewedAt: null, history: [] }
  const persisted = run(workspace, ask('a'), newChat('b', general), ask('c'), newChat('blank', general))

  assert.equal(run(persisted, { type: 'setRevisions', entries: [] }), persisted)
  assert.equal(run(persisted, { type: 'setRevisions', entries: [{ id: 'blank', revision: revA }] }), persisted)

  const updated = run(persisted, {
    type: 'setRevisions',
    entries: [
      { id: first, revision: revA },
      { id: 'b', revision: revB },
      { id: 'blank', revision: revA },
    ],
  })
  assert.equal(updated.chats[0].revision, revA)
  assert.equal(updated.chats[1].revision, revB)
  assert.equal(updated.chats[2].revision, null)
  assert.equal(run(updated, { type: 'setRevisions', entries: [{ id: first, revision: revA }] }), updated)
})

test('chat labels shorten requests, distinguish repeated topics and respect manual names', () => {
  const exchanges = [{ messages: [{ content: 'Show an explorable diagram of the quadratic formula and its parts, then quiz me.' }] }]
  const chats = [{ id: 'a', exchanges }, { id: 'b', exchanges }, { id: 'c', title: 'My notes', exchanges }]
  assert.deepEqual([...chatLabels(chats).values()], ['Quadratic formula', 'Quadratic formula · 2', 'My notes'])
})
