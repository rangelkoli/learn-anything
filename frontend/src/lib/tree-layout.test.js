import assert from 'node:assert/strict'
import test from 'node:test'
import { layoutTree } from './tree-layout.js'

const exchange = (id, parentId = null) => ({ id, parentId, threadId: id, messages: [] })
const tree = [exchange('a'), exchange('b', 'a'), exchange('c', 'a')]

test('children sit below a very tall parent', () => {
  const sizes = new Map([['a', { width: 560, height: 3000 }]])
  const positions = layoutTree(tree, sizes)
  const a = positions.get('a')
  for (const id of ['b', 'c']) assert.ok(positions.get(id).y >= a.y + 3000 + 56, `${id} overlaps the tall parent`)
})

test('siblings never overlap', () => {
  const positions = layoutTree(tree, new Map())
  const [left, right] = ['b', 'c'].map((id) => positions.get(id)).sort((p, q) => p.x - q.x)
  assert.ok(left.x + 560 <= right.x)
})

test('cards in a row share their top edge, next to a much taller sibling', () => {
  const positions = layoutTree(tree, new Map([['b', { width: 560, height: 2000 }], ['c', { width: 560, height: 120 }]]))
  assert.equal(positions.get('b').y, positions.get('c').y)
})

test('a card that grows keeps its top edge', () => {
  const before = layoutTree(tree, new Map([['b', { width: 560, height: 300 }], ['c', { width: 560, height: 200 }]]))
  const after = layoutTree(tree, new Map([['b', { width: 560, height: 300 }], ['c', { width: 560, height: 900 }]]))
  assert.equal(after.get('c').y, before.get('c').y)
})

test('unmeasured cards use the default size', () => {
  const positions = layoutTree([exchange('a'), exchange('b', 'a')], new Map())
  assert.equal(positions.size, 2)
  assert.ok(positions.get('b').y >= positions.get('a').y + 160)
})
