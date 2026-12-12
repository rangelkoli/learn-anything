import { isLesson, readAnswer } from './board.js'
import { pathTo } from './chat-state.js'

/**
 * Where the learner is in an answer.
 * @typedef {{
 *   lesson: boolean,   false for answers from before the whiteboard
 *   running: boolean,
 *   total: number,     parts ready to show
 *   shown: number,     parts on the board
 *   position: number,  the part in focus; total + 1 is the finished board
 *   reached: number,   the furthest position so far
 *   finished: boolean,
 * }} View
 * @returns {View}
 */
export function viewOf({ exchanges, selectedId, selectedStep }, exchange, isRunning) {
  if (!isLesson(exchange)) return { lesson: false, running: false, total: 0, shown: 0, position: 0, reached: 0, finished: false }
  const running = isRunning && exchange === exchanges.at(-1)
  const total = readAnswer(exchange, running).chunks.length
  // Past the last part there is one more stop, the whole board, once nothing more is coming.
  const reached = Math.min(exchange.step, running || total === 0 ? total : total + 1)
  const position = exchange.id === selectedId && selectedStep !== null ? Math.min(selectedStep, reached) : reached
  return { lesson: true, running, total, shown: Math.min(reached, total), position, reached, finished: position > total }
}

/** The action for Next, or null when there is nothing to go to yet. */
export function nextAction(id, { running, total, position, reached }) {
  const target = position + 1
  if (total === 0 || target > (running ? total : total + 1)) return null
  if (target > reached) return { type: 'reveal', id, step: target }
  return { type: 'select', id, step: target === reached ? null : target }
}

export const backAction = (id, { position }) => (position > 1 ? { type: 'select', id, step: position - 1 } : null)

/** The part a typed question is about: the one in focus, which is the newest unless one was picked. */
export const askedStep = ({ lesson, total, position }) => (lesson && total > 0 ? Math.min(position, total) : null)

/** The closest answer above the selected one that still has parts to show. */
export function unfinishedAbove(state) {
  return pathTo(state.exchanges, state.selectedId)
    .slice(0, -1)
    .findLast((exchange) => isLesson(exchange) && exchange.step < readAnswer(exchange).chunks.length)
}
