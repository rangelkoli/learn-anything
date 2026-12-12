import assert from 'node:assert/strict'
import test from 'node:test'
import { DRAWING_WIDTH, layoutDrawing } from './drawing.js'

const lines = (...groups) => groups.flatMap((group, index) => group.split('\n').map((text) => ({ text, at: index + 1 })))
const words = (drawing) => drawing.shapes.filter(({ type }) => type === 'text').map((shape) => shape.lines.join(' '))
const of = (drawing, type) => drawing.shapes.filter((shape) => shape.type === type)

function assertSound(drawing) {
  const numbers = drawing.shapes.flatMap(({ x = 0, y = 0, points = [] }) => [x, y, ...points.flat()])
  assert.ok([drawing.width, drawing.height, ...numbers].every(Number.isFinite), 'a coordinate is not a number')
  assert.equal(new Set(drawing.shapes.map(({ key }) => key)).size, drawing.shapes.length, 'keys repeat')
}

const SAMPLES = {
  flow: lines('sun: The Sun {red}\nearth: Earth\nsun -> earth: pulls {red}', 'moon: Moon\nearth -> moon'),
  cycle: lines('Evaporation\nClouds form', 'Rain {blue}\nRivers flow back to the sea'),
  timeline: lines('1914 | War begins\n1918 | War ends {green}', '1919: Treaty of Versailles'),
  compare: lines('Mitosis | Meiosis\n2 cells | 4 cells', 'same DNA | mixed DNA'),
  axes: lines('x: Time\ny: Money\ncurve: compound {green} | 0,1 1,2 2,4 3,8', 'point: 2,4 | doubled twice'),
}

for (const [kind, sample] of Object.entries(SAMPLES))
  test(`${kind}: every piece is placed and belongs to the part that drew it`, () => {
    const drawing = layoutDrawing(kind, sample)
    assertSound(drawing)
    assert.deepEqual([...new Set(drawing.shapes.map(({ at }) => at))].sort(), [1, 2])
  })

test('flow: an arrow creates boxes it mentions, and a later line can still label them', () => {
  const drawing = layoutDrawing('flow', lines('a -> b -> c\nb: Middle {blue}'))
  assert.equal(of(drawing, 'box').length, 3)
  assert.equal(of(drawing, 'line').length, 2)
  assert.deepEqual(words(drawing), ['a', 'Middle', 'c'])
  assert.equal(of(drawing, 'box')[1].color, 'blue')
})

const apart = (a, b) => a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y

test('boxes never overlap', () => {
  const steps = Array.from({ length: 8 }, (_, i) => `Step number ${i} with quite a long label`).join('\n')
  for (const drawing of [layoutDrawing('cycle', lines(steps)), layoutDrawing('flow', lines('a -> b -> c -> a\na -> d\nd -> c'))]) {
    const boxes = of(drawing, 'box')
    boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => assert.ok(apart(a, b))))
  }
})

test('axes: higher values sit higher, and negative ones move the axis inside', () => {
  const [, , curve] = layoutDrawing('axes', lines('curve: 0,0 1,5 2,10')).shapes
  assert.ok(curve.points[0][1] > curve.points[2][1])
  const [xAxis] = layoutDrawing('axes', lines('curve: wave | -2,-1 0,0 2,1')).shapes
  assert.ok(xAxis.points[0][1] < 290)
})

test('what cannot be drawn is skipped, not thrown', () => {
  assert.equal(layoutDrawing('sculpture', lines('a')), null)
  assert.equal(layoutDrawing('constructor', lines('a')), null)
  assert.equal(layoutDrawing('flow', lines('  \n-> \n->b')), null)
  assert.equal(layoutDrawing('axes', lines('x: Time\ncurve: nothing')), null)
  assert.equal(layoutDrawing('compare', lines('no columns here')), null)
  for (const kind of Object.keys(SAMPLES)) {
    const drawing = layoutDrawing(kind, lines('???\n: \n|||\na,b|c\n1,1\n{red}'))
    if (drawing) assertSound(drawing)
  }
  assertSound(layoutDrawing('axes', lines('point: 3,3 | alone')))
  assertSound(layoutDrawing('cycle', lines('only one')))
})

test('timeline and compare fill the drawing column', () => {
  for (const kind of ['timeline', 'compare']) assert.equal(layoutDrawing(kind, SAMPLES[kind]).width, DRAWING_WIDTH)
})
