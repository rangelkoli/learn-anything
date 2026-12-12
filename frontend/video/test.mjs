import test from 'node:test'
import assert from 'node:assert/strict'
import { createCanvas, Path2D } from '@napi-rs/canvas'
import { validate, types } from './plan.mjs'
import { draw } from './board.js'
const sample = (kind, n) => ({
  kind,
  title: 'A sample lesson',
  lines: ['First detail', 'Second detail'],
  notes: ['First clue', 'Second clue'],
  labels: Array.from({ length: n }, (_, i) => String(i + 1)),
  values:
    kind === 'waves'
      ? [100, 200]
      : ['bars', 'line'].includes(kind)
        ? Array(n).fill(0)
        : [],
  icons: [],
  focus: [0, n - 1],
})
const seven = (s) => Array(7).fill(s)
for (const [kind, range] of Object.entries(types)) {
  test(
    kind +
      ' draws at minimum and maximum sizes and holds still after animation',
    () => {
      for (const n of range) {
        const [s] = validate(seven(sample(kind, n)))
        const canvas = createCanvas(1280, 720),
          ctx = canvas.getContext('2d')
        const render = (f) => {
          draw(ctx, { ...s, topic: 'Test', count: 7, i: 1, cut: 90 }, f, Path2D)
          return canvas.toBuffer('image/png')
        }
        assert.notDeepEqual(render(0), render(18))
        assert.deepEqual(render(18), render(89))
        assert.notDeepEqual(render(89), render(108))
        assert.deepEqual(render(108), render(150))
      }
    },
  )
}
test('rejects malformed and unsupported scenes', () => {
  const s = sample('bars', 2)
  for (const patch of [
    { values: [1] },
    { values: [-1, 2] },
    { values: [NaN, 3] },
    { lines: ['only one'] },
    { kind: '__proto__' },
    { notes: ['bad\ncue', 'b'] },
  ])
    assert.throws(() => validate(seven({ ...s, ...patch })))
  assert.throws(() => validate([s]))
})
