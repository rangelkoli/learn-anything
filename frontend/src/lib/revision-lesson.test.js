import assert from 'node:assert/strict'
import test from 'node:test'
import { revisionCards } from './revision-lesson.js'

const exchange = (question, answer) => ({
  messages: [{ role: 'user', content: question }, { role: 'assistant', content: answer }],
})

test('practice pairs each question with its own teaching text and omits board instructions', () => {
  const exchanges = [
    exchange('Why?', 'First part\n---\n```draw graph\na b\n```\n---\nSecond part\n[[surface:quiz]]\n```next\nWhat else?\n```'),
    exchange('Example?', [{ type: 'text', text: 'A worked example' }]),
  ]
  assert.deepEqual(revisionCards({ exchanges }), [
    { question: 'Why?', explanation: 'First part\n\nSecond part' },
    { question: 'Example?', explanation: 'A worked example' },
  ])
})

test('skips unanswered questions and visual-only replies', () => {
  assert.deepEqual(revisionCards({ exchanges: [exchange('Why?', ''), exchange('Draw it', '[[surface:chart]]')] }), [])
})
