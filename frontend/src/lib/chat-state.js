import { NOTE_ID_PREFIX, boardNote, trimReply } from './board.js'

/**
 * `step` is how many parts of the answer are on the board, one past the last once it is finished, and
 * null for answers from before the whiteboard. `parentStep` is the part of the parent it was asked about.
 * `selectedStep` is the part the learner went back to or clicked; null means the newest one.
 * A run that ended by itself leaves the status `finished`. A chat that was stopped or just opened is `idle`.
 *
 * @typedef {{ id: string, role: string }} Message A CopilotKit (ag-ui) message.
 * @typedef {{ id: string, parentId: string | null, threadId: string, messages: Message[], parentStep: number | null, step: number | null }} Exchange
 * @typedef {{ type: 'idle' } | { type: 'finished' } | { type: 'submitted' } | { type: 'streaming' } | { type: 'error', message: string }} ChatStatus
 * @typedef {{ exchanges: Exchange[], selectedId: string | null, selectedStep: number | null, status: ChatStatus }} ChatState
 */

/** @type {ChatState} */
export const initialChat = { exchanges: [], selectedId: null, selectedStep: null, status: { type: 'idle' } }

// One run at a time, so the newest exchange is always the one being answered.
const updateNewest = (exchanges, update) => [...exchanges.slice(0, -1), { ...exchanges.at(-1), ...update }]

// An interrupted answer keeps its finished parts; the one being written is dropped.
const cutShort = (exchanges) => updateNewest(exchanges, { messages: exchanges.at(-1).messages.map(trimReply) })

export function chatReducer(state, action) {
  const { exchanges, selectedId, status } = state
  switch (action.type) {
    case 'send': {
      const parentId = action.parentId === undefined ? selectedId : action.parentId
      const { id, threadId, message, parentStep = null } = action
      const exchange = { id, parentId, threadId, messages: [message], parentStep, step: 1 }
      return { exchanges: [...exchanges, exchange], selectedId: id, selectedStep: null, status: { type: 'submitted' } }
    }
    case 'messages': {
      const replied = action.messages.some((message) => message.role !== 'user')
      return {
        ...state,
        exchanges: updateNewest(exchanges, { messages: action.messages }),
        status: replied ? { type: 'streaming' } : status,
      }
    }
    case 'select':
      return { ...state, selectedId: action.id, selectedStep: action.step ?? null }
    case 'reveal':
      return {
        ...state,
        exchanges: exchanges.map((exchange) => (exchange.id === action.id ? { ...exchange, step: action.step } : exchange)),
        selectedId: action.id,
        selectedStep: null,
      }
    case 'retry':
      return {
        ...state,
        exchanges: updateNewest(exchanges, {
          threadId: action.threadId,
          messages: exchanges.at(-1).messages.slice(0, 1),
          step: 1,
        }),
        status: { type: 'submitted' },
      }
    case 'finish':
      // A failed run can still report that it ended; the error stays until retry or the next send.
      return status.type === 'error' ? state : { ...state, status: { type: 'finished' } }
    case 'stop':
      return { ...state, exchanges: cutShort(exchanges), status: { type: 'idle' } }
    case 'fail':
      return { ...state, exchanges: cutShort(exchanges), status: { type: 'error', message: action.message } }
    case 'load':
      return { exchanges: action.exchanges, selectedId: action.selectedId, selectedStep: null, status: { type: 'idle' } }
    default:
      throw new Error(`Unknown chat action: ${action.type}`)
  }
}

/** The exchanges from the root down to `id`, so a branch never sees its siblings. */
export function pathTo(exchanges, id) {
  const byId = new Map(exchanges.map((exchange) => [exchange.id, exchange]))
  const path = []
  for (let exchange = byId.get(id); exchange; exchange = byId.get(exchange.parentId)) path.unshift(exchange)
  return path
}

/**
 * Every message on the path to `id`: what a run from that answer sends. After each answer comes a note
 * on what the learner had seen of it and which part the next question, about part `step`, points at.
 */
export function branchMessages(exchanges, id, step = null) {
  const path = pathTo(exchanges, id)
  return path.flatMap((exchange, index) => {
    const note = boardNote(exchange, index + 1 < path.length ? path[index + 1].parentStep : step)
    if (!note) return exchange.messages
    return [...exchange.messages, { id: `${NOTE_ID_PREFIX}${exchange.id}`, role: 'system', content: note }]
  })
}

/** The messages in `all` that weren't in `before`, in order. */
export function messagesSince(all, before) {
  const seen = new Set(before.map((message) => message.id))
  return all.filter((message) => !seen.has(message.id))
}
