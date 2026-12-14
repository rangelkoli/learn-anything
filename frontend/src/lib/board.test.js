import assert from 'node:assert/strict'
import test from 'node:test'
import { boardNote, boardRows, parseAnswer, plainText, readAnswer, surfaceMarker, surfaceMessages, trimAnswer, trimReply } from './board.js'

const ANSWER = `The Sun pulls on Earth.

\`\`\`draw flow orbit
sun: The Sun
\`\`\`
---
Earth keeps moving sideways.
\`\`\`draw flow orbit
sun -> earth: pulls
\`\`\`
---
So it falls *around* the Sun.
\`\`\`next
- Why doesn't it slow down?
2. What about the Moon?

\`\`\``

const reply = (content, more) => ({ id: 'm1', role: 'assistant', content, ...more })
const exchange = (content, step = 1, more) => ({ id: 'a', step, messages: [{ id: 'u', role: 'user', content: 'q' }, reply(content, more)] })

test('an answer splits into parts with their drawing, and suggestions', () => {
  const { chunks, next } = parseAnswer(ANSWER)
  assert.deepEqual(chunks.map(({ text }) => text), ['The Sun pulls on Earth.', 'Earth keeps moving sideways.', 'So it falls *around* the Sun.'])
  assert.deepEqual(chunks[0].draw, { kind: 'flow', id: 'orbit', lines: ['sun: The Sun'] })
  assert.equal(chunks[2].draw, null)
  assert.deepEqual(next, ["Why doesn't it slow down?", 'What about the Moon?'])
})

test('while it streams, a part appears only once the next one starts', () => {
  const counts = []
  for (let end = 0; end <= ANSWER.length; end++) counts.push(parseAnswer(ANSWER.slice(0, end), { complete: false }).chunks.length)
  assert.deepEqual([...new Set(counts)], [0, 1, 2, 3])
  for (let i = 1; i < counts.length; i++) assert.ok(counts[i] >= counts[i - 1], 'a part disappeared')
  assert.deepEqual(parseAnswer(ANSWER, { complete: false }).next, [])
})

test('separators and headings inside a code block are text', () => {
  const { chunks } = parseAnswer('Look:\n```yaml\na: 1\n---\nb: 2\n```\n---\nDone')
  assert.equal(chunks.length, 2)
  assert.ok(chunks[0].text.includes('---\nb: 2\n```'))
})

test('plain prose is one part, blank parts vanish, a second drawing becomes its own part', () => {
  assert.equal(parseAnswer('Just text').chunks.length, 1)
  assert.equal(parseAnswer('---\n\n---\nA\n---\n').chunks.length, 1)
  assert.deepEqual(parseAnswer('').chunks, [])
  const two = parseAnswer('A\n```draw cycle\nx\n```\n```draw timeline\n1 | y\n```').chunks
  assert.deepEqual(two.map(({ draw }) => draw.kind), ['cycle', 'timeline'])
})

test('a marker holds the place of an interactive visual', () => {
  const content = `Try it.\n${surfaceMarker('c1')}\n---\nDone`
  assert.deepEqual(parseAnswer(content).chunks[0], { text: 'Try it.', draw: null, surfaces: ['c1'] })
  const call = { id: 'c1', function: { name: 'render_ui', arguments: '{"operations":[{"createSurface":{"surfaceId":"quiz"}}]}' } }
  const whole = exchange(content, 1, { toolCalls: [call] })
  const quiz = { id: 'genui:quiz', role: 'activity' }
  whole.messages.push(quiz, { id: 'genui:other', role: 'activity' })
  assert.deepEqual(surfaceMessages(whole, 'c1'), [quiz])
  assert.deepEqual(surfaceMessages(whole, 'gone'), [])
})

test('an interrupted answer keeps only its finished parts and their visuals', () => {
  const partial = `One\n${surfaceMarker('c1')}\n---\nTwo\n---\nThr\n${surfaceMarker('c2')}`
  assert.deepEqual(parseAnswer(trimAnswer(partial)).chunks.map(({ text }) => text), ['One', 'Two'])
  assert.equal(trimAnswer('One, not fin'), '')
  assert.deepEqual(trimReply(reply(partial, { toolCalls: [{ id: 'c1' }, { id: 'c2' }] })).toolCalls, [{ id: 'c1' }])
})

test('parts adding to one drawing share a row, with what was said in between', () => {
  const draw = (id, line) => ({ text: '', surfaces: [], draw: { kind: 'flow', id, lines: [line] } })
  const words = { text: 'hm', surfaces: [], draw: null }
  const rows = boardRows([words, draw('a', '1'), words, draw('a', '2'), words, draw('b', '3'), draw('a', '4')])
  assert.deepEqual(rows.map(({ parts }) => parts), [[1], [2, 3, 4], [5], [6], [7]])
  assert.deepEqual(rows[1].drawing.lines, [{ text: '1', at: 2 }, { text: '2', at: 4 }])
  assert.deepEqual(rows[4].drawing.lines.map(({ text }) => text), ['1', '2', '4'])
})

test('the blocks of one picture merge into one drawing, with the SVG as it was written', () => {
  const block = (body) => `\`\`\`draw picture heart\n${body}\n\`\`\``
  const { chunks } = parseAnswer(`Words first.\n---\nA.\n${block('desc: A heart.\n<rect/>')}\n---\nB.\n---\nC.\n${block('  <path d="M0 0"/>')}`)
  const rows = boardRows(chunks)
  assert.deepEqual(rows.map(({ parts }) => parts), [[1], [2, 3, 4]])
  assert.deepEqual(rows[1].drawing, {
    kind: 'picture',
    lines: [{ text: 'desc: A heart.', at: 2 }, { text: '<rect/>', at: 2 }, { text: '  <path d="M0 0"/>', at: 4 }],
  })
})

test('boardNote says what was seen and what is being asked about', () => {
  const note = boardNote(exchange(ANSWER, 2), 1)
  assert.match(note, /3 parts.*seen parts 1 to 2.*\(3 to 3\).*about part 1: "The Sun pulls on Earth\."/)
  assert.doesNotMatch(boardNote(exchange(ANSWER, 4), null), /not seen|about part/)
  assert.equal(boardNote(exchange(ANSWER, null), 1), null)
})

test('readAnswer gives the same answer object for the same exchange', () => {
  const one = exchange(ANSWER)
  assert.equal(readAnswer(one), readAnswer(one))
  assert.equal(readAnswer(one, true).chunks.length, 3)
})

test('plainText drops markup', () => {
  assert.equal(plainText('- **Gravity** [pulls]{red}\n- as $$F$$'), 'Gravity pulls as F')
})
