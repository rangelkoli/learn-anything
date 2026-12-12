import assert from 'node:assert/strict'
import test from 'node:test'
import { outlineRows } from './outline.js'

const exchange = (id, parentId = null) => ({
  id,
  parentId,
  threadId: id,
  messages: [{ id: `${id}-q`, role: 'user', content: `ask ${id}` }],
})
const row = (id, depth, fork) => ({ id, depth, fork, label: `ask ${id}` })

test('a linear chain stays flat', () => {
  const rows = outlineRows([exchange('a'), exchange('b', 'a'), exchange('c', 'b')])
  assert.deepEqual(rows, [row('a', 0, false), row('b', 0, false), row('c', 0, false)])
})

test('a fork indents every child and marks it', () => {
  const rows = outlineRows([exchange('a'), exchange('b', 'a'), exchange('c', 'a')])
  assert.deepEqual(rows, [row('a', 0, false), row('b', 1, true), row('c', 1, true)])
})

test('a continuation under a fork child keeps that depth, and order is depth-first', () => {
  const rows = outlineRows([exchange('a'), exchange('b', 'a'), exchange('c', 'a'), exchange('d', 'b'), exchange('e', 'c')])
  assert.deepEqual(rows, [row('a', 0, false), row('b', 1, true), row('d', 1, false), row('c', 1, true), row('e', 1, false)])
})

test('a fork inside a branch indents one more level', () => {
  const rows = outlineRows([exchange('a'), exchange('b', 'a'), exchange('c', 'a'), exchange('d', 'b'), exchange('e', 'b')])
  assert.deepEqual(rows, [row('a', 0, false), row('b', 1, true), row('d', 2, true), row('e', 2, true), row('c', 1, true)])
})
