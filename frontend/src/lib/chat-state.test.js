import assert from 'node:assert/strict'
import test from 'node:test'
import { branchMessages, chatReducer, initialChat, messagesSince, pathTo } from './chat-state.js'

const run = (...actions) => actions.reduce(chatReducer, initialChat)
const user = (id, text) => ({ id, role: 'user', content: text })
const reply = (id, text) => ({ id, role: 'assistant', content: text })
const ask = (id, parentId) => ({ type: 'send', id, parentId, threadId: `t${id}`, message: user(`u${id}`, id) })
const finish = { type: 'finish' }
const select = (id) => ({ type: 'select', id })
const messages = (...list) => ({ type: 'messages', messages: list })

test('the first send makes a root and selects it', () => {
  const state = run(ask('a'))
  assert.deepEqual(state.exchanges, [{ id: 'a', parentId: null, threadId: 'ta', messages: [user('ua', 'a')], parentStep: null, step: 1 }])
  assert.equal(state.selectedId, 'a')
  assert.deepEqual(state.status, { type: 'submitted' })
})

test('messages replace the newest exchange and mark it streaming once a reply arrives', () => {
  const waiting = run(ask('a'), messages(user('ua', 'a')))
  assert.deepEqual(waiting.status, { type: 'submitted' })
  const state = run(ask('a'), messages(user('ua', 'a'), reply('m1', 'Hi')))
  assert.equal(state.exchanges[0].messages.length, 2)
  assert.deepEqual(state.status, { type: 'streaming' })
  assert.deepEqual(chatReducer(state, finish).status, { type: 'finished' })
})

test('send branches from the selected card', () => {
  const state = run(ask('a'), finish, ask('b'), finish, select('a'), ask('c'))
  assert.equal(state.exchanges[2].parentId, 'a')
  assert.equal(state.selectedId, 'c')
})

test('a button follow-up branches from its own card, not the selected one', () => {
  const state = run(ask('a'), finish, ask('b'), finish, ask('c', 'a'))
  assert.equal(state.exchanges[2].parentId, 'a')
  assert.equal(state.selectedId, 'c')
})

test('stop and fail keep the finished parts that arrived', () => {
  const partial = [ask('a'), messages(user('ua', 'a'), reply('m1', 'One\n---\nTw'))]
  const stopped = run(...partial, { type: 'stop' })
  assert.equal(stopped.exchanges[0].messages[1].content, 'One')
  assert.deepEqual(stopped.status, { type: 'idle' })
  const failed = run(...partial, { type: 'fail', message: 'Lost' })
  assert.equal(failed.exchanges[0].messages[1].content, 'One')
  assert.deepEqual(failed.status, { type: 'error', message: 'Lost' })
})

test('a run that ends after failing keeps the error', () => {
  const state = run(ask('a'), { type: 'fail', message: 'Lost' }, finish)
  assert.deepEqual(state.status, { type: 'error', message: 'Lost' })
})

test('retry keeps the question, drops the partial reply, keeps the parent', () => {
  const failed = run(
    ask('a'),
    finish,
    ask('b'),
    messages(user('ub', 'b'), reply('m1', 'par')),
    { type: 'fail', message: 'Lost' },
  )
  const retried = chatReducer(failed, { type: 'retry', threadId: 't2' })
  assert.deepEqual(retried.exchanges[1], { id: 'b', parentId: 'a', threadId: 't2', messages: [user('ub', 'b')], parentStep: null, step: 1 })
  assert.equal(retried.exchanges.length, 2)
  assert.deepEqual(retried.status, { type: 'submitted' })
})

test('load opens a stored tree with its selected card, idle', () => {
  const { exchanges } = run(ask('a'), finish, ask('b'), finish)
  const state = chatReducer(initialChat, { type: 'load', exchanges, selectedId: 'a' })
  assert.deepEqual(state, { exchanges, selectedId: 'a', selectedStep: null, status: { type: 'idle' } })
})

test('load replaces the current tree and clears an error', () => {
  const state = run(ask('a'), { type: 'fail', message: 'Lost' }, { type: 'load', exchanges: [], selectedId: null })
  assert.deepEqual(state, initialChat)
})

test('branchMessages follows parents and skips siblings', () => {
  const { exchanges } = run(ask('a'), finish, ask('b'), finish, ask('c', 'a'))
  assert.deepEqual(pathTo(exchanges, 'c').map(({ id }) => id), ['a', 'c'])
  assert.deepEqual(branchMessages(exchanges, 'c').map(({ id }) => id), ['ua', 'uc'])
  assert.deepEqual(branchMessages(exchanges, null), [])
})

test('reveal puts the next part on the board; select can go back to an earlier one', () => {
  const state = run(ask('a'), finish, ask('b'), finish, { type: 'select', id: 'a', step: 1 })
  assert.deepEqual([state.selectedId, state.selectedStep], ['a', 1])
  const next = chatReducer(state, { type: 'reveal', id: 'a', step: 2 })
  assert.deepEqual([next.exchanges[0].step, next.selectedStep], [2, null])
  // Saving compares by identity, so the other answers must stay the same objects.
  assert.equal(next.exchanges[1], state.exchanges[1])
})

test('a run is told what was on the board and which part it is about', () => {
  const answered = [ask('a'), messages(user('ua', 'a'), reply('ma', 'One\n---\nTwo')), finish]
  const { exchanges } = run(...answered, { ...ask('b'), parentStep: 1 })
  const sent = branchMessages(exchanges, 'b')
  assert.deepEqual(sent.map(({ role }) => role), ['user', 'assistant', 'system', 'user'])
  assert.match(sent[2].content, /part 1: "One"/)
  assert.match(branchMessages(exchanges, 'a', 2)[2].content, /part 2: "Two"/)
})

test('messagesSince keeps only new messages, in order', () => {
  const before = [user('u1', 'q')]
  const all = [user('u1', 'q'), user('u2', 'q2'), reply('m1', 'a'), { id: 'genui:s1', role: 'activity' }]
  assert.deepEqual(messagesSince(all, before).map(({ id }) => id), ['u2', 'm1', 'genui:s1'])
})
