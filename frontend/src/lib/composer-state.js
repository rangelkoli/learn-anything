export const COMPOSER_ACTIONS = {
  idle: { key: 'send', type: 'submit', label: 'Send', disabled: true },
  ready: { key: 'send', type: 'submit', label: 'Send', disabled: false },
  busy: { key: 'stop', type: 'button', label: 'Stop', disabled: false },
}

export function getComposerMode(input = {}) {
  const { isRunning, draft } = input ?? {}
  if (Boolean(isRunning)) return 'busy'
  if (typeof draft === 'string' && draft.trim() !== '') return 'ready'
  return 'idle'
}

export function shouldSubmitOnKeyDown(event) {
  // Safari ends composition before this keydown, so keyCode 229 still marks it as IME input.
  return event.key === 'Enter' && !event.shiftKey && !event.nativeEvent?.isComposing && event.keyCode !== 229
}
