import { useEffect, useRef, useState } from 'react'
import { backAction, nextAction, unfinishedAbove, viewOf } from '@/lib/lesson'

// How long a part takes to write itself; the animations in style.css and picture.jsx fit inside it.
const WRITING_MS = 1200

const KEYS = { ' ': 'next', ArrowRight: 'next', ArrowLeft: 'back' }
const CONTROL = 'input, textarea, select, button, a, summary, [contenteditable], [role="slider"], [role="listbox"], [role="menu"], [role="dialog"], [data-generative-ui-chat-surface]'

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Walks the selected answer part by part. `moves` counts the times the camera should go to the part in focus. */
export function useLesson(chat, { enabled = true } = {}) {
  const { state, isRunning, select, reveal } = chat
  const [moves, setMoves] = useState(0)
  const [fresh, setFresh] = useState(null) // the part writing itself right now: { id, step }

  const exchange = state.exchanges.find(({ id }) => id === state.selectedId)
  const view = exchange && viewOf(state, exchange, isRunning)
  const newest = state.exchanges.at(-1)
  const ready = newest ? viewOf(state, newest, isRunning).total > 0 : false
  const above = unfinishedAbove(state)

  const focus = () => setMoves((n) => n + 1)

  function go(action) {
    if (!action) return
    if (action.type === 'reveal') {
      reveal(action.id, action.step)
      setFresh(reducedMotion() ? null : { id: action.id, step: action.step })
    } else select(action.id, action.step)
    focus()
  }

  function next() {
    if (!exchange) return
    // The first press completes a part that is still writing itself.
    if (fresh?.id === exchange.id && fresh.step <= view.total) setFresh(null)
    else go(nextAction(exchange.id, view))
  }

  /** Goes to the board from elsewhere on the page, leaving the button that led here so the keys work. */
  function show() {
    document.activeElement?.blur()
    focus()
  }

  const back = () => exchange && go(backAction(exchange.id, view))
  const resume = () => above && go({ type: 'reveal', id: above.id, step: above.step + 1 })

  // A new question brings its own place into view, and its first part writes itself once it is ready.
  const run = isRunning ? newest?.threadId : undefined
  useEffect(() => {
    if (!run) return
    setFresh(reducedMotion() ? null : { id: newest.id, step: 1 })
    focus()
  }, [run]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (run && ready && newest.id === state.selectedId && newest.step === 1) focus()
  }, [ready]) // eslint-disable-line react-hooks/exhaustive-deps

  const writing = fresh !== null && (fresh.id !== newest?.id || ready)
  useEffect(() => {
    if (!writing) return
    const timer = setTimeout(() => setFresh(null), WRITING_MS)
    return () => clearTimeout(timer)
  }, [writing, fresh])

  const actions = useRef(null)
  useEffect(() => {
    actions.current = { next, back }
  })
  useEffect(() => {
    if (!enabled) return
    function onKeyDown(event) {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return
      const control = event.target.closest?.(CONTROL)
      // The arrows still work from the lesson bar's own buttons; Space presses them.
      if (control && !(event.key.startsWith('Arrow') && control.closest('[data-slot="lesson-bar"]'))) return
      if (event.key === '/') {
        event.preventDefault()
        document.querySelector('[data-slot="composer"] textarea')?.focus()
      } else if (KEYS[event.key]) {
        event.preventDefault()
        actions.current[KEYS[event.key]]()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [enabled])

  return {
    view,
    fresh,
    moves,
    show,
    next,
    back,
    resume,
    canNext: Boolean(view && nextAction(exchange.id, view)),
    canBack: Boolean(view && backAction(exchange.id, view)),
    canResume: Boolean(above),
  }
}
