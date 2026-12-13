import assert from 'node:assert/strict'
import test from 'node:test'
import { chatReducer, initialChat } from './chat-state.js'
import { VIDEO_STATUS, automaticVideo, isUnfinished, isWatchable, topicVideo, videoFileName, videoRequest } from './video.js'

const user = (content) => ({ id: `q-${content}`, role: 'user', content })
const reply = (content) => ({ id: `a-${content.length}`, role: 'assistant', content })
const exchange = (id, parentId, ...messages) => ({ id, parentId, threadId: id, messages, parentStep: null, step: 1 })

const ANSWER = `A list has to be **sorted** first.
---
\`\`\`draw tree search
root: 8
\`\`\`
---
Look at the [middle]{blue} one.
\`\`\`next
What if it isn't sorted?
\`\`\``

test('a request has the question and the words of every part that has any', () => {
  const root = exchange('a', null, user('Explain binary search'), reply(ANSWER))
  assert.deepEqual(videoRequest([root], 'a'), {
    question: 'Explain binary search',
    parts: ['A list has to be sorted first.', 'Look at the middle one.'],
  })
})

test("a follow-up's request says what was asked before it", () => {
  const root = exchange('a', null, user('Explain binary search'), reply('Halve it.'))
  const followUp = exchange('b', 'a', user([{ type: 'text', text: 'How fast?' }]), reply('Very.'))
  assert.deepEqual(videoRequest([root, followUp], 'b'), {
    question: 'How fast?',
    parts: ['Very.'],
    previous: 'Explain binary search',
  })
})

test('an answer from before the whiteboard is one part', () => {
  const old = { ...exchange('a', null, user('Why?'), reply('Because.\n\nAnd so on.')), step: null }
  assert.deepEqual(videoRequest([old], 'a').parts, ['Because. And so on.'])
})

test('only a failed or ready video is finished, and only a playable or ready one can be watched', () => {
  const having = (check) => Object.keys(VIDEO_STATUS).filter((status) => check({ status }))
  assert.deepEqual(having(isUnfinished), ['queued', 'script', 'voice', 'playable'])
  assert.deepEqual(having(isWatchable), ['playable', 'ready'])
  assert.equal(isUnfinished(undefined), false)
  assert.equal(isWatchable(undefined), false)
})

const run = (state, ...actions) => actions.reduce(chatReducer, state)
const ask = (id, parentId) => ({ type: 'send', id, parentId, threadId: id, message: user(id) })
const answered = { type: 'messages', messages: [user('a'), reply('An answer.')] }

test('the first answer gets an automatic video when its run finishes', () => {
  const running = run(initialChat, ask('a', null), answered)
  assert.equal(automaticVideo(initialChat), null)
  assert.equal(automaticVideo(running), null)
  assert.equal(automaticVideo(run(running, { type: 'finish' }))?.id, 'a')
  assert.equal(automaticVideo(run(running, { type: 'finish' }, { type: 'reveal', id: 'a', step: 2 }))?.id, 'a')
})

test('a stopped, failed or reopened first answer and a follow-up get none', () => {
  const running = run(initialChat, ask('a', null), answered)
  assert.equal(automaticVideo(run(running, { type: 'stop' })), null)
  assert.equal(automaticVideo(run(running, { type: 'fail', message: 'Offline' }, { type: 'finish' })), null)
  const finished = run(running, { type: 'finish' })
  assert.equal(automaticVideo(run(finished, { type: 'load', exchanges: finished.exchanges, selectedId: 'a' })), null)
  assert.equal(automaticVideo(run(finished, ask('b', 'a'), { type: 'finish' })), null)
})

test('a failed first answer gets its video once a retry finishes', () => {
  const failed = run(initialChat, ask('a', null), { type: 'fail', message: 'Offline' })
  assert.equal(automaticVideo(run(failed, { type: 'retry', threadId: 't' }, answered, { type: 'finish' }))?.id, 'a')
})

test("revision finds the first answer's video only once it is ready", () => {
  const chat = { exchanges: [exchange('a', null), exchange('b', 'a')] }
  const ready = { exchangeId: 'a', status: 'ready' }
  assert.equal(topicVideo(new Map([['a', ready]]), chat), ready)
  assert.equal(topicVideo(new Map([['a', { ...ready, status: 'playable' }]]), chat), null)
  assert.equal(topicVideo(new Map([['b', ready]]), chat), null)
})

test('a download is named after its topic', () => {
  assert.equal(videoFileName('Why 440 Hz / A4?'), 'why-440-hz-a4.mp4')
  assert.equal(videoFileName('Élan vital…'), 'élan-vital.mp4')
  assert.equal(videoFileName('???'), 'video.mp4')
})
