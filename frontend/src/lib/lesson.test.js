import assert from 'node:assert/strict'
import test from 'node:test'
import { askedStep, backAction, nextAction, unfinishedAbove, viewOf } from './lesson.js'

const exchange = (id, step, content = 'One\n---\nTwo\n---\nThree', parentId = null) => ({
  id, parentId, step, parentStep: null, threadId: id, messages: [{ id: `m${id}`, role: 'assistant', content }],
})
const board = (exchanges, selectedStep = null) => ({ exchanges, selectedId: exchanges.at(-1).id, selectedStep })
const view = (step, selectedStep, isRunning = false) => {
  const state = board([exchange('a', step)], selectedStep)
  return viewOf(state, state.exchanges[0], isRunning)
}

test('Next shows each part, then the whole board, then stops', () => {
  assert.deepEqual(nextAction('a', view(1)), { type: 'reveal', id: 'a', step: 2 })
  assert.deepEqual(nextAction('a', view(3)), { type: 'reveal', id: 'a', step: 4 })
  assert.equal(view(4).finished, true)
  assert.equal(nextAction('a', view(4)), null)
})

test('while it is being written, Next waits at the last finished part', () => {
  const running = view(2, null, true)
  assert.equal(running.total, 2)
  assert.equal(nextAction('a', running), null)
  assert.equal(running.finished, false)
})

test('Back walks through parts already shown, and Next returns to the newest', () => {
  assert.equal(backAction('a', view(1)), null)
  assert.deepEqual(backAction('a', view(3)), { type: 'select', id: 'a', step: 2 })
  assert.deepEqual(backAction('a', view(4)), { type: 'select', id: 'a', step: 3 })
  assert.deepEqual(nextAction('a', view(3, 1)), { type: 'select', id: 'a', step: 2 })
  assert.deepEqual(nextAction('a', view(3, 2)), { type: 'select', id: 'a', step: null })
})

test('a question is about the part in focus, or the last one on a finished board', () => {
  assert.equal(askedStep(view(2)), 2)
  assert.equal(askedStep(view(3, 1)), 1)
  assert.equal(askedStep(view(4)), 3)
})

test('an answer with no parts, or from before the whiteboard, has nothing to walk through', () => {
  const state = board([exchange('a', 1, '')])
  assert.equal(nextAction('a', viewOf(state, state.exchanges[0], false)), null)
  const old = viewOf(state, exchange('b', null), false)
  assert.equal(old.lesson, false)
  assert.equal(nextAction('b', old), null)
  assert.equal(askedStep(old), null)
})

test('unfinishedAbove finds the closest answer left part way', () => {
  const tree = [exchange('a', 2), exchange('b', 4, undefined, 'a'), exchange('c', 1, undefined, 'b')]
  assert.equal(unfinishedAbove(board(tree)).id, 'a')
  // On its last part there is nothing left to go back for.
  assert.equal(unfinishedAbove(board([exchange('a', 3), tree[1]])), undefined)
})
