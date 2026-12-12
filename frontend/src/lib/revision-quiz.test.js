import assert from 'node:assert/strict'
import test from 'node:test'
import { completeRevision, createRevisionSchedule, rescheduleRevision } from './revision.js'
import { fallbackQuiz, ratingFor, recalledCount, savedQuiz, scoreOf } from './revision-quiz.js'

const exchange = (question, answer) => ({ messages: [{ role: 'user', content: question }, { role: 'assistant', content: answer }] })
const questions = [{ question: 'Why?', answer: 'Because.', hint: 'Think.' }]
const chatWith = (quiz) => ({
  exchanges: [exchange('Why is the sky blue?', 'Blue light scatters most.')],
  revision: { ...createRevisionSchedule('2026-12-11'), quiz },
})

test('a topic is rated from how its questions went', () => {
  assert.equal(ratingFor([1, 1, 1]), 'easy')
  assert.equal(ratingFor([1, 1, scoreOf('correct', true)]), 'good')
  assert.equal(ratingFor([1, scoreOf('partial', true), scoreOf('wrong', true)]), 'hard')
  assert.equal(ratingFor([scoreOf('wrong', false), scoreOf('partial', true)]), 'again')
  assert.equal(recalledCount([1, scoreOf('correct', true), scoreOf('partial', false), 0]), 2)
})

test('saved questions last until the review is done or the lesson grows', () => {
  const chat = chatWith({ exchangeCount: 1, questions })
  assert.equal(savedQuiz(chat), questions)
  assert.equal(savedQuiz({ ...chat, exchanges: [...chat.exchanges, exchange('And sunsets?', 'Longer path.')] }), null)
  assert.equal(savedQuiz({ ...chat, revision: rescheduleRevision(chat.revision, '2026-12-20', '2026-12-12') }), questions)
  assert.equal(savedQuiz({ ...chat, revision: completeRevision(chat.revision, 'good', '2026-12-12') }), null)
  assert.equal(savedQuiz(chatWith(undefined)), null)
})

test("the fallback asks the learner's own questions with the lesson as the answer", () => {
  assert.deepEqual(fallbackQuiz(chatWith(undefined)), [
    { question: 'Why is the sky blue?', answer: 'Blue light scatters most.', hint: null },
  ])
})
