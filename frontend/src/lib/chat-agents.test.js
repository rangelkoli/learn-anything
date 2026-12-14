import assert from 'node:assert/strict'
import { test } from 'node:test'
import { CHAT_AGENTS, DEFAULT_CHAT_SELECTION, findChatModel, resolveChatSelection } from './chat-agents.js'

test('model ids are unique across agents, so a model id names its agent', () => {
  const ids = CHAT_AGENTS.flatMap((agent) => agent.models.map((model) => model.id))
  assert.equal(new Set(ids).size, ids.length)
  assert.deepEqual(CHAT_AGENTS.map((agent) => agent.id), ['claude', 'codex'])
})

test('the default selection is a real model at standard speed', () => {
  assert.equal(findChatModel(DEFAULT_CHAT_SELECTION.chatModel).model.id, DEFAULT_CHAT_SELECTION.chatModel)
  assert.deepEqual(resolveChatSelection(DEFAULT_CHAT_SELECTION), { agent: 'claude', ...DEFAULT_CHAT_SELECTION })
})

test('resolveChatSelection picks the agent from the model', () => {
  assert.deepEqual(resolveChatSelection({ chatModel: 'gpt-6.2-astra', chatSpeed: 'fast' }), {
    agent: 'codex',
    chatModel: 'gpt-6.2-astra',
    chatSpeed: 'fast',
  })
})

test('resolveChatSelection falls back to the default for anything unknown', () => {
  const unknown = [undefined, null, {}, { chatModel: 'gpt' }, { chatModel: {} }, { chatModel: '--dangerous', chatSpeed: 'fast' }]
  for (const input of unknown) {
    assert.deepEqual(resolveChatSelection(input), { agent: 'claude', ...DEFAULT_CHAT_SELECTION })
  }
})

test('fast survives only on a model that supports it', () => {
  assert.equal(resolveChatSelection({ chatModel: 'claude-opus-5-5', chatSpeed: 'fast' }).chatSpeed, 'fast')
  assert.equal(resolveChatSelection({ chatModel: 'claude-haiku-5-5', chatSpeed: 'fast' }).chatSpeed, 'standard')
  assert.equal(resolveChatSelection({ chatModel: 'claude-opus-5-5', chatSpeed: 'turbo' }).chatSpeed, 'standard')
})

test('every model says whether it makes its own pictures', () => {
  const models = CHAT_AGENTS.flatMap((agent) => agent.models)
  assert.ok(models.every(({ pictures }) => typeof pictures === 'boolean'))
  assert.deepEqual(models.filter(({ pictures }) => pictures).map(({ id }) => id), ['claude-opus-5-5', 'gpt-6.2-sol', 'gpt-6.2-astra'])
})

test('every model has a hint short enough for its single-line picker row', () => {
  for (const model of CHAT_AGENTS.flatMap((agent) => agent.models)) {
    assert.ok(model.hint, `${model.id} needs a hint`)
    assert.ok(model.hint.length <= 24, `${model.id} hint is ${model.hint.length} characters`)
  }
})
