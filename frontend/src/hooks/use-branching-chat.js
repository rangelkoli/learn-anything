import { useEffect, useRef, useState } from 'react'
import { useAgent, useCopilotKit } from '@copilotkit/react-core/v2'
import { branchMessages, chatReducer, initialChat, messagesSince } from '@/lib/chat-state'

const isBusy = ({ status }) => status.type === 'submitted' || status.type === 'streaming'
const failure = (error) => ({ type: 'fail', message: error?.message || 'Something went wrong. Try again.' })

/**
 * The conversation tree, run on CopilotKit's one shared agent. Before every run the agent is
 * loaded with the branch's messages and a fresh thread, so a run sees only its own path and
 * only that path's surfaces.
 */
export function useBranchingChat() {
  const { copilotkit } = useCopilotKit()
  const { agent } = useAgent()
  const [state, setState] = useState(initialChat)
  const stateRef = useRef(initialChat)
  // The branch loaded into the idle agent: its card, its fresh thread.
  const armedRef = useRef(null)
  // The answer, and the part of it, last pressed or focused. A button's follow-up belongs there.
  const pressedRef = useRef(null)
  // The run in flight: its thread, and the messages it started with (everything after is its own).
  const activeRef = useRef(null)

  function dispatch(action) {
    stateRef.current = chatReducer(stateRef.current, action)
    setState(stateRef.current)
  }

  function load(parentId, { step = null, extra = [] } = {}) {
    const before = branchMessages(stateRef.current.exchanges, parentId, step)
    const threadId = crypto.randomUUID()
    agent.threadId = threadId
    agent.setMessages([...before, ...extra])
    return { parentId, threadId, before }
  }

  function start({ threadId, before }) {
    armedRef.current = null
    activeRef.current = { threadId, before }
  }

  // A button press makes CopilotKit push the learner's message onto the agent, then start a run.
  // That message is the last one and belongs to no card yet.
  function strayUserMessage(messages) {
    const last = messages.at(-1)
    if (last?.role !== 'user') return null
    const owned = stateRef.current.exchanges.some((exchange) => exchange.messages.some((m) => m.id === last.id))
    return owned ? null : last
  }

  function settle(action) {
    const active = activeRef.current
    if (!active) return
    activeRef.current = null
    dispatch({ type: 'messages', messages: messagesSince(agent.messages, active.before) })
    dispatch(action)
  }

  // Callbacks from an earlier run (a late finish after Stop, say) must not touch the current one.
  const ours = (input) => !input || input.threadId === activeRef.current?.threadId

  useEffect(() => {
    const { unsubscribe } = agent.subscribe({
      onRunInitialized: ({ messages, input }) => {
        if (activeRef.current) return
        // A run nobody here started came from a button inside a card. Send that card's branch plus
        // the learner's message, whatever branch the agent held, and hang the answer below the card.
        const message = strayUserMessage(messages)
        const { exchanges, selectedId } = stateRef.current
        const parentId = pressedRef.current?.id ?? armedRef.current?.parentId ?? selectedId
        const parentStep = pressedRef.current?.step ?? null
        if (!message || !exchanges.some((exchange) => exchange.id === parentId)) return
        const before = branchMessages(exchanges, parentId, parentStep)
        const threadId = input?.threadId ?? agent.threadId
        start({ threadId, before })
        dispatch({ type: 'send', id: crypto.randomUUID(), parentId, parentStep, threadId, message })
        return { messages: [...before, message] }
      },
      onMessagesChanged: ({ messages, input }) => {
        const active = activeRef.current
        if (active && ours(input)) dispatch({ type: 'messages', messages: messagesSince(messages, active.before) })
      },
      // The server reports a failed answer in the stream, and the run then ends as if nothing was wrong.
      onRunErrorEvent: ({ event, input }) => ours(input) && settle(failure(event)),
      onRunFailed: ({ error, input }) => ours(input) && settle(failure(error)),
      onRunFinalized: ({ input }) => ours(input) && settle({ type: 'finish' }),
    })
    return unsubscribe
    // Everything the callbacks read lives in refs, so the subscription never goes stale.
  }, [agent]) // eslint-disable-line react-hooks/exhaustive-deps

  function run(loaded) {
    start(loaded)
    copilotkit.runAgent({ agent }).catch((error) => {
      if (activeRef.current?.threadId === loaded.threadId) settle(failure(error))
    })
  }

  /** Asks about part `parentStep` of the selected answer, or about all of it when null. */
  function send(text, parentStep = null) {
    if (isBusy(stateRef.current)) return
    const message = { id: crypto.randomUUID(), role: 'user', content: text }
    const loaded = load(stateRef.current.selectedId, { step: parentStep, extra: [message] })
    dispatch({ type: 'send', id: crypto.randomUUID(), parentStep, threadId: loaded.threadId, message })
    run(loaded)
  }

  /**
   * Loads a card's branch into the idle agent, on a mouse move over the card or when the chat goes
   * idle. Never during a press: loading the agent between pointer-down and click makes surface
   * inputs drop that click. Loading the same card again is a no-op.
   */
  function prepareFromCard(id) {
    if (isBusy(stateRef.current) || agent.isRunning || strayUserMessage(agent.messages)) return
    const armed = armedRef.current
    if (armed?.parentId === id && agent.threadId === armed.threadId) return
    armedRef.current = load(id)
  }

  /** Records the answer and part a press or focus landed in, without touching the agent. */
  function notePress(id, step = null) {
    pressedRef.current = { id, step }
  }

  function retry() {
    const { exchanges, status } = stateRef.current
    if (status.type !== 'error') return
    const failed = exchanges.at(-1)
    const loaded = load(failed.parentId, { step: failed.parentStep, extra: failed.messages.slice(0, 1) })
    dispatch({ type: 'retry', threadId: loaded.threadId })
    run(loaded)
  }

  function stop() {
    try {
      copilotkit.stopAgent({ agent })
    } catch {
      agent.abortRun?.()
    }
    settle({ type: 'stop' })
  }

  function open({ exchanges, selectedId }) {
    if (isBusy(stateRef.current) || agent.isRunning) stop()
    activeRef.current = null
    armedRef.current = null
    pressedRef.current = null
    agent.setMessages([])
    dispatch({ type: 'load', exchanges, selectedId })
  }

  const select = (id, step = null) => dispatch({ type: 'select', id, step })
  const reveal = (id, step) => dispatch({ type: 'reveal', id, step })

  // Between runs, keep the selected card's branch loaded with a fresh thread, so a button press
  // needs no hover first (touch screens). Effects run after a press, never during it.
  const idle = !isBusy(state)
  useEffect(() => {
    if (idle && state.selectedId) prepareFromCard(state.selectedId)
  }, [idle, state.selectedId]) // eslint-disable-line react-hooks/exhaustive-deps

  return { state, isRunning: isBusy(state), send, stop, retry, open, select, reveal, prepareFromCard, notePress }
}
