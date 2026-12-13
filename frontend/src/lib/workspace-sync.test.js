import assert from 'node:assert/strict'
import test from 'node:test'
import { createSaver, workspaceChanges } from './workspace-sync.js'

const exchange = (id, parentId = null) => ({
  id,
  parentId,
  threadId: `thread-${id}`,
  messages: [{ id: `${id}-q`, role: 'user', content: `ask ${id}` }],
})
const project = (id, name = id) => ({ id, name })
const chat = (id, projectId, exchanges = [], selectedId = exchanges.at(-1)?.id ?? null) => ({
  id,
  projectId,
  title: null,
  revision: null,
  exchanges,
  selectedId,
})
const summary = (changes) => changes.map(({ method, path }) => `${method} ${path}`)

function saved() {
  const general = project('p1', 'General')
  const a = exchange('a')
  const first = chat('c1', 'p1', [a])
  return { general, a, first, workspace: { projects: [general], chats: [first] } }
}

test('an unchanged workspace needs no requests', () => {
  const { workspace } = saved()
  assert.deepEqual(workspaceChanges(workspace, workspace), [])
  assert.deepEqual(workspaceChanges(workspace, { projects: [...workspace.projects], chats: [...workspace.chats] }), [])
})

test('a new project is PUT with its name', () => {
  const { workspace } = saved()
  const next = { ...workspace, projects: [...workspace.projects, project('p2', 'Physics')] }
  assert.deepEqual(workspaceChanges(workspace, next), [
    { method: 'PUT', path: '/api/workspace/projects/p2', body: { name: 'Physics' } },
  ])
})

test('a project that is no longer the same object is PUT again', () => {
  const { workspace } = saved()
  const next = { ...workspace, projects: [project('p1', 'Renamed')] }
  assert.deepEqual(workspaceChanges(workspace, next), [
    { method: 'PUT', path: '/api/workspace/projects/p1', body: { name: 'Renamed' } },
  ])
})

test('a new chat is PUT with all its exchanges', () => {
  const { workspace } = saved()
  const exchanges = [exchange('x'), exchange('y', 'x')]
  const next = { ...workspace, chats: [...workspace.chats, chat('c2', 'p1', exchanges, 'x')] }
  assert.deepEqual(workspaceChanges(workspace, next), [
    { method: 'PUT', path: '/api/workspace/chats/c2', body: { projectId: 'p1', title: null, selectedId: 'x', revision: null, exchanges } },
  ])
})

test('an empty chat is never sent, whether it is new, replaced or gone', () => {
  const { workspace } = saved()
  const blank = chat('c2', 'p1')
  const withBlank = { ...workspace, chats: [...workspace.chats, blank] }
  assert.deepEqual(workspaceChanges(workspace, withBlank), [])
  assert.deepEqual(workspaceChanges(withBlank, { ...workspace, chats: [...workspace.chats, { ...blank }] }), [])
  assert.deepEqual(workspaceChanges(withBlank, workspace), [])
})

test('an empty chat is sent in full once it has its first exchange', () => {
  const { workspace } = saved()
  const blank = chat('c2', 'p1')
  const x = exchange('x')
  const asked = { ...workspace, chats: [...workspace.chats, chat('c2', 'p1', [x])] }
  assert.deepEqual(workspaceChanges({ ...workspace, chats: [...workspace.chats, blank] }, asked), [
    { method: 'PUT', path: '/api/workspace/chats/c2', body: { projectId: 'p1', title: null, selectedId: 'x', revision: null, exchanges: [x] } },
  ])
})

test('a changed chat sends only the exchanges that are new or replaced', () => {
  const { workspace, a, first } = saved()
  const b = exchange('b', 'a')
  const grown = { ...workspace, chats: [{ ...first, exchanges: [a, b], selectedId: 'b' }] }
  assert.deepEqual(workspaceChanges(workspace, grown), [
    { method: 'PUT', path: '/api/workspace/chats/c1', body: { projectId: 'p1', title: null, selectedId: 'b', revision: null, exchanges: [b] } },
  ])

  const retried = { ...b, messages: [...b.messages, { id: 'b-a', role: 'assistant', content: 'answer' }] }
  const answered = { ...workspace, chats: [{ ...first, exchanges: [a, retried], selectedId: 'b' }] }
  const body = { projectId: 'p1', title: null, selectedId: 'b', revision: null, exchanges: [retried] }
  assert.deepEqual(workspaceChanges(grown, answered), [{ method: 'PUT', path: '/api/workspace/chats/c1', body }])
})

test('a chat whose only change is selectedId sends no exchanges', () => {
  const { workspace, first } = saved()
  const next = { ...workspace, chats: [{ ...first, selectedId: null }] }
  assert.deepEqual(workspaceChanges(workspace, next), [
    { method: 'PUT', path: '/api/workspace/chats/c1', body: { projectId: 'p1', title: null, selectedId: null, revision: null, exchanges: [] } },
  ])
})

test('a renamed chat is PUT once with its title and no exchanges', () => {
  const { workspace, first } = saved()
  const next = { ...workspace, chats: [{ ...first, title: 'Orbits' }] }
  const body = { projectId: 'p1', title: 'Orbits', selectedId: 'a', revision: null, exchanges: [] }
  assert.deepEqual(workspaceChanges(workspace, next), [{ method: 'PUT', path: '/api/workspace/chats/c1', body }])
})

test('a chat with an updated revision is PUT once with its revision and no exchanges', () => {
  const { workspace, first } = saved()
  const revision = { nextDate: '2026-12-14', intervalDays: 3, ease: 2.5, repetitions: 1, lastReviewedAt: '2026-12-11', history: [] }
  const next = { ...workspace, chats: [{ ...first, revision }] }
  const body = { projectId: 'p1', title: null, selectedId: 'a', revision, exchanges: [] }
  assert.deepEqual(workspaceChanges(workspace, next), [{ method: 'PUT', path: '/api/workspace/chats/c1', body }])
})

test('a moved chat is PUT once with its new project and no exchanges', () => {
  const { general, first } = saved()
  const two = { projects: [general, project('p2', 'Physics')], chats: [first] }
  const next = { ...two, chats: [{ ...first, projectId: 'p2' }] }
  const body = { projectId: 'p2', title: null, selectedId: 'a', revision: null, exchanges: [] }
  assert.deepEqual(workspaceChanges(two, next), [{ method: 'PUT', path: '/api/workspace/chats/c1', body }])
})

function three() {
  const { general } = saved()
  const [one, two, last] = ['c1', 'c2', 'c3'].map((id) => chat(id, 'p1', [exchange(id)]))
  return { one, two, last, workspace: { projects: [general, project('p2', 'Physics')], chats: [one, two, last] } }
}
const order = (...ids) => ({ method: 'PUT', path: '/api/workspace/chat-order', body: { ids } })

test('chats that only changed places send the new order and nothing else', () => {
  const { one, two, last, workspace } = three()
  assert.deepEqual(workspaceChanges(workspace, { ...workspace, chats: [last, one, two] }), [order('c3', 'c1', 'c2')])
})

test('an empty chat that changes places sends nothing', () => {
  const { one, two, last, workspace } = three()
  const blank = chat('c4', 'p1')
  assert.deepEqual(workspaceChanges({ ...workspace, chats: [one, two, last, blank] }, { ...workspace, chats: [blank, one, two, last] }), [])
})

test('a chat moved to a place in another project is PUT, then the order is sent', () => {
  const { one, two, last, workspace } = three()
  const next = { ...workspace, chats: [one, { ...last, projectId: 'p2' }, two] }
  const body = { projectId: 'p2', title: null, selectedId: 'c3', revision: null, exchanges: [] }
  assert.deepEqual(workspaceChanges(workspace, next), [
    { method: 'PUT', path: '/api/workspace/chats/c3', body },
    order('c1', 'c3', 'c2'),
  ])
})

test('a chat added at the end sends no order', () => {
  const { workspace } = three()
  const next = { ...workspace, chats: [...workspace.chats, chat('c4', 'p1', [exchange('x')])] }
  assert.deepEqual(summary(workspaceChanges(workspace, next)), ['PUT /api/workspace/chats/c4'])
})

test('a deleted chat sends no order', () => {
  const { one, last, workspace } = three()
  assert.deepEqual(summary(workspaceChanges(workspace, { ...workspace, chats: [one, last] })), [
    'DELETE /api/workspace/chats/c2',
  ])
})

test('a newly persisted chat that is not last sends the order, and an empty chat is left out of it', () => {
  const { one, two, last, workspace } = three()
  const blank = chat('c4', 'p1')
  const withBlank = { ...workspace, chats: [one, blank, two, last] }
  assert.deepEqual(workspaceChanges(workspace, withBlank), [])
  const asked = { ...workspace, chats: [one, chat('c4', 'p1', [exchange('x')]), two, last] }
  assert.deepEqual(summary(workspaceChanges(withBlank, asked)), ['PUT /api/workspace/chats/c4', 'PUT /api/workspace/chat-order'])
  assert.deepEqual(workspaceChanges(withBlank, asked).at(-1), order('c1', 'c4', 'c2', 'c3'))
})

test('the order goes after the chat PUTs and before the DELETEs', () => {
  const { one, last, workspace } = three()
  const next = { ...workspace, chats: [chat('c4', 'p1', [exchange('x')]), last, one] }
  assert.deepEqual(summary(workspaceChanges(workspace, next)), [
    'PUT /api/workspace/chats/c4',
    'PUT /api/workspace/chat-order',
    'DELETE /api/workspace/chats/c2',
  ])
})

test('a persisted chat that is gone is DELETEd', () => {
  const { workspace } = saved()
  assert.deepEqual(workspaceChanges(workspace, { ...workspace, chats: [] }), [
    { method: 'DELETE', path: '/api/workspace/chats/c1' },
  ])
})

test('a project that is gone is DELETEd', () => {
  const { workspace, general } = saved()
  const two = { ...workspace, projects: [general, project('p2')] }
  assert.deepEqual(workspaceChanges(two, workspace), [{ method: 'DELETE', path: '/api/workspace/projects/p2' }])
})

test('ids are escaped in the path', () => {
  const next = { projects: [project('a/b ?')], chats: [] }
  assert.deepEqual(summary(workspaceChanges({ projects: [], chats: [] }, next)), ['PUT /api/workspace/projects/a%2Fb%20%3F'])
})

test('project PUTs come first, then chat PUTs, chat DELETEs and project DELETEs', () => {
  const prev = {
    projects: [project('old'), project('kept')],
    chats: [chat('doomed', 'old', [exchange('d')]), chat('dropped', 'kept', [exchange('e')])],
  }
  const next = {
    projects: [prev.projects[1], project('new')],
    chats: [chat('fresh', 'new', [exchange('f')])],
  }
  assert.deepEqual(summary(workspaceChanges(prev, next)), [
    'PUT /api/workspace/projects/new',
    'PUT /api/workspace/chats/fresh',
    'DELETE /api/workspace/chats/doomed',
    'DELETE /api/workspace/chats/dropped',
    'DELETE /api/workspace/projects/old',
  ])
})

/** A `send` that records each request and holds it until the test lets it through or fails it. */
function fakeSend() {
  const sent = []
  const pending = []
  const send = (change) => {
    sent.push(`${change.method} ${change.path}`)
    return new Promise((resolve, reject) => pending.push({ resolve, reject }))
  }
  const settle = (finish) => async () => {
    finish(pending.shift())
    await new Promise((resolve) => setImmediate(resolve))
  }
  return {
    sent,
    send,
    pass: settle((request) => request.resolve()),
    fail: settle((request) => request.reject(new Error('offline'))),
  }
}

const empty = { projects: [], chats: [] }

test('the saver sends the requests one at a time, in order', async () => {
  const { sent, send, pass } = fakeSend()
  const save = createSaver(empty, send)
  const done = save({ projects: [project('p1')], chats: [chat('c1', 'p1', [exchange('a')])] })
  assert.deepEqual(sent, ['PUT /api/workspace/projects/p1'])
  await pass()
  assert.deepEqual(sent, ['PUT /api/workspace/projects/p1', 'PUT /api/workspace/chats/c1'])
  await pass()
  await done
  assert.equal(sent.length, 2)
})

test('saving what is already saved sends nothing', async () => {
  const { sent, send, pass } = fakeSend()
  const save = createSaver(empty, send)
  const workspace = { projects: [project('p1')], chats: [] }
  const done = save(workspace)
  await pass()
  await done
  await save(workspace)
  await save({ ...workspace })
  assert.deepEqual(sent, ['PUT /api/workspace/projects/p1'])
})

test('saves requested during a flight coalesce into the newest workspace', async () => {
  const { sent, send, pass } = fakeSend()
  const save = createSaver(empty, send)
  const p1 = project('p1')
  const p2 = project('p2')
  const done = save({ projects: [p1], chats: [] })
  save({ projects: [p1, p2], chats: [] })
  save({ projects: [p1, project('p3')], chats: [] })
  assert.deepEqual(sent, ['PUT /api/workspace/projects/p1'])
  await pass()
  assert.deepEqual(sent, ['PUT /api/workspace/projects/p1', 'PUT /api/workspace/projects/p3'])
  await pass()
  await done
  assert.equal(sent.length, 2)
})

test('a failed send is logged and the next save sends the whole difference again', async (t) => {
  const logged = t.mock.method(console, 'error', () => {})
  const { sent, send, pass, fail } = fakeSend()
  const save = createSaver(empty, send)
  const workspace = { projects: [project('p1')], chats: [chat('c1', 'p1', [exchange('a')])] }

  const failed = save(workspace)
  await pass()
  await fail()
  await failed
  assert.deepEqual(sent, ['PUT /api/workspace/projects/p1', 'PUT /api/workspace/chats/c1'])
  assert.equal(logged.mock.callCount(), 1)

  const retried = save(workspace)
  await pass()
  await pass()
  await retried
  assert.deepEqual(sent.slice(2), ['PUT /api/workspace/projects/p1', 'PUT /api/workspace/chats/c1'])

  await save(workspace)
  assert.equal(sent.length, 4)
})

/** Whether `promise` has settled by now. */
async function settled(promise) {
  let done = false
  promise.then(() => (done = true))
  await new Promise((resolve) => setImmediate(resolve))
  return done
}

test('a save requested during a flight settles only once its own workspace is saved', async () => {
  const { sent, send, pass } = fakeSend()
  const save = createSaver(empty, send)
  const p1 = project('p1')
  save({ projects: [p1], chats: [] })
  const newest = save({ projects: [p1, project('p2')], chats: [] })
  assert.equal(await settled(newest), false)
  await pass()
  assert.equal(await settled(newest), false)
  await pass()
  assert.equal(await settled(newest), true)
  assert.equal(sent.length, 2)
})

test('a save requested during a flight that fails still settles', async (t) => {
  t.mock.method(console, 'error', () => {})
  const { send, fail } = fakeSend()
  const save = createSaver(empty, send)
  save({ projects: [project('p1')], chats: [] })
  const newest = save({ projects: [project('p2')], chats: [] })
  await fail()
  assert.equal(await settled(newest), true)
})

test('a save right after one with nothing to send still goes out', async () => {
  const { sent, send, pass } = fakeSend()
  const save = createSaver(empty, send)
  save(empty)
  const done = save({ projects: [project('p1')], chats: [] })
  assert.deepEqual(sent, ['PUT /api/workspace/projects/p1'])
  await pass()
  assert.equal(await settled(done), true)
})

test('saving without a workspace sends the newest one again only if it failed', async (t) => {
  t.mock.method(console, 'error', () => {})
  const { sent, send, pass, fail } = fakeSend()
  const save = createSaver(empty, send)
  save({ projects: [project('p1')], chats: [] })
  await fail()
  const again = save()
  await pass()
  await again
  await save()
  assert.deepEqual(sent, ['PUT /api/workspace/projects/p1', 'PUT /api/workspace/projects/p1'])
})
