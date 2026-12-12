import assert from 'node:assert/strict'
import test from 'node:test'
import { COMPOSER_ACTIONS, getComposerMode, shouldSubmitOnKeyDown } from './composer-state.js'

test('COMPOSER_ACTIONS defines keys, types, labels, and disabled flags for all modes', () => {
  assert.deepEqual(COMPOSER_ACTIONS, {
    idle: { key: 'send', type: 'submit', label: 'Send', disabled: true },
    ready: { key: 'send', type: 'submit', label: 'Send', disabled: false },
    busy: { key: 'stop', type: 'button', label: 'Stop', disabled: false },
  })
})

test('getComposerMode returns busy when isRunning is true regardless of draft', () => {
  for (const draft of ['', '   \n\t ', 'hello', null]) {
    assert.equal(getComposerMode({ isRunning: true, draft }), 'busy')
  }
})

test('getComposerMode returns ready only for non-empty trimmed string drafts when not running', () => {
  for (const isRunning of [false, undefined]) {
    assert.equal(getComposerMode({ isRunning, draft: 'hello' }), 'ready')
    assert.equal(getComposerMode({ isRunning, draft: '  hello\n' }), 'ready')
    assert.equal(getComposerMode({ isRunning, draft: '' }), 'idle')
    assert.equal(getComposerMode({ isRunning, draft: '   \n\t ' }), 'idle')
    assert.equal(getComposerMode({ isRunning, draft: undefined }), 'idle')
    assert.equal(getComposerMode({ isRunning, draft: null }), 'idle')
    assert.equal(getComposerMode({ isRunning, draft: 123 }), 'idle')
    assert.equal(getComposerMode({ isRunning, draft: true }), 'idle')
    assert.equal(getComposerMode({ isRunning, draft: {} }), 'idle')
  }

  assert.equal(getComposerMode(), 'idle')
  assert.equal(getComposerMode(undefined), 'idle')
  assert.equal(getComposerMode(null), 'idle')
})

test('shouldSubmitOnKeyDown submits only on plain non-composing Enter', () => {
  assert.equal(
    shouldSubmitOnKeyDown({
      key: 'Enter',
      shiftKey: false,
      nativeEvent: { isComposing: false },
      keyCode: 13,
    }),
    true,
  )
  assert.equal(shouldSubmitOnKeyDown({ key: 'Enter' }), true)

  assert.equal(
    shouldSubmitOnKeyDown({
      key: 'Enter',
      shiftKey: true,
      nativeEvent: { isComposing: false },
      keyCode: 13,
    }),
    false,
  )
  assert.equal(
    shouldSubmitOnKeyDown({
      key: 'Enter',
      shiftKey: false,
      nativeEvent: { isComposing: true },
      keyCode: 13,
    }),
    false,
  )
  assert.equal(
    shouldSubmitOnKeyDown({
      key: 'Enter',
      shiftKey: false,
      nativeEvent: { isComposing: false },
      keyCode: 229,
    }),
    false,
  )

  for (const key of ['a', 'Escape', 'Tab', ' ']) {
    assert.equal(
      shouldSubmitOnKeyDown({
        key,
        shiftKey: false,
        nativeEvent: { isComposing: false },
        keyCode: 65,
      }),
      false,
    )
  }
})
